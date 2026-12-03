import { totalDelCarrito, type Carrito } from './carrito'
import { formatearPesos, type Centavos } from './centavos'
import { estadoDelCobro, type Cobro, type MedioDePago } from './cobro'
import { uuidV7, type FuenteDeAzar } from './uuid'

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
  readonly items: readonly ItemDeVenta[]
  readonly pagos: readonly PagoDeVenta[]
}

export type ResultadoDeVenta = { ok: true; venta: Venta } | { ok: false; error: string }

/** El reloj y el azar se pueden pasar para que el resultado sea predecible en los tests. */
export interface OpcionesDeVenta {
  ahora?: number
  azar?: FuenteDeAzar
}

/**
 * Cierra la venta: congela los ítems con su precio, deja en los pagos lo que entró a la caja con cada medio
 * (el efectivo sin el vuelto) y le pone id y fecha. Falla si el carrito está vacío, si los pagos no cubren el
 * total o si el cobro es de otro total (el carrito cambió mientras se cobraba).
 */
export function cerrarVenta(carrito: Carrito, cobro: Cobro, opciones: OpcionesDeVenta = {}): ResultadoDeVenta {
  if (carrito.items.length === 0) return { ok: false, error: 'No hay productos en la venta.' }
  const total = totalDelCarrito(carrito)
  if (cobro.totalCentavos !== total) return { ok: false, error: 'El total cambió: volvé a cobrar.' }
  const { completo, faltaCentavos, vueltoCentavos } = estadoDelCobro(cobro)
  if (!completo) return { ok: false, error: `Falta cobrar ${formatearPesos(faltaCentavos)}.` }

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
