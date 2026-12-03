import { formatearPesos, totalDelCarrito } from '@kiosco/core'
import { useEffect, useState } from 'react'
import { empezarCobro, useVenta } from '../../estado/venta'
import { AccesosDirectos } from './AccesosDirectos'
import { CampoDeEscaneo } from './CampoDeEscaneo'
import { enfocarCampoDeVenta } from './foco'
import { ListaDeItems } from './ListaDeItems'
import { PanelDeCobro } from './PanelDeCobro'
import { UltimasVentas } from './UltimasVentas'

/**
 * La pantalla principal de la caja. Se usa sin mouse: el lector escanea en el campo, que siempre tiene el foco,
 * y las teclas hacen el resto. La venta se guarda en la base local; nunca espera a la red.
 */
export function Venta({ activa }: { activa: boolean }) {
  const cobrando = useVenta((s) => s.cobro !== null)
  const [verUltimas, setVerUltimas] = useState(false)

  // Al volver a la pantalla, o al abrir o cerrar el cobro, el foco va al campo que corresponde.
  useEffect(() => {
    if (activa && !verUltimas) enfocarCampoDeVenta()
  }, [activa, cobrando, verUltimas])

  useEffect(() => {
    if (!activa) return
    const alApretar = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return
      if (e.key === 'F12') {
        e.preventDefault()
        if (verUltimas) setVerUltimas(false)
        void empezarCobro()
        return
      }
      if (e.key === 'F9') {
        e.preventDefault()
        if (!useVenta.getState().cobro) setVerUltimas((v) => !v)
        return
      }
      // Si el foco quedó en otro lado (un clic), lo que se tipea o escanea vuelve al campo.
      const destino = e.target as HTMLElement | null
      const enCampo = destino?.closest('input, textarea, select, [role="listbox"][tabindex]')
      if (!enCampo && !verUltimas && e.key.length === 1) enfocarCampoDeVenta()
    }
    window.addEventListener('keydown', alApretar)
    return () => window.removeEventListener('keydown', alApretar)
  }, [activa, verUltimas])

  return (
    <section className="venta" aria-label="Venta">
      <div className="venta__principal">
        {verUltimas ? (
          <UltimasVentas alCerrar={() => setVerUltimas(false)} />
        ) : (
          <>
            <CampoDeEscaneo />
            <ListaDeItems />
          </>
        )}
        {verUltimas ? null : <Atajos />}
      </div>
      <aside className="venta__lateral" aria-label="Total y cobro">
        {cobrando ? (
          <PanelDeCobro />
        ) : (
          <>
            <Total />
            <AccesosDirectos activa={activa && !verUltimas} />
          </>
        )}
      </aside>
    </section>
  )
}

function Total() {
  const total = useVenta((s) => totalDelCarrito(s.carrito))
  const unidades = useVenta((s) => s.carrito.items.reduce((n, i) => n + i.cantidad, 0))
  const ultima = useVenta((s) => s.ultima)

  return (
    <div className="total-bloque">
      {ultima ? (
        <div className="venta-hecha" role="status">
          <p className="venta-hecha__titulo">
            Venta guardada: {formatearPesos(ultima.totalCentavos)}
            {ultima.vueltoCentavos > 0 ? '' : ', sin vuelto.'}
          </p>
          {ultima.vueltoCentavos > 0 ? (
            <p className="venta-hecha__vuelto">
              <span>Vuelto</span>
              <span className="monto">{formatearPesos(ultima.vueltoCentavos)}</span>
            </p>
          ) : null}
        </div>
      ) : null}
      <p className="total-etiqueta">
        Total
        {unidades > 0 ? <span className="etiqueta-suave">{unidades === 1 ? '1 unidad' : `${unidades} unidades`}</span> : null}
      </p>
      <p className="total monto">{formatearPesos(total)}</p>
      <button
        type="button"
        className="boton boton--primario boton--cobrar"
        aria-keyshortcuts="F12"
        disabled={unidades === 0}
        onClick={() => void empezarCobro()}
      >
        Cobrar <span className="tecla">F12</span>
      </button>
    </div>
  )
}

function Atajos() {
  return (
    <dl className="atajos" aria-label="Teclas de la venta">
      <div>
        <dt className="tecla">Enter</dt>
        <dd>agregar; con el campo vacío, cobrar</dd>
      </div>
      <div>
        <dt className="tecla">3*</dt>
        <dd>antes del código: 3 unidades; solo, cambia la cantidad elegida</dd>
      </div>
      <div>
        <dt className="tecla">↑ ↓</dt>
        <dd>elegir renglón</dd>
      </div>
      <div>
        <dt className="tecla">+ −</dt>
        <dd>una unidad más o menos</dd>
      </div>
      <div>
        <dt className="tecla">Supr</dt>
        <dd>quitar el renglón</dd>
      </div>
      <div>
        <dt className="tecla">F12</dt>
        <dd>cobrar</dd>
      </div>
      <div>
        <dt className="tecla">F9</dt>
        <dd>últimas ventas y anular</dd>
      </div>
    </dl>
  )
}
