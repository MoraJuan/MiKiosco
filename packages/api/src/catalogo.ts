import {
  aplicarCambiosDePrecio,
  puede,
  cambiosDeProductoSchema,
  cambiosDeProveedorSchema,
  cambiosDeRubroSchema,
  productoNuevoSchema,
  proveedorSchema,
  rubroSchema
} from '@kiosco/core'
import { and, eq, gt, inArray, ne, sql, type SQL } from 'drizzle-orm'
import { Hono, type MiddlewareHandler } from 'hono'
import { z } from 'zod'
import type { UsuarioAutenticado, VariablesDeCaja } from './cajas'
import { codigosDeBarra, comercios, productos, proveedores, rubros } from './db/esquema'
import type { BaseDeDatos } from './db/tipos'
import { validar } from './validar'

/*
 * El catálogo de cada comercio: productos (con sus códigos de barra), rubros y proveedores.
 * Todas las rutas exigen una caja autenticada y trabajan solo sobre su comercio.
 * Nada se borra: la baja es `activo: false`, así la caja se entera al sincronizar.
 */

/**
 * Cuánto se superpone cada sincronización con la anterior. Un cambio que se guarda mientras se arma
 * el catálogo puede quedar con `actualizado_en` apenas anterior a `hasta`; con el solape, la próxima
 * sincronización lo vuelve a traer. Bajar un cambio dos veces no hace daño: la caja lo pisa.
 */
const SOLAPE_DE_SINCRONIZACION_SEGUNDOS = 30

type Middleware = MiddlewareHandler<{ Variables: VariablesDeCaja }>

const consultaDeCatalogo = z.object({
  desde: z.iso.datetime({ offset: true, error: '`desde` tiene que ser una fecha ISO 8601' }).optional()
})

/** El producto tal como lo ven la caja y el catálogo: con sus códigos y las fechas en ISO. */
const columnasDeProducto = {
  id: productos.id,
  nombre: productos.nombre,
  codigos: sql<string[]>`coalesce((
    select array_agg(${codigosDeBarra.codigo} order by ${codigosDeBarra.codigo})
    from ${codigosDeBarra} where ${codigosDeBarra.productoId} = ${productos.id}
  ), '{}')`,
  rubroId: productos.rubroId,
  proveedorId: productos.proveedorId,
  costoCentavos: productos.costoCentavos,
  margenPorcentaje: productos.margenPorcentaje,
  precioCentavos: productos.precioCentavos,
  stock: productos.stock,
  stockMinimo: productos.stockMinimo,
  accesoDirecto: productos.accesoDirecto,
  activo: productos.activo,
  actualizadoEn: productos.actualizadoEn
}
const columnasDeRubro = {
  id: rubros.id,
  nombre: rubros.nombre,
  activo: rubros.activo,
  actualizadoEn: rubros.actualizadoEn
}
const columnasDeProveedor = {
  id: proveedores.id,
  nombre: proveedores.nombre,
  telefono: proveedores.telefono,
  notas: proveedores.notas,
  activo: proveedores.activo,
  actualizadoEn: proveedores.actualizadoEn
}

/** Las fechas viajan como texto ISO: así las tipa el cliente y así las guarda la caja. */
function conFechaIso<T extends { actualizadoEn: Date }>(fila: T): Omit<T, 'actualizadoEn'> & { actualizadoEn: string } {
  return { ...fila, actualizadoEn: fila.actualizadoEn.toISOString() }
}

/**
 * El costo y el margen solo los ve quien tiene permiso (el dueño). Al resto le llegan en null, también en la
 * sincronización del catálogo: así la caja no los guarda mientras atiende un empleado.
 */
function sinCostosSiNoPuede<T extends { costoCentavos: number | null; margenPorcentaje: number | null }>(
  usuario: UsuarioAutenticado | null,
  producto: T
): T {
  return puede(usuario?.rol, 'verCostos') ? producto : { ...producto, costoCentavos: null, margenPorcentaje: null }
}

const SIN_PERMISO_DE_COSTOS = 'Tu usuario no puede cargar costos ni márgenes.'

/** Un error del pedido que se le muestra a quien está cargando (código repetido, rubro inexistente). */
class ErrorDeCarga extends Error {
  constructor(
    mensaje: string,
    readonly status: 400 | 404 | 409
  ) {
    super(mensaje)
  }
}

class SinPermiso extends Error {}

