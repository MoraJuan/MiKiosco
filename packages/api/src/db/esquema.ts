import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn
} from 'drizzle-orm/pg-core'
import type { Rol, TipoDeMovimientoDeStock } from '@kiosco/core'

/*
 * El esquema de la base en la nube. Reglas:
 * - Toda tabla con datos de un comercio lleva `comercio_id` (con índice) y la API filtra siempre por él.
 * - La plata va en centavos enteros (`bigint` leído como `number`): nada de decimales.
 * - Lo que nace en la caja (ventas, sus ítems y pagos, turnos, movimientos) tiene como clave
 *   el UUID v7 que genera la caja, sin default: así subirlo dos veces no duplica nada.
 * - Ventas y movimientos solo se agregan. Una anulación es una venta nueva que apunta a la anulada.
 */

const centavos = (nombre: string) => bigint(nombre, { mode: 'number' })
const momento = (nombre: string) => timestamp(nombre, { withTimezone: true, mode: 'date' })
const creadoEn = () => momento('creado_en').notNull().defaultNow()
/** Cuándo cambió por última vez: la caja baja solo lo que cambió desde su última sincronización. */
const actualizadoEn = () => momento('actualizado_en').notNull().defaultNow()
const comercioId = () =>
  uuid('comercio_id')
    .notNull()
    .references(() => comercios.id)

export const comercios = pgTable('comercios', {
  id: uuid('id').primaryKey().defaultRandom(),
  nombre: text('nombre').notNull(),
  creadoEn: creadoEn()
})

/** Cada caja (PC o navegador de mostrador) se identifica con un token; acá se guarda solo su hash. */
export const cajas = pgTable(
  'cajas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    comercioId: comercioId(),
    nombre: text('nombre').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    activa: boolean('activa').notNull().default(true),
    creadoEn: creadoEn()
  },
  (t) => [index('cajas_comercio_idx').on(t.comercioId)]
)

/**
 * Quienes usan la caja. Se entra con `usuario` (único en el comercio) y contraseña; de la contraseña se guarda
 * solo el hash (PBKDF2, ver `usuarios.ts`). La baja es `activo: false` y cierra sus sesiones.
 */
export const usuarios = pgTable(
  'usuarios',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    comercioId: comercioId(),
    nombre: text('nombre').notNull(),
    usuario: text('usuario').notNull(),
    /** Para el panel del dueño, más adelante. En la caja se entra con `usuario`. */
    email: text('email').unique(),
    contrasenaHash: text('contrasena_hash').notNull(),
    rol: text('rol').$type<Rol>().notNull(),
    activo: boolean('activo').notNull().default(true),
    creadoEn: creadoEn()
  },
  (t) => [index('usuarios_comercio_idx').on(t.comercioId), unique('usuarios_comercio_usuario_uq').on(t.comercioId, t.usuario)]
)

/**
 * Una sesión abierta en una caja: quien entró y en qué caja. Se guarda solo el hash del token. No vence sola,
 * así la caja sigue vendiendo sin red con quien ya entró; se cierra al salir o al dar de baja al usuario.
 */
export const sesiones = pgTable(
  'sesiones',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    comercioId: comercioId(),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id),
    cajaId: uuid('caja_id')
      .notNull()
      .references(() => cajas.id),
    tokenHash: text('token_hash').notNull().unique(),
    creadaEn: creadoEn(),
    cerradaEn: momento('cerrada_en')
  },
  (t) => [index('sesiones_comercio_idx').on(t.comercioId), index('sesiones_usuario_idx').on(t.usuarioId)]
)

export const rubros = pgTable(
  'rubros',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    comercioId: comercioId(),
    nombre: text('nombre').notNull(),
    activo: boolean('activo').notNull().default(true),
    actualizadoEn: actualizadoEn()
  },
  (t) => [
    unique('rubros_comercio_nombre_uq').on(t.comercioId, t.nombre),
    index('rubros_comercio_actualizado_idx').on(t.comercioId, t.actualizadoEn)
  ]
)

export const proveedores = pgTable(
  'proveedores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    comercioId: comercioId(),
    nombre: text('nombre').notNull(),
    telefono: text('telefono'),
    notas: text('notas'),
    activo: boolean('activo').notNull().default(true),
    actualizadoEn: actualizadoEn()
  },
  (t) => [
    index('proveedores_comercio_idx').on(t.comercioId),
    index('proveedores_comercio_actualizado_idx').on(t.comercioId, t.actualizadoEn)
  ]
)

