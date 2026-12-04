import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { db } from '../../datos/db'
import { productosParaActualizar } from '../../datos/precios'
import { actualizarCatalogo } from '../../estado/catalogo'
import { useConexion } from '../../estado/conexion'
import { AumentoPorPorcentaje } from './AumentoPorPorcentaje'
import { Historial } from './Historial'
import { ListaDeProveedor } from './ListaDeProveedor'

const SECCIONES = [
  { id: 'porcentaje', titulo: 'Aumento por porcentaje' },
  { id: 'lista', titulo: 'Lista de proveedor' },
  { id: 'historial', titulo: 'Historial' }
] as const
type Seccion = (typeof SECCIONES)[number]['id']

/**
 * Actualizar precios (F5), solo para el dueño. La vista previa sale del catálogo guardado en la caja; aplicar
 * necesita conexión. Por la inflación, es lo que más se usa después de vender.
 */
export function Precios({ activa }: { activa: boolean }) {
  const [seccion, setSeccion] = useState<Seccion>('porcentaje')
  const conexion = useConexion((s) => s.conexion)
  const pestanas = useRef<(HTMLButtonElement | null)[]>([])
  const productos = useLiveQuery(() => productosParaActualizar(db), [], null)
  const rubros = useLiveQuery(() => db.rubros.orderBy('nombre').toArray(), [], [])
  const proveedores = useLiveQuery(() => db.proveedores.orderBy('nombre').toArray(), [], [])

  // Al entrar: trae lo último del catálogo, para que la vista previa parta de los precios de hoy.
  useEffect(() => {
    if (activa) void actualizarCatalogo()
  }, [activa])

  const moverConFlechas = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    const actual = SECCIONES.findIndex((s) => s.id === seccion)
    const siguiente = (actual + (e.key === 'ArrowRight' ? 1 : SECCIONES.length - 1)) % SECCIONES.length
    setSeccion(SECCIONES[siguiente]!.id)
    pestanas.current[siguiente]?.focus()
  }

  return (
    <section aria-label="Actualizar precios">
      <div className="pestanas" role="tablist" aria-label="Actualizar precios" onKeyDown={moverConFlechas}>
        {SECCIONES.map((s, i) => (
          <button
            key={s.id}
            ref={(el) => {
              pestanas.current[i] = el
            }}
            type="button"
            role="tab"
            id={`pestana-precios-${s.id}`}
            aria-selected={seccion === s.id}
            aria-controls={`seccion-precios-${s.id}`}
            tabIndex={seccion === s.id ? 0 : -1}
            onClick={() => setSeccion(s.id)}
          >
            {s.titulo}
          </button>
        ))}
      </div>

      {conexion === 'sin red' || conexion === 'sin api' ? (
        <p className="aviso aviso--sin-conexion aviso--separado" role="status">
          Sin conexión con el servidor. Podés armar la vista previa con el catálogo de esta caja; para aplicarla hace falta
          conexión.
        </p>
      ) : null}

      <div className="lista" role="tabpanel" id={`seccion-precios-${seccion}`} aria-labelledby={`pestana-precios-${seccion}`}>
        {productos === null ? (
          <p className="vacio">Cargando el catálogo…</p>
        ) : (
          <>
            <div hidden={seccion !== 'porcentaje'}>
              <AumentoPorPorcentaje productos={productos} rubros={rubros} proveedores={proveedores} />
            </div>
            <div hidden={seccion !== 'lista'}>
              <ListaDeProveedor productos={productos} proveedores={proveedores} />
            </div>
            {seccion === 'historial' ? <Historial activa={activa} /> : null}
          </>
        )}
      </div>
    </section>
  )
}
