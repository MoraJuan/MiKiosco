import { formatearPesos, type ItemDelCarrito } from '@kiosco/core'
import { memo, useEffect } from 'react'
import { useVenta } from '../../estado/venta'

/**
 * Los renglones de la venta en curso. Cada renglón es un componente memorizado: agregar o cambiar uno no
 * vuelve a dibujar los demás (el carrito de `core` conserva los renglones que no cambian).
 */
export function ListaDeItems() {
  const items = useVenta((s) => s.carrito.items)
  const elegido = useVenta((s) => s.elegido)

  useEffect(() => {
    document.getElementById(`renglon-${elegido}`)?.scrollIntoView({ block: 'nearest' })
  }, [elegido, items.length])

  if (items.length === 0) {
    return (
      <div className="vacio items-vacio">
        <strong>Escaneá un producto para empezar la venta.</strong>
        <p>Sin código: escribí el nombre, o usá un acceso directo.</p>
      </div>
    )
  }

  return (
    <div className="items">
      <table className="tabla tabla--venta" aria-label="Productos de la venta">
        <thead>
          <tr>
            <th scope="col">Producto</th>
            <th scope="col" className="num">
              Cantidad
            </th>
            <th scope="col" className="num">
              Precio
            </th>
            <th scope="col" className="num">
              Subtotal
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => (
            <Renglon key={item.productoId} item={item} indice={i} elegido={i === elegido} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

const Renglon = memo(function Renglon({ item, indice, elegido }: { item: ItemDelCarrito; indice: number; elegido: boolean }) {
  return (
    <tr id={`renglon-${indice}`} aria-selected={elegido} onClick={() => useVenta.setState({ elegido: indice })}>
      <td>{item.descripcion}</td>
      <td className="num">{item.cantidad}</td>
      <td className="num">{formatearPesos(item.precioUnitarioCentavos)}</td>
      <td className="num">{formatearPesos(item.subtotalCentavos)}</td>
    </tr>
  )
})