export const productos = pgTable(
  'productos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    comercioId: comercioId(),
    nombre: text('nombre').notNull(),
    rubroId: uuid('rubro_id').references(() => rubros.id),
    proveedorId: uuid('proveedor_id').references(() => proveedores.id),
    costoCentavos: centavos('costo_centavos'),
    /** El margen sobre el costo, en porcentaje, con el que se calcula el precio. */
    margenPorcentaje: numeric('margen_porcentaje', { precision: 7, scale: 2, mode: 'number' }),
    precioCentavos: centavos('precio_centavos').notNull(),
    /**
     * Unidades en stock; null si no lleva stock (nunca tuvo un ingreso ni un conteo). No se escribe a mano: lo
     * recalcula `recalcularStock` con `movimientos_de_stock` y las ventas cada vez que llega uno u otro.
     */
    stock: integer('stock'),
    /** Con esta cantidad o menos aparece en faltantes. */
    stockMinimo: integer('stock_minimo'),
    /** Se muestra como botón en la venta: para lo que no tiene código (pan, cigarrillos sueltos). */
    accesoDirecto: boolean('acceso_directo').notNull().default(false),
    /** La baja es lógica: un producto dado de baja no se borra (las ventas viejas lo nombran). */
    activo: boolean('activo').notNull().default(true),
    creadoEn: creadoEn(),
    actualizadoEn: actualizadoEn()
  },
  (t) => [
    index('productos_comercio_idx').on(t.comercioId),
    index('productos_comercio_actualizado_idx').on(t.comercioId, t.actualizadoEn),
    check('productos_precio_no_negativo', sql`${t.precioCentavos} >= 0`)
  ]
)

/** Un producto puede tener uno o varios códigos de barra; un código es de un solo producto por comercio. */
export const codigosDeBarra = pgTable(
  'codigos_de_barra',
  {
    comercioId: comercioId(),
    codigo: text('codigo').notNull(),
    productoId: uuid('producto_id')
      .notNull()
      .references(() => productos.id, { onDelete: 'cascade' })
  },
  (t) => [primaryKey({ columns: [t.comercioId, t.codigo] }), index('codigos_de_barra_producto_idx').on(t.productoId)]
)

/**
 * Una actualización masiva de precios (aumento por porcentaje o lista de un proveedor), para el historial:
 * quién la hizo, cuándo y qué fue. Lo que cambió de cada producto está en `cambios_de_precio`.
 */
export const actualizacionesDePrecios = pgTable(
  'actualizaciones_de_precios',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    comercioId: comercioId(),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id),
    descripcion: text('descripcion').notNull(),
    fecha: creadoEn()
  },
  (t) => [index('actualizaciones_de_precios_comercio_fecha_idx').on(t.comercioId, t.fecha)]
)

/** Cómo estaba y cómo quedó cada producto en una actualización. Un producto dado de alta no tiene "antes". */
export const cambiosDePrecio = pgTable(
  'cambios_de_precio',
  {
    comercioId: comercioId(),
    actualizacionId: uuid('actualizacion_id')
      .notNull()
      .references(() => actualizacionesDePrecios.id),
    productoId: uuid('producto_id')
      .notNull()
      .references(() => productos.id),
    costoAntesCentavos: centavos('costo_antes_centavos'),
    precioAntesCentavos: centavos('precio_antes_centavos'),
    costoDespuesCentavos: centavos('costo_despues_centavos'),
    precioDespuesCentavos: centavos('precio_despues_centavos').notNull(),
    /** Si el producto se dio de alta en esta actualización. */
    nuevo: boolean('nuevo').notNull().default(false)
  },
  (t) => [
    primaryKey({ columns: [t.actualizacionId, t.productoId] }),
    index('cambios_de_precio_comercio_idx').on(t.comercioId),
    index('cambios_de_precio_producto_idx').on(t.productoId)
  ]
)

/**
 * Lo que entra al stock aparte de las ventas: ingresos de mercadería (suman) y conteos (dicen cuánto había).
 * Solo se agregan. La clave es el UUID que genera la caja, así una carga mandada dos veces no se duplica.
 */
