import { z } from 'zod'

/*
 * El stock de cada producto. La nube es la fuente de verdad y lo recalcula con lo que recibe:
 * - un `conteo` dice cuántas unidades había en ese momento (el inventario, o el stock inicial);
 * - un `ingreso` suma la mercadería que llegó;
 * - cada venta resta lo que vendió, y una anulación (cantidades negativas) lo devuelve.
 * El stock es el último conteo más lo que entró y menos lo que se vendió después de él. Como las ventas cuentan
 * por la fecha en que se hicieron y no por cuándo llegaron, dos cajas que venden sin conexión terminan con el
 * stock correcto cuando suben, en cualquier orden. Un producto sin conteos ni ingresos no lleva stock (null).
 */

export const TIPOS_DE_MOVIMIENTO_DE_STOCK = ['ingreso', 'conteo'] as const
export type TipoDeMovimientoDeStock = (typeof TIPOS_DE_MOVIMIENTO_DE_STOCK)[number]

export interface MovimientoDeStock {
  readonly tipo: TipoDeMovimientoDeStock
  /** En un ingreso, las unidades que entraron; en un conteo, las que había. */
  readonly cantidad: number
  /** ISO 8601. */
  readonly fecha: string
}

/** Lo vendido de un producto en una venta: negativo en una anulación. */
export interface VendidoDeStock {
  readonly cantidad: number
  readonly fecha: string
}

/**
 * El stock de un producto a partir de sus movimientos y lo vendido. Es la cuenta que hace la API en SQL; está
 * acá para que quede escrita y probada. Sin ningún conteo, la cuenta arranca en 0 con el primer ingreso.
 */
export function calcularStock(movimientos: readonly MovimientoDeStock[], vendido: readonly VendidoDeStock[]): number | null {
  if (movimientos.length === 0) return null
  const ms = (fecha: string) => Date.parse(fecha)
  const conteos = movimientos.filter((m) => m.tipo === 'conteo')
  const ultimoConteo = conteos.reduce<MovimientoDeStock | null>(
    (ultimo, m) => (ultimo === null || ms(m.fecha) >= ms(ultimo.fecha) ? m : ultimo),
    null
  )
  const base = ultimoConteo?.cantidad ?? 0
  const desde = ultimoConteo ? ms(ultimoConteo.fecha) : Math.min(...movimientos.map((m) => ms(m.fecha)))
  // Después del conteo cuenta lo estrictamente posterior; sin conteo, desde el primer ingreso inclusive.
  const cuenta = (fecha: string) => (ultimoConteo ? ms(fecha) > desde : ms(fecha) >= desde)
  const entro = movimientos.filter((m) => m.tipo === 'ingreso' && cuenta(m.fecha)).reduce((s, m) => s + m.cantidad, 0)
  const salio = vendido.filter((v) => cuenta(v.fecha)).reduce((s, v) => s + v.cantidad, 0)
  return base + entro - salio
}

/** Lo que hace falta de un producto para saber si falta. */
export interface ProductoConStock {
  readonly id: string
  readonly nombre: string
  readonly activo: boolean
  readonly stock: number | null
  readonly stockMinimo: number | null
}

/**
 * Si el producto está en la lista de faltantes: lleva stock y le quedan tantas unidades como el mínimo o menos.
 * Sin mínimo cargado, falta cuando se acabó. Los dados de baja no faltan.
 */
export function falta(producto: ProductoConStock): boolean {
  if (!producto.activo || producto.stock === null) return false
  return producto.stock <= (producto.stockMinimo ?? 0)
}

/** Los faltantes, primero los que más lejos están de su mínimo y después por nombre. */
export function faltantes<P extends ProductoConStock>(productos: readonly P[]): P[] {
  const cuantoFalta = (p: P) => (p.stockMinimo ?? 0) - p.stock!
  return productos
    .filter(falta)
    .sort((a, b) => cuantoFalta(b) - cuantoFalta(a) || a.nombre.localeCompare(b.nombre, 'es'))
}

/**
 * El stock que muestra la caja: el de la nube menos lo que esta caja vendió y todavía no subió (la nube aún no
 * lo restó). Recibe los ítems de las ventas pendientes; devuelve los productos con el stock ya descontado.
 */
export function descontarVentasSinSubir<P extends { id: string; stock: number | null }>(
  productos: readonly P[],
  itemsSinSubir: readonly { productoId: string | null; cantidad: number }[]
): P[] {
  const vendido = new Map<string, number>()
  for (const i of itemsSinSubir) {
    if (i.productoId !== null) vendido.set(i.productoId, (vendido.get(i.productoId) ?? 0) + i.cantidad)
  }
  return productos.map((p) => (p.stock !== null && vendido.has(p.id) ? { ...p, stock: p.stock - vendido.get(p.id)! } : p))
}

/** Cuántos renglones entran como mucho en una carga de mercadería. */
export const MAXIMO_DE_RENGLONES_DE_CARGA = 2000

const MAXIMO_DE_UNIDADES = 1_000_000

/**
 * Una carga de mercadería, como la manda la caja: un ingreso (lo que llegó) o un conteo (lo que hay). Cada
 * renglón lleva su id (UUID v7 de la caja), así mandarla dos veces no la duplica. En un ingreso se puede
 * actualizar el costo de lo que llegó, en el mismo paso.
 */
export const cargaDeMercaderiaSchema = z
  .object({
    tipo: z.enum(TIPOS_DE_MOVIMIENTO_DE_STOCK, { error: 'Tipo de carga inválido' }),
    fecha: z.iso.datetime({ offset: true, error: 'La fecha tiene que ser ISO 8601' }),
    renglones: z
      .array(
        z.object({
          id: z.uuid('El id tiene que ser un UUID'),
          productoId: z.uuid('Producto inválido'),
          cantidad: z
            .number({ error: 'La cantidad tiene que ser un número' })
            .int('La cantidad tiene que ser entera')
            .min(0, 'La cantidad no puede ser negativa')
            .max(MAXIMO_DE_UNIDADES, 'La cantidad es demasiado grande'),
          /** El costo nuevo de una unidad; sin él, el costo queda como estaba. */
          costoCentavos: z
            .number({ error: 'El costo tiene que ser un número' })
            .int('El costo va en centavos enteros')
            .min(0, 'El costo no puede ser negativo')
            .optional()
        })
      )
      .min(1, 'La carga no tiene productos')
      .max(MAXIMO_DE_RENGLONES_DE_CARGA, `Como mucho ${MAXIMO_DE_RENGLONES_DE_CARGA} productos por carga`)
  })
  .refine((c) => new Set(c.renglones.map((r) => r.productoId)).size === c.renglones.length, {
    message: 'Hay un producto repetido en la carga',
    path: ['renglones']
  })
  .refine((c) => c.tipo === 'conteo' || c.renglones.every((r) => r.cantidad > 0), {
    message: 'En un ingreso cada producto tiene que sumar al menos una unidad',
    path: ['renglones']
  })
  .refine((c) => c.tipo === 'ingreso' || c.renglones.every((r) => r.costoCentavos === undefined), {
    message: 'El costo se actualiza solo con un ingreso',
    path: ['renglones']
  })
export type CargaDeMercaderia = z.infer<typeof cargaDeMercaderiaSchema>
