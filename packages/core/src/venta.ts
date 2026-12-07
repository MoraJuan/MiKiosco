import { totalDelCarrito, type Carrito } from './carrito'
import { formatearPesos, type Centavos } from './centavos'
import { estadoDelCobro, type Cobro, type MedioDePago } from './cobro'
import { uuidV7, type FuenteDeAzar } from './uuid'
import { z } from 'zod'

export interface ItemDeVenta {
  readonly id: string
  readonly productoId: string | null
  /** El nombre del producto al momento de la venta. */
  readonly descripcion: string
  /** Negativa en una anulación. */
  readonly cantidad: number
  readonly precioUnitarioCentavos: Centavos
  readonly subtotalCentavos: Centavos
}

export interface PagoDeVenta {
  readonly id: string
  readonly medio: MedioDePago
  /** Lo que quedó en la caja con este medio: el efectivo ya sin el vuelto. Negativo en una anulación. */
  readonly montoCentavos: Centavos
}

/**
 * Una venta cerrada, como se guarda y se sube. Nunca se modifica ni se borra: para deshacerla se registra
 * otra en negativo (`anularVenta`). El id lo genera la caja (UUID v7), así subirla dos veces no la duplica.
 */
export interface Venta {
  readonly id: string
  /** Cuándo se vendió, según la caja (ISO 8601). */
  readonly fecha: string
  readonly totalCentavos: Centavos
  /** Lo que se devolvió en efectivo. */
  readonly vueltoCentavos: Centavos
  /** Si esta venta anula otra, cuál. */
  readonly anulaVentaId: string | null
  /** A quién se le fió. Obligatorio si algún pago es `cuenta_corriente`; si no, null. */
  readonly clienteId: string | null
  readonly items: readonly ItemDeVenta[]
  readonly pagos: readonly PagoDeVenta[]
}

export type ResultadoDeVenta = { ok: true; venta: Venta } | { ok: false; error: string }

/** El reloj y el azar se pueden pasar para que el resultado sea predecible en los tests. */
export interface OpcionesDeVenta {
  ahora?: number
  azar?: FuenteDeAzar
}

/** Para cerrar una venta: a quién se le fía, si se paga con cuenta corriente. */
export interface DatosDeCierre extends OpcionesDeVenta {
  clienteId?: string | null
}

/**
 * Cierra la venta: congela los ítems con su precio, deja en los pagos lo que entró a la caja con cada medio
 * (el efectivo sin el vuelto) y le pone id y fecha. Falla si el carrito está vacío, si los pagos no cubren el
 * total o si el cobro es de otro total (el carrito cambió mientras se cobraba).
 */
export function cerrarVenta(carrito: Carrito, cobro: Cobro, opciones: DatosDeCierre = {}): ResultadoDeVenta {
  if (carrito.items.length === 0) return { ok: false, error: 'No hay productos en la venta.' }
  const total = totalDelCarrito(carrito)
  if (cobro.totalCentavos !== total) return { ok: false, error: 'El total cambió: volvé a cobrar.' }
  const { completo, faltaCentavos, vueltoCentavos } = estadoDelCobro(cobro)
  if (!completo) return { ok: false, error: `Falta cobrar ${formatearPesos(faltaCentavos)}.` }
  const fiada = cobro.pagos.some((p) => p.medio === 'cuenta_corriente')
  const clienteId = opciones.clienteId ?? null
  if (fiada && clienteId === null) return { ok: false, error: 'Para fiar, elegí a qué cliente.' }

  const ahora = opciones.ahora ?? Date.now()
  const nuevoId = () => uuidV7(ahora, opciones.azar)
  return {
    ok: true,
    venta: congelar({
      id: nuevoId(),
      fecha: new Date(ahora).toISOString(),
      totalCentavos: total,
      vueltoCentavos,
      anulaVentaId: null,
      clienteId: fiada ? clienteId : null,
      items: carrito.items.map((i) => ({
        id: nuevoId(),
        productoId: i.productoId,
        descripcion: i.descripcion,
        cantidad: i.cantidad,
        precioUnitarioCentavos: i.precioUnitarioCentavos,
        subtotalCentavos: i.subtotalCentavos
      })),
      pagos: cobro.pagos.map((p) => ({
        id: nuevoId(),
        medio: p.medio,
        montoCentavos: p.medio === 'efectivo' ? p.montoCentavos - vueltoCentavos : p.montoCentavos
      }))
    })
  }
}

/**
 * Anula una venta: arma una venta nueva, con id y fecha propios, que es la original en negativo (cantidades,
 * subtotales, pagos y total) y la nombra en `anulaVentaId`. La original no se toca. Una anulación no se anula.
 * Que una venta no se anule dos veces lo controla quien guarda, que conoce las demás ventas.
 */
