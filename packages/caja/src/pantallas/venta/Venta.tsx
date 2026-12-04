import { formatearPesos, totalDelCarrito } from '@kiosco/core'
import { useEffect, useState } from 'react'
import { usePuede } from '../../estado/sesion'
import { empezarCobro, useVenta } from '../../estado/venta'
import { AccesosDirectos } from './AccesosDirectos'
import { CampoDeEscaneo } from './CampoDeEscaneo'
import { enfocarCampoDeVenta } from './foco'
import { ListaDeItems } from './ListaDeItems'
import { PanelDeCobro } from './PanelDeCobro'
import { UltimasVentas } from './UltimasVentas'
import { IconoCheck, IconoFlecha, IconoRayo, IconoRecibo, IconoTarjeta } from '../../Iconos'

/**
 * La pantalla principal de la caja. Se usa sin mouse: el lector escanea en el campo, que siempre tiene el foco,
 * y las teclas hacen el resto. La venta se guarda en la base local; nunca espera a la red.
 */
export function Venta({ activa }: { activa: boolean }) {
  const cobrando = useVenta((s) => s.cobro !== null)
  const hayItems = useVenta((s) => s.carrito.items.length > 0)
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
            <Atajos resumidos={hayItems} />
            <ListaDeItems />
          </>
        )}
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
    <section className="tarjeta venta-actual" aria-labelledby="titulo-venta-actual">
      <header className="tarjeta__cabecera-oscura">
        <h2 id="titulo-venta-actual" className="tarjeta__titulo">
          <IconoRecibo tamano={24} />
          Venta actual
        </h2>
        {ultima ? (
          <p className="venta-actual__guardada" role="status">
            Venta guardada: <span className="monto">{formatearPesos(ultima.totalCentavos)}</span>
            {ultima.vueltoCentavos > 0 ? '' : ', sin vuelto'}
          </p>
        ) : null}
      </header>
      <div className="venta-actual__cuerpo">
        {ultima && ultima.vueltoCentavos > 0 ? (
          <p className="vuelto">
            <span className="vuelto__marca">
              <IconoCheck tamano={22} />
            </span>
            <span className="vuelto__etiqueta">Vuelto</span>
            <span className="vuelto__monto monto">{formatearPesos(ultima.vueltoCentavos)}</span>
          </p>
        ) : null}
        <div className="total-fila">
          <p className="total-etiqueta">
            Total
            {unidades > 0 ? (
              <span className="etiqueta-suave">{unidades === 1 ? '1 unidad' : `${unidades} unidades`}</span>
            ) : null}
          </p>
          <p className="total monto">{formatearPesos(total)}</p>
        </div>
        <button
          type="button"
          className="boton boton--primario boton--cobrar"
          aria-keyshortcuts="F12"
          disabled={unidades === 0}
          onClick={() => void empezarCobro()}
        >
          <IconoTarjeta tamano={30} />
          Cobrar <span className="tecla tecla--suave">F12</span>
        </button>
      </div>
    </section>
  )
}

const ATAJOS: { tecla: string; texto: string }[] = [
  { tecla: 'Enter', texto: 'Agregar; con el campo vacío, cobrar' },
  { tecla: '3 *', texto: 'Antes del código: 3 unidades' },
  { tecla: '↑ ↓', texto: 'Elegir renglón' },
  { tecla: '+ −', texto: 'Una unidad más o menos' },
  { tecla: 'Supr', texto: 'Quitar el renglón' },
  { tecla: 'F12', texto: 'Cobrar' },
  { tecla: 'F9', texto: 'Últimas ventas y anular' },
  { tecla: 'Alt 1…9', texto: 'Acceso directo' },
  { tecla: 'Esc', texto: 'Borrar lo tipeado' }
]

/** Con la venta vacía se ven todas; con renglones, una sola fila para dejarles lugar (se abren con «Ver todos»). */
const ATAJOS_RESUMIDOS = 3

function Atajos({ resumidos }: { resumidos: boolean }) {
  const [abiertos, setAbiertos] = useState(false)
  const todos = !resumidos || abiertos
  const puedeAnular = usePuede('anularVentas')
  const atajos = ATAJOS.map((a) => (a.tecla === 'F9' && !puedeAnular ? { ...a, texto: 'Últimas ventas' } : a))
  const visibles = todos ? atajos : atajos.slice(0, ATAJOS_RESUMIDOS)

  return (
    <section className="tarjeta tarjeta--suave atajos-tarjeta" aria-labelledby="titulo-atajos">
      <header className="atajos-tarjeta__cabecera">
        <h2 id="titulo-atajos" className="tarjeta__titulo tarjeta__titulo--chico">
          <IconoRayo tamano={20} className="icono-acento" />
          Atajos de teclado
        </h2>
        {resumidos ? (
          <button
            type="button"
            className="chip-boton"
            tabIndex={-1}
            aria-expanded={abiertos}
            onClick={() => setAbiertos((a) => !a)}
          >
            {abiertos ? 'Ver menos' : 'Ver todos'}
            <IconoFlecha tamano={16} className={abiertos ? 'girado' : undefined} />
          </button>
        ) : null}
      </header>
      <dl className="atajos-grilla" aria-label="Teclas de la venta">
        {visibles.map((a) => (
          <div key={a.tecla} className="atajo">
            <dt className="tecla">{a.tecla}</dt>
            <dd>{a.texto}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
