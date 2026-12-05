import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { db } from '../../datos/db'
import { productosConStock } from '../../datos/stock'
import { actualizarCatalogo } from '../../estado/catalogo'
import { useConexion } from '../../estado/conexion'
import { CargaDeMercaderia } from './CargaDeMercaderia'
import { Faltantes } from './Faltantes'

const SECCIONES = [
  { id: 'faltantes', titulo: 'Faltantes' },
  { id: 'carga', titulo: 'Cargar mercadería' }
] as const
type Seccion = (typeof SECCIONES)[number]['id']

/**
 * Mercadería (F6): la lista de faltantes y la carga de ingresos y conteos. Los faltantes salen de la base local
 * (con lo vendido que no subió); cargar mercadería necesita conexión.
 */
export function Mercaderia({ activa }: { activa: boolean }) {
  const [seccion, setSeccion] = useState<Seccion>('faltantes')
  const conexion = useConexion((s) => s.conexion)
  const pestanas = useRef<(HTMLButtonElement | null)[]>([])
  const productos = useLiveQuery(() => productosConStock(db), [], null)
  const proveedores = useLiveQuery(() => db.proveedores.orderBy('nombre').toArray(), [], [])

  // Al entrar: trae el stock más nuevo de la nube.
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
    <section aria-label="Mercadería">
      <div className="pestanas" role="tablist" aria-label="Mercadería" onKeyDown={moverConFlechas}>
        {SECCIONES.map((s, i) => (
          <button
            key={s.id}
            ref={(el) => {
              pestanas.current[i] = el
            }}
            type="button"
            role="tab"
            id={`pestana-mercaderia-${s.id}`}
            aria-selected={seccion === s.id}
            aria-controls={`seccion-mercaderia-${s.id}`}
            tabIndex={seccion === s.id ? 0 : -1}
            onClick={() => setSeccion(s.id)}
          >
            {s.titulo}
          </button>
        ))}
      </div>

      {conexion === 'sin red' || conexion === 'sin api' ? (
        <p className="aviso aviso--sin-conexion aviso--separado" role="status">
          Sin conexión con el servidor. Los faltantes se ven con lo que sabe esta caja; para guardar mercadería hace falta
          conexión.
        </p>
      ) : null}

      <div
        className="lista"
        role="tabpanel"
        id={`seccion-mercaderia-${seccion}`}
        aria-labelledby={`pestana-mercaderia-${seccion}`}
      >
        {productos === null ? (
          <p className="vacio">Cargando el catálogo…</p>
        ) : (
          <>
            {seccion === 'faltantes' ? <Faltantes productos={productos} proveedores={proveedores} /> : null}
            {/* La carga queda montada: ir a ver los faltantes no pierde lo escaneado. */}
            <div hidden={seccion !== 'carga'}>
              <CargaDeMercaderia productos={productos} />
            </div>
          </>
        )}
      </div>
    </section>
  )
}