export function rutasDelCatalogo(db: BaseDeDatos, cajaAutenticada: Middleware) {
  async function leerProducto(comercioId: string, id: string) {
    const [fila] = await db
      .select(columnasDeProducto)
      .from(productos)
      .where(and(eq(productos.comercioId, comercioId), eq(productos.id, id)))
    return fila ? conFechaIso(fila) : null
  }

  /** El rubro y el proveedor tienen que ser del mismo comercio: si no, es como si no existieran. */
  async function verificarReferencias(comercioId: string, datos: { rubroId?: string | null; proveedorId?: string | null }) {
    if (datos.rubroId) {
      const [rubro] = await db
        .select({ id: rubros.id })
        .from(rubros)
        .where(and(eq(rubros.comercioId, comercioId), eq(rubros.id, datos.rubroId)))
      if (!rubro) throw new ErrorDeCarga('El rubro elegido no existe', 400)
    }
    if (datos.proveedorId) {
      const [proveedor] = await db
        .select({ id: proveedores.id })
        .from(proveedores)
        .where(and(eq(proveedores.comercioId, comercioId), eq(proveedores.id, datos.proveedorId)))
      if (!proveedor) throw new ErrorDeCarga('El proveedor elegido no existe', 400)
    }
  }

  /** Un código de barras es de un solo producto en cada comercio. */
  async function verificarCodigosLibres(comercioId: string, codigos: string[], productoId?: string) {
    if (codigos.length === 0) return
    const condiciones: SQL[] = [eq(codigosDeBarra.comercioId, comercioId), inArray(codigosDeBarra.codigo, codigos)]
    if (productoId) condiciones.push(ne(codigosDeBarra.productoId, productoId))
    const [ocupado] = await db
      .select({ codigo: codigosDeBarra.codigo, nombre: productos.nombre })
      .from(codigosDeBarra)
      .innerJoin(productos, eq(productos.id, codigosDeBarra.productoId))
      .where(and(...condiciones))
      .limit(1)
    if (ocupado) throw new ErrorDeCarga(`El código ${ocupado.codigo} ya es de «${ocupado.nombre}»`, 409)
  }

  async function verificarNombreDeRubroLibre(comercioId: string, nombre: string, rubroId?: string) {
    const condiciones: SQL[] = [eq(rubros.comercioId, comercioId), sql`lower(${rubros.nombre}) = lower(${nombre})`]
    if (rubroId) condiciones.push(ne(rubros.id, rubroId))
    const [repetido] = await db.select({ nombre: rubros.nombre }).from(rubros).where(and(...condiciones))
    if (repetido) throw new ErrorDeCarga(`Ya hay un rubro «${repetido.nombre}»`, 409)
  }

  return (
    new Hono<{ Variables: VariablesDeCaja }>()
      .onError((error, c) => {
        if (error instanceof ErrorDeCarga) return c.json({ error: error.message }, error.status)
        if (error instanceof SinPermiso) return c.json({ error: error.message }, 403)
        console.error(error)
        return c.json({ error: 'Error interno del servidor' }, 500)
      })

      /**
       * Todo lo que cambió en el catálogo del comercio desde `desde` (sin `desde`, todo), dados de baja incluidos.
       * `hasta` es lo que la caja manda como `desde` la próxima vez.
       */
      .get('/catalogo', cajaAutenticada, validar('query', consultaDeCatalogo), async (c) => {
        const { comercioId } = c.get('caja')
        const { desde } = c.req.valid('query')
        const [reloj] = await db
          .select({ ahora: sql<number>`extract(epoch from now())`.mapWith(Number) })
          .from(comercios)
          .where(eq(comercios.id, comercioId))
        const hasta = new Date(reloj!.ahora * 1000 - SOLAPE_DE_SINCRONIZACION_SEGUNDOS * 1000)
        const fechaDesde = desde ? new Date(desde) : null

        const [filasProductos, filasRubros, filasProveedores] = await Promise.all([
          db
            .select(columnasDeProducto)
            .from(productos)
            .where(and(eq(productos.comercioId, comercioId), fechaDesde ? gt(productos.actualizadoEn, fechaDesde) : undefined)),
          db
            .select(columnasDeRubro)
            .from(rubros)
            .where(and(eq(rubros.comercioId, comercioId), fechaDesde ? gt(rubros.actualizadoEn, fechaDesde) : undefined)),
          db
            .select(columnasDeProveedor)
            .from(proveedores)
            .where(and(eq(proveedores.comercioId, comercioId), fechaDesde ? gt(proveedores.actualizadoEn, fechaDesde) : undefined))
        ])
        return c.json(
          {
            productos: filasProductos.map((p) => sinCostosSiNoPuede(c.get('usuario'), conFechaIso(p))),
            rubros: filasRubros.map(conFechaIso),
            proveedores: filasProveedores.map(conFechaIso),
            hasta: hasta.toISOString()
          },
          200
        )
      })

      .post('/productos', cajaAutenticada, validar('json', productoNuevoSchema), async (c) => {
        const { comercioId } = c.get('caja')
        const { codigos, precioCentavos, costoCentavos, margenPorcentaje, ...resto } = c.req.valid('json')
        if ((costoCentavos !== null || margenPorcentaje !== null) && !puede(c.get('usuario')?.rol, 'verCostos')) {
          throw new SinPermiso(SIN_PERMISO_DE_COSTOS)
        }
        await verificarReferencias(comercioId, resto)
        await verificarCodigosLibres(comercioId, codigos)
        const precio = aplicarCambiosDePrecio(null, { costoCentavos, margenPorcentaje, precioCentavos })

        const id = await db.transaction(async (tx) => {
          const [nuevo] = await tx
            .insert(productos)
            .values({ ...resto, ...precio, comercioId })
            .returning({ id: productos.id })
          if (codigos.length > 0) {
            await tx.insert(codigosDeBarra).values(codigos.map((codigo) => ({ comercioId, codigo, productoId: nuevo!.id })))
          }
          return nuevo!.id
        })
        return c.json(sinCostosSiNoPuede(c.get('usuario'), (await leerProducto(comercioId, id))!), 201)
      })

      /** Edita un producto: solo lo que viene. `codigos` reemplaza la lista; `activo: false` lo da de baja. */
      .patch('/productos/:id', cajaAutenticada, validar('json', cambiosDeProductoSchema), async (c) => {
        const { comercioId } = c.get('caja')
        const id = c.req.param('id')
        const { codigos, precioCentavos, costoCentavos, margenPorcentaje, ...resto } = c.req.valid('json')
        if ((costoCentavos !== undefined || margenPorcentaje !== undefined) && !puede(c.get('usuario')?.rol, 'verCostos')) {
          throw new SinPermiso(SIN_PERMISO_DE_COSTOS)
        }
        const anterior = z.uuid().safeParse(id).success ? await leerProducto(comercioId, id) : null
        if (!anterior) return c.json({ error: 'Producto no encontrado' }, 404)
        await verificarReferencias(comercioId, resto)
        if (codigos) await verificarCodigosLibres(comercioId, codigos, id)
        const precio = aplicarCambiosDePrecio(anterior, { costoCentavos, margenPorcentaje, precioCentavos })

        await db.transaction(async (tx) => {
          await tx
            .update(productos)
            .set({ ...resto, ...precio, actualizadoEn: sql`now()` })
            .where(and(eq(productos.comercioId, comercioId), eq(productos.id, id)))
          if (codigos) {
            await tx.delete(codigosDeBarra).where(eq(codigosDeBarra.productoId, id))
            if (codigos.length > 0) {
              await tx.insert(codigosDeBarra).values(codigos.map((codigo) => ({ comercioId, codigo, productoId: id })))
            }
          }
        })
        return c.json(sinCostosSiNoPuede(c.get('usuario'), (await leerProducto(comercioId, id))!), 200)
      })

      .post('/rubros', cajaAutenticada, validar('json', rubroSchema), async (c) => {
        const { comercioId } = c.get('caja')
        const { nombre } = c.req.valid('json')
        await verificarNombreDeRubroLibre(comercioId, nombre)
        const [rubro] = await db.insert(rubros).values({ comercioId, nombre }).returning(columnasDeRubro)
        return c.json(conFechaIso(rubro!), 201)
      })

      .patch('/rubros/:id', cajaAutenticada, validar('json', cambiosDeRubroSchema), async (c) => {
        const { comercioId } = c.get('caja')
        const id = c.req.param('id')
        const cambios = c.req.valid('json')
        if (!z.uuid().safeParse(id).success) return c.json({ error: 'Rubro no encontrado' }, 404)
        if (cambios.nombre) await verificarNombreDeRubroLibre(comercioId, cambios.nombre, id)
        const [rubro] = await db
          .update(rubros)
          .set({ ...cambios, actualizadoEn: sql`now()` })
          .where(and(eq(rubros.comercioId, comercioId), eq(rubros.id, id)))
          .returning(columnasDeRubro)
        if (!rubro) return c.json({ error: 'Rubro no encontrado' }, 404)
        return c.json(conFechaIso(rubro), 200)
      })

      .post('/proveedores', cajaAutenticada, validar('json', proveedorSchema), async (c) => {
        const { comercioId } = c.get('caja')
        const [proveedor] = await db
          .insert(proveedores)
          .values({ ...c.req.valid('json'), comercioId })
          .returning(columnasDeProveedor)
        return c.json(conFechaIso(proveedor!), 201)
      })

      .patch('/proveedores/:id', cajaAutenticada, validar('json', cambiosDeProveedorSchema), async (c) => {
        const { comercioId } = c.get('caja')
        const id = c.req.param('id')
        if (!z.uuid().safeParse(id).success) return c.json({ error: 'Proveedor no encontrado' }, 404)
        const [proveedor] = await db
          .update(proveedores)
          .set({ ...c.req.valid('json'), actualizadoEn: sql`now()` })
          .where(and(eq(proveedores.comercioId, comercioId), eq(proveedores.id, id)))
          .returning(columnasDeProveedor)
        if (!proveedor) return c.json({ error: 'Proveedor no encontrado' }, 404)
        return c.json(conFechaIso(proveedor), 200)
      })
  )
}

