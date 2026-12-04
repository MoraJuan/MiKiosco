import { formatearPesos, type CambioDePrecio } from '@kiosco/core'

/** Cuántos renglones se dibujan como mucho: con miles, la tabla entera traba una PC vieja y nadie la lee toda. */
export const RENGLONES_A_LA_VISTA = 300

const pesos = (monto: number | null) => (monto === null ? '—' : formatearPesos(monto))

/** La diferencia de precio en porcentaje, con signo: "+8,0 %". */
export function variacion(antes: number | null, despues: number): string {
  if (antes === null || antes === 0) return ''
  const porcentaje = ((despues - antes) / antes) * 100
  return `${porcentaje > 0 ? '+' : ''}${porcentaje.toLocaleString('es-AR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %`
}

/** La vista previa de una actualización: cada producto con su costo y su precio de antes y de después. */
export function TablaDeCambios({ cambios, titulo }: { cambios: readonly CambioDePrecio[]; titulo: string }) {
  const aLaVista = cambios.slice(0, RENGLONES_A_LA_VISTA)
  return (
    <>
      <table className="tabla">
        <caption className="visualmente-oculto">{titulo}</caption>
        <thead>
          <tr>
            <th scope="col">Producto</th>
            <th scope="col" className="tabla__numero">
              Costo antes
            </th>
            <th scope="col" className="tabla__numero">
              Costo nuevo
            </th>
            <th scope="col" className="tabla__numero">
              Precio antes
            </th>
            <th scope="col" className="tabla__numero">
              Precio nuevo
            </th>
            <th scope="col" className="tabla__numero">
              Cambio
            </th>
          </tr>
        </thead>
        <tbody>
          {aLaVista.map((c) => (
            <tr key={c.productoId}>
              <td>{c.nombre}</td>
              <td className="num">{pesos(c.antes.costoCentavos)}</td>
              <td className="num">{pesos(c.despues.costoCentavos)}</td>
              <td className="num">{pesos(c.antes.precioCentavos)}</td>
              <td className="num">
                <strong>{pesos(c.despues.precioCentavos)}</strong>
              </td>
              <td className="num">{variacion(c.antes.precioCentavos, c.despues.precioCentavos)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {cambios.length > aLaVista.length ? (
        <p className="lista__pie">
          Se muestran los primeros {RENGLONES_A_LA_VISTA} de {cambios.length.toLocaleString('es-AR')}. Al aplicar se cambian todos.
        </p>
      ) : null}
    </>
  )
}