export const movimientosDeStock = pgTable(
  'movimientos_de_stock',
  {
    id: uuid('id').primaryKey(),
    comercioId: comercioId(),
    productoId: uuid('producto_id')
      .notNull()
      .references(() => productos.id),
    tipo: text('tipo').$type<TipoDeMovimientoDeStock>().notNull(),
    cantidad: integer('cantidad').notNull(),
    /** Cuándo se hizo, según la caja: se compara con la fecha de las ventas. */
    fecha: momento('fecha').notNull(),
    usuarioId: uuid('usuario_id').references(() => usuarios.id),
    recibidoEn: creadoEn()
  },
  (t) => [
    index('movimientos_de_stock_comercio_idx').on(t.comercioId),
    index('movimientos_de_stock_producto_fecha_idx').on(t.productoId, t.fecha),
    check('movimientos_de_stock_cantidad_no_negativa', sql`${t.cantidad} >= 0`)
  ]
)

/** Un turno de caja: de la apertura (con el efectivo inicial) al cierre con arqueo. */
export const turnos = pgTable(
  'turnos',
  {
    id: uuid('id').primaryKey(),
    comercioId: comercioId(),
    cajaId: uuid('caja_id')
      .notNull()
      .references(() => cajas.id),
    abiertoEn: momento('abierto_en').notNull(),
    efectivoInicialCentavos: centavos('efectivo_inicial_centavos').notNull(),
    cerradoEn: momento('cerrado_en'),
    /** El efectivo que se contó al cerrar. */
    efectivoContadoCentavos: centavos('efectivo_contado_centavos'),
    recibidoEn: creadoEn()
  },
  (t) => [index('turnos_comercio_idx').on(t.comercioId), index('turnos_caja_idx').on(t.cajaId)]
)

/**
 * El arqueo de un turno cerrado, un renglón por medio de pago: lo que la caja calculó que tenía que haber y lo
 * que se contó. Queda como lo vio quien cerró; un reporte puede recalcularlo con las ventas.
 */
export const arqueosDeTurno = pgTable(
  'arqueos_de_turno',
  {
    comercioId: comercioId(),
    turnoId: uuid('turno_id')
      .notNull()
      .references(() => turnos.id),
    medio: text('medio').$type<MedioDePago>().notNull(),
    esperadoCentavos: centavos('esperado_centavos').notNull(),
    contadoCentavos: centavos('contado_centavos').notNull(),
    diferenciaCentavos: centavos('diferencia_centavos').notNull()
  },
  (t) => [primaryKey({ columns: [t.turnoId, t.medio] }), index('arqueos_de_turno_comercio_idx').on(t.comercioId)]
)

export type TipoMovimientoCaja = 'ingreso' | 'egreso'

/** Entradas y salidas de efectivo que no son ventas: cambio, pago a un proveedor, retiro. */
export const movimientosDeCaja = pgTable(
  'movimientos_de_caja',
  {
    id: uuid('id').primaryKey(),
    comercioId: comercioId(),
    turnoId: uuid('turno_id')
      .notNull()
      .references(() => turnos.id),
    tipo: text('tipo').$type<TipoMovimientoCaja>().notNull(),
    montoCentavos: centavos('monto_centavos').notNull(),
    motivo: text('motivo').notNull(),
    fecha: momento('fecha').notNull(),
    recibidoEn: creadoEn()
  },
  (t) => [
    index('movimientos_de_caja_comercio_idx').on(t.comercioId),
    index('movimientos_de_caja_turno_idx').on(t.turnoId),
    check('movimientos_de_caja_monto_positivo', sql`${t.montoCentavos} > 0`)
  ]
)

/**
 * Los clientes de la cuenta corriente. Nacen en la caja (sin red también), con el UUID v7 de la caja como clave.
 * `editado_en` es cuándo se editó en la caja: si dos cajas editan al mismo cliente, queda la edición más nueva.
 * `actualizado_en` es cuándo cambió en la nube, para que las cajas bajen solo lo que cambió.
 */
export const clientes = pgTable(
  'clientes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    comercioId: comercioId(),
    nombre: text('nombre').notNull(),
    telefono: text('telefono'),
    /** Hasta cuánto puede deber; null es sin límite. */
    limiteCentavos: centavos('limite_centavos'),
    activo: boolean('activo').notNull().default(true),
    editadoEn: momento('editado_en').notNull().defaultNow(),
    creadoEn: creadoEn(),
    actualizadoEn: actualizadoEn()
  },
  (t) => [index('clientes_comercio_idx').on(t.comercioId), index('clientes_comercio_actualizado_idx').on(t.comercioId, t.actualizadoEn)]
)