export function anularVenta(venta: Venta, opciones: OpcionesDeVenta = {}): ResultadoDeVenta {
  if (venta.anulaVentaId !== null) return { ok: false, error: 'Esta venta ya es una anulación.' }
  const ahora = opciones.ahora ?? Date.now()
  const nuevoId = () => uuidV7(ahora, opciones.azar)
  return {
    ok: true,
    venta: congelar({
      id: nuevoId(),
      fecha: new Date(ahora).toISOString(),
      totalCentavos: -venta.totalCentavos,
      vueltoCentavos: 0,
      anulaVentaId: venta.id,
      clienteId: venta.clienteId,
      items: venta.items.map((i) => ({
        ...i,
        id: nuevoId(),
        cantidad: -i.cantidad,
        subtotalCentavos: -i.subtotalCentavos
      })),
      pagos: venta.pagos.map((p) => ({ ...p, id: nuevoId(), montoCentavos: -p.montoCentavos }))
    })
  }
}

function congelar(venta: Venta): Venta {
  venta.items.forEach((i) => Object.freeze(i))
  venta.pagos.forEach((p) => Object.freeze(p))
  Object.freeze(venta.items)
  Object.freeze(venta.pagos)
  return Object.freeze(venta)
}

/*
 * Cómo viaja una venta de la caja a la API. La API la valida con este esquema antes de guardarla; la caja
 * arma las ventas con `cerrarVenta` y `anularVenta`, que ya las dejan así. Los montos pueden ser negativos
 * (una anulación), pero siempre en centavos enteros, y los ítems y los pagos suman el total.
 */

export const MEDIOS_DE_PAGO = ['efectivo', 'debito', 'credito', 'qr', 'transferencia', 'cuenta_corriente'] as const satisfies readonly MedioDePago[]

const centavosEnteros = z.number().int('Los montos van en centavos enteros')
const idDeCaja = z.uuid('El id tiene que ser un UUID')

export const ventaSchema = z
  .object({
    id: idDeCaja,
    fecha: z.iso.datetime({ offset: true, error: 'La fecha tiene que ser ISO 8601' }),
    totalCentavos: centavosEnteros,
    vueltoCentavos: centavosEnteros.min(0, 'El vuelto no puede ser negativo'),
    anulaVentaId: idDeCaja.nullable(),
    // Las ventas guardadas en la caja antes de la cuenta corriente no lo traen.
    clienteId: idDeCaja.nullable().default(null),
    items: z
      .array(
        z.object({
          id: idDeCaja,
          productoId: idDeCaja.nullable(),
          descripcion: z.string().min(1).max(200),
          cantidad: z.number().int('La cantidad tiene que ser entera'),
          precioUnitarioCentavos: centavosEnteros,
          subtotalCentavos: centavosEnteros
        })
      )
      .min(1, 'Una venta tiene al menos un ítem'),
    pagos: z.array(z.object({ id: idDeCaja, medio: z.enum(MEDIOS_DE_PAGO), montoCentavos: centavosEnteros }))
  })
  .refine((v) => suma(v.items.map((i) => i.subtotalCentavos)) === v.totalCentavos, {
    message: 'Los ítems no suman el total de la venta',
    path: ['items']
  })
  .refine((v) => suma(v.pagos.map((p) => p.montoCentavos)) === v.totalCentavos, {
    message: 'Los pagos no suman el total de la venta',
    path: ['pagos']
  })
  .refine((v) => v.clienteId !== null || !v.pagos.some((p) => p.medio === 'cuenta_corriente'), {
    message: 'Una venta fiada tiene que decir a qué cliente',
    path: ['clienteId']
  })

/** Cuántas ventas entran como mucho en una subida. */
export const MAXIMO_DE_VENTAS_POR_LOTE = 100

/** Lo que la caja sube de una vez: `POST /api/ventas`. */
export const loteDeVentasSchema = z.object({
  ventas: z
    .array(ventaSchema)
    .min(1, 'El lote no tiene ventas')
    .max(MAXIMO_DE_VENTAS_POR_LOTE, `Como mucho ${MAXIMO_DE_VENTAS_POR_LOTE} ventas por lote`)
    .refine((ventas) => new Set(ventas.map((v) => v.id)).size === ventas.length, 'Hay una venta repetida en el lote')
})
export type LoteDeVentas = z.infer<typeof loteDeVentasSchema>

function suma(montos: number[]): number {
  return montos.reduce((a, b) => a + b, 0)
}
