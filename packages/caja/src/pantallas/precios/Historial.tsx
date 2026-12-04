import { formatearPesos } from '@kiosco/core'
import { useEffect, useState } from 'react'
import {
  listarActualizaciones,
  verActualizacion,
  type CambioDelHistorial,
  type ResumenDeActualizacion
} from '../../datos/precios'
import { mensajeDe } from './comun'
import { RENGLONES_A_LA_VISTA, variacion } from './TablaDeCambios'

const fecha = (iso: string) => new Date(iso).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })
const pesos = (monto: number | null) => (monto === null ? '—' : formatearPesos(monto))

/** Las actualizaciones aplicadas, y qué precios cambió cada una. Se lee de la API: necesita conexión. */
export function Historial({ activa }: { activa: boolean }) {
  const [actualizaciones, setActualizaciones] = useState<ResumenDeActualizacion[] | null>(null)
  const [elegida, setElegida] = useState<(ResumenDeActualizacion & { cambios: CambioDelHistorial[] }) | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!activa) return
    setError(null)
    listarActualizaciones()
      .then(setActualizaciones)
      .catch((e: unknown) => setError(mensajeDe(e, 'No se pudo leer el historial.')))
  }, [activa])

  const abrir = async (id: string) => {
    setError(null)
    try {
      setElegida(await verActualizacion(id))
    } catch (e) {
      setError(mensajeDe(e, 'No se pudo leer la actualización.'))
    }
  }

  if (elegida) {
    return (
      <div className="precios">
        <div className="precios__resumen">
          <button type="button" className="boton" onClick={() => setElegida(null)} autoFocus>
            ← Volver al historial
          </button>
          <span>
            <strong>{elegida.descripcion}</strong> · {fecha(elegida.fecha)} · {elegida.usuario}
          </span>
        </div>
        <table className="tabla">
          <caption className="visualmente-oculto">Precios que cambió {elegida.descripcion}</caption>
          <thead>
            <tr>
              <th scope="col">Producto</th>
              <th scope="col" className="tabla__numero">
                Costo antes
              </th>
              <th scope="col" className="tabla__numero">
                Costo después
              </th>
              <th scope="col" className="tabla__numero">
                Precio antes
              </th>
              <th scope="col" className="tabla__numero">
                Precio después
              </th>
              <th scope="col" className="tabla__numero">
                Cambio
              </th>
            </tr>
          </thead>
          <tbody>
            {elegida.cambios.slice(0, RENGLONES_A_LA_VISTA * 10).map((c) => (
              <tr key={c.productoId}>
                <td>
                  {c.nombre}
                  {c.nuevo ? <span className="etiqueta-suave"> · nuevo</span> : null}
                </td>
                <td className="num">{pesos(c.costoAntesCentavos)}</td>
                <td className="num">{pesos(c.costoDespuesCentavos)}</td>
                <td className="num">{pesos(c.precioAntesCentavos)}</td>
                <td className="num">{pesos(c.precioDespuesCentavos)}</td>
                <td className="num">{variacion(c.precioAntesCentavos, c.precioDespuesCentavos)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <div className="precios">
      {error ? (
        <p className="aviso aviso--error" role="alert">
          {error}
        </p>
      ) : null}
      {actualizaciones === null ? (
        error ? null : <p className="vacio">Cargando el historial…</p>
      ) : actualizaciones.length === 0 ? (
        <p className="vacio">Todavía no se actualizaron precios en masa. Cada actualización queda acá, con lo que cambió.</p>
      ) : (
        <table className="tabla">
          <caption className="visualmente-oculto">Actualizaciones de precios</caption>
          <thead>
            <tr>
              <th scope="col">Cuándo</th>
              <th scope="col">Qué</th>
              <th scope="col">Quién</th>
              <th scope="col" className="tabla__numero">
                Productos
              </th>
            </tr>
          </thead>
          <tbody>
            {actualizaciones.map((a) => (
              <tr key={a.id}>
                <td className="num">{fecha(a.fecha)}</td>
                <td>
                  <button type="button" className="boton boton--texto" onClick={() => void abrir(a.id)}>
                    {a.descripcion}
                  </button>
                </td>
                <td>{a.usuario}</td>
                <td className="num">{a.productos.toLocaleString('es-AR')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
