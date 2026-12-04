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
      <div className="listo">
        <IlustracionLector />
        <div className="listo__textos">
          <strong className="listo__titulo">¡Listo para vender!</strong>
          <p className="listo__bajada">Escaneá un producto para comenzar</p>
          <svg className="listo__trazo" viewBox="0 0 120 12" aria-hidden="true">
            <path d="M2 9C30 3 80 1 118 4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <p className="listo__ayuda">Sin código: escribí el nombre, o usá un acceso directo.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="tarjeta items">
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

const Renglon = memo(function Renglon({
  item,
  indice,
  elegido
}: {
  item: ItemDelCarrito
  indice: number
  elegido: boolean
}) {
  return (
    <tr id={`renglon-${indice}`} aria-selected={elegido} onClick={() => useVenta.setState({ elegido: indice })}>
      <td>{item.descripcion}</td>
      <td className="num">{item.cantidad}</td>
      <td className="num">{formatearPesos(item.precioUnitarioCentavos)}</td>
      <td className="num">{formatearPesos(item.subtotalCentavos)}</td>
    </tr>
  )
})

/** El lector de códigos leyendo una etiqueta. Decorativo: el texto de al lado dice lo mismo. */
function IlustracionLector() {
  return (
    <svg className="listo__ilustracion" viewBox="0 0 320 240" aria-hidden="true" focusable="false">
      <ellipse cx="160" cy="130" rx="150" ry="100" className="ilus-fondo" />
      <ellipse cx="200" cy="212" rx="90" ry="14" className="ilus-sombra" />
      <g transform="rotate(-14 110 160)">
        <rect x="52" y="118" width="130" height="78" rx="10" className="ilus-etiqueta" />
        <g className="ilus-barras">
          <rect x="68" y="132" width="5" height="50" />
          <rect x="77" y="132" width="2" height="50" />
          <rect x="83" y="132" width="6" height="50" />
          <rect x="93" y="132" width="3" height="50" />
          <rect x="100" y="132" width="2" height="50" />
          <rect x="106" y="132" width="7" height="50" />
          <rect x="117" y="132" width="3" height="50" />
          <rect x="124" y="132" width="5" height="50" />
          <rect x="133" y="132" width="2" height="50" />
          <rect x="139" y="132" width="6" height="50" />
          <rect x="149" y="132" width="3" height="50" />
          <rect x="156" y="132" width="9" height="50" />
        </g>
      </g>
      <g className="ilus-rayos">
        <path d="M96 92 104 106" />
        <path d="M118 84 116 100" />
        <path d="M82 112 96 118" />
      </g>
      <g transform="rotate(-16 220 130)">
        <path
          d="M214 128h44l16 78a14 14 0 0 1-13.7 17h-14.6a14 14 0 0 1-13.7-11.2z"
          className="ilus-lector"
        />
        <rect x="150" y="70" width="140" height="64" rx="28" className="ilus-lector" />
        <rect x="150" y="84" width="16" height="36" rx="6" className="ilus-ventana" />
        <path d="M178 80h80" className="ilus-brillo" />
        <circle cx="262" cy="96" r="5" className="ilus-luz" />
      </g>
    </svg>
  )
}
