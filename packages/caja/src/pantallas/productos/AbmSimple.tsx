import { useLiveQuery } from 'dexie-react-hooks'
import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ErrorDeApi } from '../../api'

interface Fila {
  id: string
  nombre: string
  activo: boolean
  [campo: string]: unknown
}

interface Campo {
  clave: string
  etiqueta: string
  ejemplo: string
  opcional?: boolean
}

type Valores = Record<string, string>

interface Props<T extends Fila> {
  /** En singular y en plural, para los textos: "rubro", "rubros". */
  cosa: string
  cosas: string
  /** Lee la lista de la base local, ordenada por nombre. */
  leer: () => Promise<T[]>
  campos: Campo[]
  crear: (valores: Valores) => Promise<unknown>
  editar: (id: string, cambios: Valores & { activo?: boolean }) => Promise<unknown>
  /** Para qué sirve, en una línea: se muestra cuando todavía no hay ninguno. */
  vacio: string
}

const mensajeDe = (error: unknown) => (error instanceof ErrorDeApi ? error.message : 'No se pudo guardar.')

/**
 * Alta, edición en línea y baja de algo simple del catálogo (rubros, proveedores): una fila de campos
 * para agregar y una tabla donde Enter edita, Enter guarda y Escape cancela. Todo pasa por la API.
 */
export function AbmSimple<T extends Fila>({ cosa, cosas, leer, campos, crear, editar, vacio }: Props<T>) {
  const filas = useLiveQuery(leer, [])
  const vacios = Object.fromEntries(campos.map((c) => [c.clave, '']))
  const [nuevo, setNuevo] = useState<Valores>(vacios)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [editando, setEditando] = useState<{ id: string; valores: Valores } | null>(null)
  const primerCampo = useRef<HTMLInputElement>(null)
  const idBase = useId()

  const agregar = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setHecho(null)
    setGuardando(true)
    try {
      await crear(nuevo)
      setHecho(`Agregado: ${nuevo.nombre?.trim()}.`)
      setNuevo(vacios)
      primerCampo.current?.focus()
    } catch (err) {
      setError(mensajeDe(err))
    } finally {
      setGuardando(false)
    }
  }

  const guardarEdicion = async () => {
    if (!editando) return
    setError(null)
    setGuardando(true)
    try {
      await editar(editando.id, editando.valores)
      setHecho(`Guardado: ${editando.valores.nombre?.trim()}.`)
      setEditando(null)
    } catch (err) {
      setError(mensajeDe(err))
    } finally {
      setGuardando(false)
    }
  }

  const cambiarActivo = async (fila: T) => {
    setError(null)
    try {
      await editar(fila.id, { activo: !fila.activo } as Valores & { activo: boolean })
      setHecho(fila.activo ? `Dado de baja: ${fila.nombre}.` : `Reactivado: ${fila.nombre}.`)
    } catch (err) {
      setError(mensajeDe(err))
    }
  }

  const teclasDeEdicion = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      void guardarEdicion()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setEditando(null)
    }
  }

  return (
    <div className="lista">
      <form className="alta-en-linea" onSubmit={agregar} aria-label={`Agregar ${cosa}`}>
        {campos.map((c, i) => (
          <label key={c.clave} className="campo">
            <span className="campo__etiqueta">
              {c.etiqueta}
              {c.opcional ? ' (opcional)' : ''}
            </span>
            <input
              ref={i === 0 ? primerCampo : undefined}
              className="entrada"
              name={c.clave}
              autoComplete="off"
              placeholder={c.ejemplo}
              value={nuevo[c.clave] ?? ''}
              onChange={(e) => setNuevo({ ...nuevo, [c.clave]: e.target.value })}
            />
          </label>
        ))}
        <button type="submit" className="boton boton--primario" disabled={guardando}>
          {guardando ? 'Guardando…' : `Agregar ${cosa}`}
        </button>
      </form>

      {error ? (
        <p className="aviso aviso--error" role="alert">
          {error}
        </p>
      ) : hecho ? (
        <p className="aviso aviso--hecho" role="status">
          {hecho}
        </p>
      ) : null}

      {filas === undefined ? (
        <p className="vacio">Cargando {cosas}…</p>
      ) : filas.length === 0 ? (
        <div className="vacio">
          <strong>Todavía no hay {cosas}.</strong>
          <p>{vacio}</p>
        </div>
      ) : (
        <table className="tabla">
          <thead>
            <tr>
              {campos.map((c) => (
                <th key={c.clave} scope="col">
                  {c.etiqueta}
                </th>
              ))}
              <th scope="col">Estado</th>
              <th scope="col">
                <span className="visualmente-oculto">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {filas.map((fila) =>
              editando?.id === fila.id ? (
                <tr key={fila.id}>
                  {campos.map((c, i) => (
                    <td key={c.clave}>
                      <input
                        className="entrada"
                        aria-label={c.etiqueta}
                        id={`${idBase}-${c.clave}`}
                        autoFocus={i === 0}
                        value={editando.valores[c.clave] ?? ''}
                        onChange={(e) => setEditando({ ...editando, valores: { ...editando.valores, [c.clave]: e.target.value } })}
                        onKeyDown={teclasDeEdicion}
                      />
                    </td>
                  ))}
                  <td>{fila.activo ? 'Activo' : 'De baja'}</td>
                  <td>
                    <div className="acciones">
                      <button type="button" className="boton boton--primario" disabled={guardando} onClick={() => void guardarEdicion()}>
                        Guardar
                      </button>
                      <button type="button" className="boton boton--texto" onClick={() => setEditando(null)}>
                        Cancelar
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                <tr key={fila.id} className={fila.activo ? undefined : 'tabla__inactivo'}>
                  {campos.map((c) => (
                    <td key={c.clave}>{String(fila[c.clave] ?? '')}</td>
                  ))}
                  <td>{fila.activo ? 'Activo' : 'De baja'}</td>
                  <td>
                    <div className="acciones">
                      <button
                        type="button"
                        className="boton"
                        onClick={() =>
                          setEditando({
                            id: fila.id,
                            valores: Object.fromEntries(campos.map((c) => [c.clave, String(fila[c.clave] ?? '')]))
                          })
                        }
                      >
                        Editar
                      </button>
                      <button type="button" className="boton boton--texto" onClick={() => void cambiarActivo(fila)}>
                        {fila.activo ? 'Dar de baja' : 'Reactivar'}
                      </button>
                    </div>
                  </td>
                </tr>
              )
            )}
          </tbody>
        </table>
      )}
    </div>
  )
}
