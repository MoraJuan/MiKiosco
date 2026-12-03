import { buscarProductos, formatearPesos } from '@kiosco/core'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { db } from '../../datos/db'
import { actualizarCatalogo, useCatalogo } from '../../estado/catalogo'
import { editarProducto } from './estadoFormulario'

/** Más filas que esto hacen lenta a una PC vieja; para encontrar el resto, se busca. */
const FILAS_A_MOSTRAR = 200

const horaCorta = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit' })

/**
 * El catálogo guardado en la caja, con búsqueda al tipear. Lee solo de la base local, así funciona sin red.
 * Desde la búsqueda: flechas para elegir, Enter para editar el elegido. F4 lleva a la búsqueda.
 */
export function ListaProductos({ activa }: { activa: boolean }) {
  const productos = useLiveQuery(() => db.productos.toArray(), [])
  const rubros = useLiveQuery(() => db.rubros.toArray(), [])
  const catalogo = useCatalogo()
  const [consulta, setConsulta] = useState('')
  const [verBajas, setVerBajas] = useState(false)
  const [elegido, setElegido] = useState(0)
  const busqueda = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!activa) return
    const alApretar = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'F4') return
      e.preventDefault()
      busqueda.current?.focus()
      busqueda.current?.select()
    }
    window.addEventListener('keydown', alApretar)
    return () => window.removeEventListener('keydown', alApretar)
  }, [activa])

  const nombreDeRubro = useMemo(() => new Map((rubros ?? []).map((r) => [r.id, r.nombre])), [rubros])
  const encontrados = useMemo(
    () => buscarProductos((productos ?? []).filter((p) => verBajas || p.activo), consulta),
    [productos, consulta, verBajas]
  )
  const visibles = encontrados.slice(0, FILAS_A_MOSTRAR)
  const filaElegida = Math.min(elegido, Math.max(visibles.length - 1, 0))

  const moverse = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const paso = e.key === 'ArrowDown' ? 1 : -1
      setElegido(Math.max(0, Math.min(visibles.length - 1, filaElegida + paso)))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const producto = visibles[filaElegida]
      if (producto) editarProducto(producto)
    } else if (e.key === 'Escape' && consulta) {
      e.preventDefault()
      setConsulta('')
    }
  }

  useEffect(() => {
    document.getElementById(`producto-${visibles[filaElegida]?.id}`)?.scrollIntoView({ block: 'nearest' })
  }, [filaElegida, visibles])

  return (
    <section className="lista" aria-labelledby="titulo-lista">
      <h2 id="titulo-lista" className="visualmente-oculto">
        Catálogo
      </h2>
      <div className="lista__cabecera">
        <div className="campo">
          <label className="campo__etiqueta" htmlFor="buscar-producto">
            Buscar por nombre o código <span className="tecla">F4</span>
          </label>
          <input
            ref={busqueda}
            id="buscar-producto"
            className="entrada"
            type="search"
            autoComplete="off"
            spellCheck={false}
            placeholder="coca 500"
            role="combobox"
            aria-expanded="true"
            aria-controls="tabla-productos"
            aria-activedescendant={visibles[filaElegida] ? `producto-${visibles[filaElegida].id}` : undefined}
            value={consulta}
            onChange={(e) => {
              setConsulta(e.target.value)
              setElegido(0)
            }}
            onKeyDown={moverse}
          />
        </div>
        <label className="casilla">
          <input type="checkbox" checked={verBajas} onChange={(e) => setVerBajas(e.target.checked)} />
          <span>Ver los dados de baja</span>
        </label>
      </div>

      <EstadoDelCatalogo catalogo={catalogo} />

      {productos === undefined ? (
        <Esqueleto />
      ) : productos.length === 0 ? (
        <div className="vacio">
          <strong>Todavía no hay productos en esta caja.</strong>
          <p>Escaneá un código en «Código de barras» para cargar el primero.</p>
        </div>
      ) : visibles.length === 0 ? (
        <div className="vacio">
          <strong>Ningún producto coincide con «{consulta}».</strong>
          <p>Probá con otra palabra o con el código, o cargalo en el formulario.</p>
        </div>
      ) : (
        <table className="tabla tabla--elegible" id="tabla-productos" role="listbox" aria-label="Productos">
          <thead>
            <tr>
              <th scope="col">Nombre</th>
              <th scope="col">Código</th>
              <th scope="col">Rubro</th>
              <th scope="col" className="num">
                Precio
              </th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((p, i) => (
              <tr
                key={p.id}
                id={`producto-${p.id}`}
                role="option"
                aria-selected={i === filaElegida}
                className={p.activo ? undefined : 'tabla__inactivo'}
                onClick={() => {
                  setElegido(i)
                  editarProducto(p)
                }}
              >
                <td>
                  {p.nombre}
                  {p.activo ? '' : ' (de baja)'}
                  {p.accesoDirecto ? <span className="etiqueta-suave">acceso directo</span> : null}
                </td>
                <td className="codigo">
                  {p.codigos[0] ?? ''}
                  {p.codigos.length > 1 ? <span className="etiqueta-suave">y {p.codigos.length - 1} más</span> : null}
                </td>
                <td>{p.rubroId ? (nombreDeRubro.get(p.rubroId) ?? '') : ''}</td>
                <td className="num">{formatearPesos(p.precioCentavos)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {productos && encontrados.length > FILAS_A_MOSTRAR ? (
        <p className="lista__pie">
          Se ven {FILAS_A_MOSTRAR} de {encontrados.length.toLocaleString('es-AR')}. Escribí en la búsqueda para encontrar el resto.
        </p>
      ) : null}

      <dl className="atajos" aria-label="Teclas">
        <div>
          <dt className="tecla">Enter</dt>
          <dd>siguiente campo, y guardar en el precio</dd>
        </div>
        <div>
          <dt className="tecla">Esc</dt>
          <dd>limpiar el formulario</dd>
        </div>
        <div>
          <dt className="tecla">F4</dt>
          <dd>buscar; flechas y Enter para editar</dd>
        </div>
      </dl>
    </section>
  )
}

function EstadoDelCatalogo({ catalogo }: { catalogo: ReturnType<typeof useCatalogo.getState> }) {
  if (catalogo.estado === 'error') {
    return (
      <div className="aviso aviso--sin-conexion fila-aviso" role="status">
        <span>No se pudo actualizar el catálogo: {catalogo.mensaje} Se muestra lo guardado en esta caja.</span>
        <button type="button" className="boton" onClick={() => void actualizarCatalogo()}>
          Reintentar
        </button>
      </div>
    )
  }
  return (
    <p className="lista__pie" role="status">
      {catalogo.estado === 'sincronizando'
        ? 'Actualizando el catálogo…'
        : catalogo.estado === 'al dia'
          ? `Catálogo actualizado a las ${horaCorta.format(catalogo.cuando)}.`
          : ''}
    </p>
  )
}

function Esqueleto() {
  return (
    <div className="lista" aria-label="Cargando el catálogo" aria-busy="true">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="esqueleto" />
      ))}
    </div>
  )
}
