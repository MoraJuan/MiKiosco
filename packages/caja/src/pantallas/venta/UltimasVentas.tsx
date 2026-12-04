import { formatearPesos, NOMBRE_DEL_MEDIO } from '@kiosco/core'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { db } from '../../datos/db'
import { anularVentaGuardada, ultimasVentas, type VentaReciente } from '../../datos/ventas'
import { usePuede } from '../../estado/sesion'
import { sincronizarYa } from '../../estado/sincronizacion'

const CANTIDAD = 15
const hora = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/**
 * Las últimas ventas de esta caja, para anular una. Flechas para elegir, Enter para pedir la anulación y
 * Enter otra vez para confirmarla; Esc vuelve. Anular registra la misma venta en negativo, nunca borra.
 * Solo anula quien tiene permiso (el dueño); el empleado ve la lista, sin la opción de anular.
 */
export function UltimasVentas({ alCerrar }: { alCerrar: () => void }) {
  const [ventas, setVentas] = useState<VentaReciente[] | null>(null)
  const [elegida, setElegida] = useState(0)
  const [confirmando, setConfirmando] = useState(false)
  const [mensaje, setMensaje] = useState<{ tipo: 'error' | 'hecho'; texto: string } | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const puedeAnular = usePuede('anularVentas')

  const leer = () => ultimasVentas(db, CANTIDAD).then(setVentas)

  useEffect(() => {
    void leer()
    panel.current?.focus()
  }, [])

  useEffect(() => {
    document.getElementById(`venta-${elegida}`)?.scrollIntoView({ block: 'nearest' })
  }, [elegida])

  const venta = ventas?.[elegida]
  const anulable = puedeAnular && venta !== undefined && venta.anulaVentaId === null && !venta.anulada

  const anular = async () => {
    if (!venta || !puedeAnular) return
    const r = await anularVentaGuardada(db, venta.id)
    if (r.ok) sincronizarYa()
    setConfirmando(false)
    setMensaje(
      r.ok
        ? { tipo: 'hecho', texto: `Venta de las ${hora.format(new Date(venta.fecha))} anulada: se registró en negativo.` }
        : { tipo: 'error', texto: r.error }
    )
    await leer()
    setElegida(0)
    panel.current?.focus()
  }

  const alApretar = (e: KeyboardEvent<HTMLDivElement>) => {
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        e.preventDefault()
        if (confirmando || !ventas) return
        setMensaje(null)
        setElegida((i) => Math.max(0, Math.min(ventas.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))))
        return
      case 'Enter':
        e.preventDefault()
        if (confirmando) void anular()
        else if (anulable) {
          setMensaje(null)
          setConfirmando(true)
        }
        return
      case 'Escape':
        e.preventDefault()
        if (confirmando) setConfirmando(false)
        else alCerrar()
        return
    }
  }

  return (
    <section className="tarjeta ultimas" aria-labelledby="titulo-ultimas">
      <div className="ultimas__cabecera">
        <h2 id="titulo-ultimas" className="ultimas__titulo">
          Últimas ventas
        </h2>
        <button type="button" className="boton boton--texto" onClick={alCerrar}>
          <span className="tecla">Esc</span> Volver a la venta
        </button>
      </div>

      <div
        ref={panel}
        className="ultimas__lista"
        tabIndex={0}
        role="listbox"
        aria-label="Ventas de esta caja"
        aria-activedescendant={venta ? `venta-${elegida}` : undefined}
        onKeyDown={alApretar}
      >
        {ventas === null ? (
          <div className="esqueleto" aria-label="Cargando las ventas" />
        ) : ventas.length === 0 ? (
          <div className="vacio">
            <strong>Todavía no hay ventas en esta caja.</strong>
            <p>Las ventas que se cobran aparecen acá, la última primero.</p>
          </div>
        ) : (
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Hora</th>
                <th scope="col">Productos</th>
                <th scope="col">Pago</th>
                <th scope="col" className="num">
                  Total
                </th>
                <th scope="col">Estado</th>
              </tr>
            </thead>
            <tbody>
              {ventas.map((v, i) => (
                <tr
                  key={v.id}
                  id={`venta-${i}`}
                  role="option"
                  aria-selected={i === elegida}
                  className={v.anulada || v.anulaVentaId ? 'tabla__inactivo' : undefined}
                  onClick={() => {
                    setElegida(i)
                    setConfirmando(false)
                    panel.current?.focus()
                  }}
                >
                  <td className="num">{hora.format(new Date(v.fecha))}</td>
                  <td>{resumenDeItems(v)}</td>
                  <td>{v.pagos.map((p) => NOMBRE_DEL_MEDIO[p.medio]).join(', ')}</td>
                  <td className="num">{formatearPesos(v.totalCentavos)}</td>
                  <td>{v.anulaVentaId ? 'Anulación' : v.anulada ? 'Anulada' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {confirmando && venta ? (
        <div className="aviso aviso--sin-conexion fila-aviso" role="alert">
          <span>
            ¿Anular la venta de las {hora.format(new Date(venta.fecha))} por {formatearPesos(venta.totalCentavos)}? Se registra
            la misma venta en negativo y no se puede deshacer.
          </span>
          <span className="acciones">
            <button type="button" className="boton boton--primario" onClick={() => void anular()}>
              <span className="tecla">Enter</span> Anular
            </button>
            <button
              type="button"
              className="boton"
              onClick={() => {
                setConfirmando(false)
                panel.current?.focus()
              }}
            >
              <span className="tecla">Esc</span> No
            </button>
          </span>
        </div>
      ) : mensaje ? (
        <p className={`aviso ${mensaje.tipo === 'error' ? 'aviso--error' : 'aviso--hecho'}`} role="status">
          {mensaje.texto}
        </p>
      ) : (
        <p className="lista__pie">
          {!puedeAnular
            ? 'Flechas para recorrer las ventas. Las anula el dueño.'
            : venta && !anulable
              ? venta.anulaVentaId
                ? 'Esta es una anulación: no se puede anular.'
                : 'Esta venta ya está anulada.'
              : 'Flechas para elegir una venta, Enter para anularla.'}
        </p>
      )}
    </section>
  )
}

function resumenDeItems(venta: VentaReciente): string {
  const unidades = venta.items.reduce((n, i) => n + Math.abs(i.cantidad), 0)
  const primero = venta.items[0]?.descripcion ?? ''
  return venta.items.length > 1 ? `${primero} y ${venta.items.length - 1} más (${unidades} u.)` : `${primero} (${unidades} u.)`
}
