import type { TipoDeMovimientoDeStock } from '@kiosco/core'
import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { Producto } from '../../datos/catalogo'
import { db } from '../../datos/db'
import { guardarCarga } from '../../datos/stock'
import { buscarPorCodigo, buscarPorNombre } from '../../datos/ventas'
import { usePuede } from '../../estado/sesion'
import { leerEntrada } from '../venta/entrada'
import { mensajeDe, type Aviso } from '../precios/comun'
import { agregarRenglon, armarCarga, type RenglonDeCarga } from './carga'

const TIPOS: { id: TipoDeMovimientoDeStock; titulo: string; ayuda: string }[] = [
  { id: 'ingreso', titulo: 'Ingreso', ayuda: 'Llegó mercadería: suma al stock.' },
  { id: 'conteo', titulo: 'Conteo', ayuda: 'Contaste lo que hay: reemplaza el stock.' }
]

/**
 * Cargar mercadería escaneando: cada escaneo suma una unidad (o `12*código` suma doce). En un ingreso se puede
 * poner el costo nuevo de lo que llegó. Guardar necesita conexión; si falla, la carga queda en pantalla.
 */
export function CargaDeMercaderia({ productos }: { productos: Producto[] }) {
  const verCostos = usePuede('verCostos')
  const [tipo, setTipo] = useState<TipoDeMovimientoDeStock>('ingreso')
  const [renglones, setRenglones] = useState<RenglonDeCarga[]>([])
  const [texto, setTexto] = useState('')
  const [opciones, setOpciones] = useState<{ productos: Producto[]; cantidad: number } | null>(null)
  const [aviso, setAviso] = useState<Aviso>(null)
  const [guardando, setGuardando] = useState(false)
  const escaneo = useRef<HTMLInputElement>(null)
  /** Los renglones que se están guardando: lo que se escanee mientras tanto va aparte. */
  const enVuelo = useRef<ReadonlySet<string>>(new Set())
  const porId = useMemo(() => new Map(productos.map((p) => [p.id, p])), [productos])

  const agregar = (producto: Producto, cantidad: number) => {
    // El stock que se muestra es el de esta caja (con lo vendido sin subir), no el que quedó en la base.
    setRenglones((actuales) =>
      agregarRenglon(actuales, porId.get(producto.id) ?? producto, cantidad, Date.now(), enVuelo.current)
    )
    setOpciones(null)
    setAviso(null)
    escaneo.current?.focus()
  }

  const leer = async (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setTexto('')
      setOpciones(null)
      return
    }
    if (e.key !== 'Enter') return
    e.preventDefault()
    // El campo se vacía en el acto: lo próximo que mande el lector empieza limpio, aunque la búsqueda tarde.
    setTexto('')
    const entrada = leerEntrada(texto)
    if (entrada.tipo === 'cobrar') return
    if (entrada.tipo !== 'producto') {
      setAviso({ tipo: 'error', texto: entrada.tipo === 'invalida' ? entrada.error : 'Escribí la cantidad y el código: 12*779…' })
      return
    }
    const porCodigo = await buscarPorCodigo(db, entrada.texto)
    if (porCodigo) return agregar(porCodigo, entrada.cantidad)
    const encontrados = await buscarPorNombre(db, entrada.texto, 8)
    if (encontrados.length === 1) return agregar(encontrados[0]!, entrada.cantidad)
    if (encontrados.length === 0) {
      setAviso({ tipo: 'error', texto: `No hay ningún producto con «${entrada.texto}». Cargalo primero en Productos (F2).` })
      return
    }
    setOpciones({ productos: encontrados, cantidad: entrada.cantidad })
  }

  const cambiar = (id: string, cambios: Partial<Pick<RenglonDeCarga, 'cantidad' | 'costo'>>) =>
    setRenglones((actuales) => actuales.map((r) => (r.id === id ? { ...r, ...cambios } : r)))

  const guardar = async () => {
    const lectura = armarCarga(tipo, renglones)
    if (!lectura.ok) {
      setAviso({ tipo: 'error', texto: lectura.error })
      return
    }
    setGuardando(true)
    setAviso(null)
    enVuelo.current = new Set(lectura.carga.renglones.map((r) => r.id))
    try {
      await guardarCarga(lectura.carga)
      const cuantos = lectura.carga.renglones.length
      // Se sacan solo los guardados: lo que se escaneó mientras se guardaba queda para la próxima.
      const guardados = new Set(lectura.carga.renglones.map((r) => r.id))
      setRenglones((actuales) => actuales.filter((r) => !guardados.has(r.id)))
      setAviso({
        tipo: 'hecho',
        texto: `Listo: ${tipo === 'ingreso' ? 'ingreso' : 'conteo'} de ${cuantos.toLocaleString('es-AR')} ${cuantos === 1 ? 'producto guardado' : 'productos guardado'}.`
      })
    } catch (error) {
      setAviso({ tipo: 'error', texto: mensajeDe(error, 'No se pudo guardar.') })
    } finally {
      enVuelo.current = new Set()
      setGuardando(false)
      escaneo.current?.focus()
    }
  }

  const unidades = renglones.reduce((s, r) => s + (Number(r.cantidad) || 0), 0)
  const conCosto = tipo === 'ingreso' && verCostos

  return (
    <div className="stock">
      <div className="stock__opciones">
        <fieldset className="selector-de-tipo">
          <legend className="campo__etiqueta">Qué cargás</legend>
          {TIPOS.map((t) => (
            <label key={t.id} className="casilla">
              <input type="radio" name="tipo-de-carga" checked={tipo === t.id} onChange={() => setTipo(t.id)} />
              <span>
                {t.titulo}
                <span className="campo__ayuda casilla__ayuda">{t.ayuda}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="campo stock__escaneo">
          <label className="campo__etiqueta" htmlFor="escanear-mercaderia">
            Escaneá o buscá el producto
          </label>
          <input
            ref={escaneo}
            id="escanear-mercaderia"
            className="entrada codigo"
            autoComplete="off"
            spellCheck={false}
            placeholder="12*7790895000997"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => void leer(e)}
            aria-describedby="escanear-mercaderia-ayuda"
          />
          <span id="escanear-mercaderia-ayuda" className="campo__ayuda">
            Cada escaneo suma una unidad; 12*código suma doce.
          </span>
        </div>
      </div>

      {opciones ? (
        <ul className="stock__opciones-de-busqueda" aria-label="Elegí el producto">
          {opciones.productos.map((p) => (
            <li key={p.id}>
              <button type="button" className="boton boton--texto" onClick={() => agregar(p, opciones.cantidad)}>
                {p.nombre}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {aviso ? (
        <p className={`aviso aviso--${aviso.tipo}`} role={aviso.tipo === 'error' ? 'alert' : 'status'}>
          {aviso.texto}
        </p>
      ) : null}

      {renglones.length === 0 ? (
        <p className="vacio">
          {tipo === 'ingreso'
            ? 'Escaneá lo que llegó. Antes de guardar podés corregir las cantidades.'
            : 'Escaneá cada unidad que contás, o escribí cuántas hay al lado de cada producto.'}
        </p>
      ) : (
        <>
          <table className="tabla" aria-label={tipo === 'ingreso' ? 'Mercadería que llegó' : 'Conteo'}>
            <thead>
              <tr>
                <th scope="col">Producto</th>
                <th scope="col" className="num">
                  Hay ahora
                </th>
                <th scope="col" className="num">
                  {tipo === 'ingreso' ? 'Llegaron' : 'Contaste'}
                </th>
                {conCosto ? (
                  <th scope="col" className="num">
                    Costo nuevo
                  </th>
                ) : null}
                <th scope="col">
                  <span className="visualmente-oculto">Quitar</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {renglones.map((r) => (
                <tr key={r.id}>
                  <td>{r.nombre}</td>
                  <td className="num">{r.stockActual === null ? '—' : r.stockActual.toLocaleString('es-AR')}</td>
                  <td className="num">
                    <input
                      className="entrada entrada--monto entrada--corta"
                      inputMode="numeric"
                      autoComplete="off"
                      aria-label={`Unidades de ${r.nombre}`}
                      value={r.cantidad}
                      readOnly={guardando}
                      onChange={(e) => cambiar(r.id, { cantidad: e.target.value })}
                    />
                  </td>
                  {conCosto ? (
                    <td className="num">
                      <input
                        className="entrada entrada--monto entrada--corta"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="igual"
                        aria-label={`Costo nuevo de ${r.nombre}`}
                        value={r.costo}
                        readOnly={guardando}
                        onChange={(e) => cambiar(r.id, { costo: e.target.value })}
                      />
                    </td>
                  ) : null}
                  <td>
                    <button
                      type="button"
                      className="boton boton--texto"
                      aria-label={`Quitar ${r.nombre}`}
                      onClick={() => setRenglones((actuales) => actuales.filter((x) => x.id !== r.id))}
                    >
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="stock__pie">
            <span>
              <strong>{renglones.length.toLocaleString('es-AR')}</strong> {renglones.length === 1 ? 'producto' : 'productos'},{' '}
              <strong>{unidades.toLocaleString('es-AR')}</strong> {unidades === 1 ? 'unidad' : 'unidades'}
            </span>
            <button type="button" className="boton boton--texto" disabled={guardando} onClick={() => setRenglones([])}>
              Empezar de nuevo
            </button>
            <button type="button" className="boton boton--primario" disabled={guardando} onClick={() => void guardar()}>
              {guardando ? 'Guardando…' : tipo === 'ingreso' ? 'Guardar ingreso' : 'Guardar conteo'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