/** Ventas: solo se agregan. `total_centavos` es negativo en una anulación. */
export const ventas = pgTable(
  'ventas',
  {
    id: uuid('id').primaryKey(),
    comercioId: comercioId(),
    cajaId: uuid('caja_id')
      .notNull()
      .references(() => cajas.id),
    turnoId: uuid('turno_id').references(() => turnos.id),
    /** Cuándo se vendió, según la caja. */
    fecha: momento('fecha').notNull(),
    totalCentavos: centavos('total_centavos').notNull(),
    /** Lo que se devolvió en efectivo. Los pagos ya lo descuentan: está para saber cuánto entregó el cliente. */
    vueltoCentavos: centavos('vuelto_centavos').notNull().default(0),
    /** Si esta venta anula otra, cuál. */
    anulaVentaId: uuid('anula_venta_id').references((): AnyPgColumn => ventas.id),
    clienteId: uuid('cliente_id').references(() => clientes.id),
    /** Cuándo llegó a la nube. */
    recibidaEn: creadoEn()
  },
  (t) => [
    index('ventas_comercio_fecha_idx').on(t.comercioId, t.fecha),
    index('ventas_turno_idx').on(t.turnoId),
    uniqueIndex('ventas_anula_venta_uq').on(t.anulaVentaId)
  ]
)

export const itemsDeVenta = pgTable(
  'items_de_venta',
  {
    id: uuid('id').primaryKey(),
    comercioId: comercioId(),
    ventaId: uuid('venta_id')
      .notNull()
      .references(() => ventas.id),
    productoId: uuid('producto_id').references(() => productos.id),
    /** El nombre del producto al momento de la venta (o el texto de un ítem suelto). */
    descripcion: text('descripcion').notNull(),
    cantidad: integer('cantidad').notNull(),
    precioUnitarioCentavos: centavos('precio_unitario_centavos').notNull(),
    subtotalCentavos: centavos('subtotal_centavos').notNull(),
    /** El lugar del ítem en la venta, como en el ticket: los ids de una misma venta no ordenan entre sí. */
    orden: integer('orden').notNull().default(0)
  },
  (t) => [
    index('items_de_venta_comercio_idx').on(t.comercioId),
    index('items_de_venta_venta_idx').on(t.ventaId),
    index('items_de_venta_producto_idx').on(t.productoId)
  ]
)

export type MedioDePago = 'efectivo' | 'debito' | 'credito' | 'qr' | 'transferencia' | 'cuenta_corriente'

/** Cuánto se pagó con cada medio en una venta (una venta puede pagarse con varios). */
export const pagosDeVenta = pgTable(
  'pagos_de_venta',
  {
    id: uuid('id').primaryKey(),
    comercioId: comercioId(),
    ventaId: uuid('venta_id')
      .notNull()
      .references(() => ventas.id),
    medio: text('medio').$type<MedioDePago>().notNull(),
    montoCentavos: centavos('monto_centavos').notNull(),
    /** El orden en que se usaron los medios de pago. */
    orden: integer('orden').notNull().default(0)
  },
  (t) => [index('pagos_de_venta_comercio_idx').on(t.comercioId), index('pagos_de_venta_venta_idx').on(t.ventaId)]
)

/**
 * La cuenta corriente de un cliente: positivo suma deuda (una venta fiada), negativo la baja (un pago o la
 * anulación de una venta fiada). El saldo es la suma. Solo se agregan. Las deudas las anota la API al guardar la
 * venta, con el id del pago `cuenta_corriente`; los pagos llegan de la caja con su UUID v7.
 */
export const movimientosDeCuentaCorriente = pgTable(
  'movimientos_de_cuenta_corriente',
  {
    id: uuid('id').primaryKey(),
    comercioId: comercioId(),
    clienteId: uuid('cliente_id')
      .notNull()
      .references(() => clientes.id),
    ventaId: uuid('venta_id').references(() => ventas.id),
    montoCentavos: centavos('monto_centavos').notNull(),
    /** Con qué se pagó; null en lo que viene de una venta. */
    medio: text('medio').$type<MedioDePago>(),
    /** El turno en el que entró la plata de un pago (para el arqueo). Sin clave foránea: el turno puede subir después. */
    turnoId: uuid('turno_id'),
    /** La caja que lo registró. */
    cajaId: uuid('caja_id').references(() => cajas.id),
    nota: text('nota'),
    fecha: momento('fecha').notNull(),
    recibidoEn: creadoEn()
  },
  (t) => [
    index('movimientos_cc_comercio_idx').on(t.comercioId),
    index('movimientos_cc_cliente_idx').on(t.clienteId),
    index('movimientos_cc_comercio_recibido_idx').on(t.comercioId, t.recibidoEn)
  ]
)
