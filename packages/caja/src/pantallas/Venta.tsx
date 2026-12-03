import { formatearPesos } from '@kiosco/core'

/** La venta llega en el issue #6. Por ahora muestra el total en cero. */
export function Venta() {
  return (
    <section className="venta" aria-label="Venta">
      <p className="total-etiqueta">Total</p>
      <p className="total monto">{formatearPesos(0)}</p>
    </section>
  )
}
