import { formatearPesos } from '@kiosco/core'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { ErrorDeApi } from '../../api'
import { cambiarActivoDeProducto, guardarProducto } from '../../datos/cargas'
import { db } from '../../datos/db'
import { usePuede } from '../../estado/sesion'
import {
  cambiarCampo,
  cambiarCampos,
  editarProducto,
  limpiarFormulario,
  mostrarErrores,
  useFormularioProducto
} from './estadoFormulario'
import { leerFormulario, precioCalculado, type CampoDelFormulario } from './formulario'

type Aviso = { tipo: 'hecho' | 'error' | 'info'; texto: string } | null

/**
 * El alta rápida y la edición de un producto. Pensado para el lector de barras: el foco arranca en el código,
 * el lector tipea y manda Enter, y cada Enter pasa al campo siguiente hasta guardar en el precio.
 * Si el código ya está cargado, abre ese producto para editarlo. Escape vuelve a un alta vacía.
 */
export function FormularioProducto() {
  const { valores, editando, errores, foco } = useFormularioProducto()
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState<Aviso>(null)
  const [precioEsCalculado, setPrecioEsCalculado] = useState(false)
  const [otroCodigo, setOtroCodigo] = useState('')
  // El empleado no ve costos ni márgenes: los campos ni aparecen.
  const verCostos = usePuede('verCostos')
  const campos = {
    codigo: useRef<HTMLInputElement>(null),
    nombre: useRef<HTMLInputElement>(null),
    precio: useRef<HTMLInputElement>(null),
    costo: useRef<HTMLInputElement>(null),
    margen: useRef<HTMLInputElement>(null)
  }

  const rubros = useLiveQuery(() => db.rubros.orderBy('nombre').toArray(), [])
  const proveedores = useLiveQuery(() => db.proveedores.orderBy('nombre').toArray(), [])

  useEffect(() => {
    const campo = campos[foco.campo].current
    campo?.focus()
    campo?.select()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foco])

  // Una lista nueva (otro producto o un alta) empieza sin el aviso de "precio calculado".
  useEffect(() => setPrecioEsCalculado(false), [editando])

  const errorEn = (campo: CampoDelFormulario) => errores[campo]

  /**
   * Enter en el código: pasa al nombre en el acto (lo que se tipea rápido después del Enter no puede caer en
   * el código) y, si el código ya es de un producto, lo abre para editar.
   */
  const alTerminarElCodigo = async () => {
    campos.nombre.current?.focus()
    const codigo = valores.codigo.trim()
    const existente = codigo ? await db.productos.where('codigos').equals(codigo).first() : undefined
    if (existente && existente.id !== editando?.id) {
      editarProducto(existente)
      setAviso({ tipo: 'info', texto: `Ese código ya está cargado: estás editando «${existente.nombre}».` })
    }
  }

  const pasarCon = (accion: () => void) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    accion()
  }

  const recalcular = (cambio: { costo?: string; margen?: string }) => {
    const costo = cambio.costo ?? valores.costo
    const margen = cambio.margen ?? valores.margen
    const precio = precioCalculado(costo, margen)
    cambiarCampos({ costo, margen, ...(precio ? { precio } : {}) })
    setPrecioEsCalculado(precio !== null)
  }

  const guardar = async (e?: FormEvent) => {
    e?.preventDefault()
    if (guardando) return
    const lectura = leerFormulario(valores)
    if (!lectura.ok) {
      mostrarErrores(lectura.errores)
      const primero = (['codigo', 'nombre', 'precio', 'costo', 'margen'] as const).find((c) => lectura.errores[c])
      if (primero) campos[primero].current?.focus()
      setAviso(null)
      return
    }
    setGuardando(true)
    setAviso(null)
    try {
      const producto = await guardarProducto(editando?.id ?? null, lectura.datos)
      setAviso({
        tipo: 'hecho',
        texto: `${editando ? 'Guardado' : 'Cargado'}: ${producto.nombre}, ${formatearPesos(producto.precioCentavos)}.`
      })
      setOtroCodigo('')
      limpiarFormulario()
    } catch (error) {
      if (error instanceof ErrorDeApi && error.status === 409) {
        mostrarErrores({ codigo: error.message })
        campos.codigo.current?.focus()
      }
      setAviso({ tipo: 'error', texto: textoDeError(error) })
    } finally {
      setGuardando(false)
    }
  }

  const cambiarActivo = async () => {
    if (!editando) return
    setGuardando(true)
    try {
      const producto = await cambiarActivoDeProducto(editando.id, !editando.activo)
      setAviso({ tipo: 'hecho', texto: `${producto.activo ? 'Reactivado' : 'Dado de baja'}: ${producto.nombre}.` })
      limpiarFormulario()
    } catch (error) {
      setAviso({ tipo: 'error', texto: textoDeError(error) })
    } finally {
      setGuardando(false)
    }
  }

  const cancelar = () => {
    setAviso(null)
    setOtroCodigo('')
    limpiarFormulario()
  }

  const agregarOtroCodigo = () => {
    const codigo = otroCodigo.trim()
    if (!codigo) return
    if (codigo !== valores.codigo && !valores.otrosCodigos.includes(codigo)) {
      cambiarCampo('otrosCodigos', [...valores.otrosCodigos, codigo])
    }
    setOtroCodigo('')
  }

  // Un rubro o proveedor dado de baja sigue apareciendo si es el del producto que se edita.
  const opciones = <T extends { id: string; nombre: string; activo: boolean }>(lista: T[] | undefined, elegido: string) =>
    (lista ?? []).filter((o) => o.activo || o.id === elegido)

  return (
    <form
      className="panel-carga"
      aria-labelledby="titulo-carga"
      noValidate
      onSubmit={guardar}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          cancelar()
        }
      }}
    >
      <h2 id="titulo-carga" className="panel-carga__titulo">
        {editando ? `Editando ${editando.nombre}` : 'Cargar producto'}
      </h2>

      <Campo etiqueta="Código de barras" error={errorEn('codigo')} ayuda="Escaneá o tipeá el código. Sin código, dejalo vacío.">
        {(props) => (
          <input
            {...props}
            ref={campos.codigo}
            className="entrada entrada--grande codigo"
            name="codigo"
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            value={valores.codigo}
            onChange={(e) => cambiarCampo('codigo', e.target.value)}
            onKeyDown={pasarCon(() => void alTerminarElCodigo())}
          />
        )}
      </Campo>

      <Campo etiqueta="Nombre" error={errorEn('nombre')}>
        {(props) => (
          <input
            {...props}
            ref={campos.nombre}
            className="entrada"
            name="nombre"
            autoComplete="off"
            placeholder="Coca-Cola 500 ml"
            value={valores.nombre}
            onChange={(e) => cambiarCampo('nombre', e.target.value)}
            onKeyDown={pasarCon(() => campos.precio.current?.focus())}
          />
        )}
      </Campo>

      <Campo
        etiqueta="Precio de venta"
        error={errorEn('precio')}
        ayuda={precioEsCalculado ? 'Calculado con el costo y el margen, redondeado a $10.' : 'En pesos: 1250 o 1250,50.'}
      >
        {(props) => (
          <input
            {...props}
            ref={campos.precio}
            className="entrada entrada--grande entrada--monto"
            name="precio"
            inputMode="decimal"
            autoComplete="off"
            value={valores.precio}
            onChange={(e) => {
              cambiarCampo('precio', e.target.value)
              setPrecioEsCalculado(false)
            }}
            onKeyDown={pasarCon(() => void guardar())}
          />
        )}
      </Campo>

      <div className="panel-carga__opcional">
        {verCostos ? (
          <div className="fila-de-campos">
            <Campo etiqueta="Costo (opcional)" error={errorEn('costo')}>
              {(props) => (
                <input
                  {...props}
                  ref={campos.costo}
                  className="entrada entrada--monto"
                  name="costo"
                  inputMode="decimal"
                  autoComplete="off"
                  value={valores.costo}
                  onChange={(e) => recalcular({ costo: e.target.value })}
                  onKeyDown={pasarCon(() => campos.margen.current?.focus())}
                />
              )}
            </Campo>
            <Campo etiqueta="Margen % (opcional)" error={errorEn('margen')}>
              {(props) => (
                <input
                  {...props}
                  ref={campos.margen}
                  className="entrada entrada--monto"
                  name="margen"
                  inputMode="decimal"
                  autoComplete="off"
                  value={valores.margen}
                  onChange={(e) => recalcular({ margen: e.target.value })}
                  onKeyDown={pasarCon(() => campos.precio.current?.focus())}
                />
              )}
            </Campo>
          </div>
        ) : null}

        <div className="fila-de-campos">
          <Campo etiqueta="Rubro" error={errorEn('rubroId')}>
            {(props) => (
              <select
                {...props}
                className="entrada"
                name="rubro"
                value={valores.rubroId}
                onChange={(e) => cambiarCampo('rubroId', e.target.value)}
              >
                <option value="">Sin rubro</option>
                {opciones(rubros, valores.rubroId).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nombre}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo etiqueta="Proveedor" error={errorEn('proveedorId')}>
            {(props) => (
              <select
                {...props}
                className="entrada"
                name="proveedor"
                value={valores.proveedorId}
                onChange={(e) => cambiarCampo('proveedorId', e.target.value)}
              >
                <option value="">Sin proveedor</option>
                {opciones(proveedores, valores.proveedorId).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            )}
          </Campo>
        </div>

        <Campo
          etiqueta="Stock mínimo (opcional)"
          error={errorEn('stockMinimo')}
          ayuda="Con esta cantidad o menos aparece en faltantes (F6). El stock se carga en Mercadería."
        >
          {(props) => (
            <input
              {...props}
              className="entrada entrada--monto entrada--corta"
              name="stock-minimo"
              inputMode="numeric"
              autoComplete="off"
              value={valores.stockMinimo}
              onChange={(e) => cambiarCampo('stockMinimo', e.target.value)}
            />
          )}
        </Campo>

        <Campo etiqueta="Otros códigos (opcional)" ayuda="Escaneá otro código del mismo producto y apretá Enter.">
          {(props) => (
            <input
              {...props}
              className="entrada codigo"
              name="otro-codigo"
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              value={otroCodigo}
              onChange={(e) => setOtroCodigo(e.target.value)}
              onKeyDown={pasarCon(agregarOtroCodigo)}
            />
          )}
        </Campo>
        {valores.otrosCodigos.length > 0 ? (
          <ul className="codigos-extra" aria-label="Otros códigos">
            {valores.otrosCodigos.map((c) => (
              <li key={c}>
                <span className="codigo">{c}</span>
                <button
                  type="button"
                  className="boton boton--texto"
                  aria-label={`Quitar el código ${c}`}
                  onClick={() => cambiarCampo('otrosCodigos', valores.otrosCodigos.filter((o) => o !== c))}
                >
                  Quitar
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <label className="casilla">
          <input
            type="checkbox"
            name="acceso-directo"
            checked={valores.accesoDirecto}
            onChange={(e) => cambiarCampo('accesoDirecto', e.target.checked)}
          />
          <span>
            Acceso directo en la venta
            <span className="campo__ayuda casilla__ayuda">
              Para lo que se vende sin código: pan, cigarrillos sueltos.
            </span>
          </span>
        </label>
      </div>

      {aviso ? (
        <p className={`aviso aviso--${aviso.tipo === 'info' ? 'hecho' : aviso.tipo}`} role={aviso.tipo === 'error' ? 'alert' : 'status'}>
          {aviso.texto}
        </p>
      ) : null}

      <div className="acciones">
        <button type="submit" className="boton boton--primario" disabled={guardando}>
          {guardando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Cargar producto'}
        </button>
        {editando ? (
          <button type="button" className="boton boton--peligro" disabled={guardando} onClick={() => void cambiarActivo()}>
            {editando.activo ? 'Dar de baja' : 'Reactivar'}
          </button>
        ) : null}
        <button type="button" className="boton boton--texto" onClick={cancelar}>
          {editando ? 'Cancelar' : 'Limpiar'} <span className="tecla">Esc</span>
        </button>
      </div>
    </form>
  )
}

function textoDeError(error: unknown): string {
  if (error instanceof ErrorDeApi && error.sinConexion) {
    return 'No se pudo guardar: no hay conexión con el servidor. Lo que escribiste sigue acá; probá de nuevo cuando vuelva.'
  }
  return error instanceof ErrorDeApi ? error.message : 'No se pudo guardar en esta caja. Probá de nuevo.'
}

/** Un campo con su etiqueta arriba y una línea de ayuda o error abajo, atada con `aria-describedby`. */
function Campo({
  etiqueta,
  error,
  ayuda,
  children
}: {
  etiqueta: string
  error?: string | undefined
  ayuda?: string
  children: (props: { id: string; 'aria-invalid'?: true; 'aria-describedby': string }) => ReactNode
}) {
  const id = `campo-${etiqueta.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return (
    <div className="campo">
      <label className="campo__etiqueta" htmlFor={id}>
        {etiqueta}
      </label>
      {children({ id, 'aria-describedby': `${id}-ayuda`, ...(error ? { 'aria-invalid': true as const } : {}) })}
      <span id={`${id}-ayuda`} className={`campo__ayuda${error ? ' campo__ayuda--error' : ''}`}>
        {error ?? ayuda ?? ''}
      </span>
    </div>
  )
}
