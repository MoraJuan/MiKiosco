import { estadoDelCobro, formatearPesos, NOMBRE_DEL_MEDIO, textoACentavos, type MedioDePago } from '@kiosco/core'
import { useEffect, useState, type KeyboardEvent } from 'react'
import { avisar, cambiarCliente, cancelarCobro, elegirMedio, pagar, sacarUltimoPago, useVenta } from '../../estado/venta'
import { IconoTarjeta } from '../../Iconos'
import { ElegirCliente } from './ElegirCliente'
import { campos } from './foco'

/** Los medios que se cobran desde la caja, con su tecla. Fiado anota la deuda en la cuenta del cliente. */
export const MEDIOS: { medio: MedioDePago; tecla: string; titulo: string }[] = [
  { medio: 'efectivo', tecla: 'E', titulo: 'Efectivo' },
  { medio: 'debito', tecla: 'D', titulo: 'Débito' },
  { medio: 'credito', tecla: 'C', titulo: 'Crédito' },
  { medio: 'qr', tecla: 'Q', titulo: 'QR' },
  { medio: 'transferencia', tecla: 'T', titulo: 'Transferencia' },
  { medio: 'cuenta_corriente', tecla: 'F', titulo: 'Fiado' }
]

/**
 * El cobro: el medio se elige con su letra, el monto se tipea y Enter lo registra (sin monto, paga justo lo
 * que falta). Cuando lo pagado cubre el total, la venta se guarda sola y queda el vuelto a la vista.
 * Para pagar con dos medios: monto con uno, Enter, y Enter de nuevo con el otro para el resto.
 */
export function PanelDeCobro() {
  const cobro = useVenta((s) => s.cobro)
  const medio = useVenta((s) => s.medio)
  const guardando = useVenta((s) => s.guardando)
  const aviso = useVenta((s) => s.aviso)
  const cliente = useVenta((s) => s.cliente)
  const eligiendoCliente = useVenta((s) => s.eligiendoCliente)
  const [monto, setMonto] = useState('')

  // Al abrir el cobro y al volver de elegir el cliente, el foco va al monto.
  useEffect(() => {
    if (!eligiendoCliente) campos.monto?.focus()
  }, [eligiendoCliente])

  if (!cobro) return null
  const estado = estadoDelCobro(cobro)
  const titulo = MEDIOS.find((m) => m.medio === medio)?.titulo ?? ''

  const alApretar = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return
    const porLetra = MEDIOS.find((m) => m.tecla === e.key.toUpperCase())
    if (porLetra) {
      e.preventDefault()
      elegirMedio(porLetra.medio)
      return
    }
    switch (e.key) {
      case 'Enter': {
        e.preventDefault()
        if (monto.trim() === '') {
          void pagar()
        } else {
          const centavos = textoACentavos(monto)
          if (centavos === null) {
            avisar({ tipo: 'error', texto: `«${monto}» no es un monto. Escribilo como 1500 o 1500,50.` })
            return
          }
          void pagar(centavos)
        }
        setMonto('')
        return
      }
      case 'Escape':
        e.preventDefault()
        cancelarCobro()
        return
      case 'Delete':
        if (monto === '') {
          e.preventDefault()
          sacarUltimoPago()
        }
        return
    }
  }

  return (
    <section className="tarjeta cobro" aria-labelledby="titulo-cobro">
      <header className="tarjeta__cabecera-oscura">
        <h2 id="titulo-cobro" className="tarjeta__titulo">
          <IconoTarjeta tamano={24} />
          Cobrar
        </h2>
      </header>
      <div className="cobro__cuerpo">
        <dl className="cobro__cifras">
          <div>
            <dt>Total</dt>
            <dd className="monto">{formatearPesos(estado.totalCentavos)}</dd>
          </div>
          {cobro.pagos.map((p) => (
            <div key={p.medio}>
              <dt>{NOMBRE_DEL_MEDIO[p.medio].replace(/^./, (l) => l.toUpperCase())}</dt>
              <dd className="monto">{formatearPesos(p.montoCentavos)}</dd>
            </div>
          ))}
          {cliente && (
            <div className="cobro__cliente">
              <dt>Fiado a</dt>
              <dd>
                <button type="button" className="boton boton--texto" tabIndex={-1} title="Cambiar el cliente" onClick={() => cambiarCliente()}>
                  {cliente.nombre}
                </button>
              </dd>
            </div>
          )}
          <div className="cobro__falta">
            <dt>Falta</dt>
            <dd className="monto">{formatearPesos(estado.faltaCentavos)}</dd>
          </div>
        </dl>

        <div className="medios" role="radiogroup" aria-label="Medio de pago">
          {MEDIOS.map((m) => (
            <button
              key={m.medio}
              type="button"
              role="radio"
              aria-checked={medio === m.medio}
              aria-keyshortcuts={m.tecla}
              className="medio"
              tabIndex={-1}
              onClick={() => {
                elegirMedio(m.medio)
                campos.monto?.focus()
              }}
            >
              <span className="tecla">{m.tecla}</span>
              {m.titulo}
            </button>
          ))}
        </div>

        {eligiendoCliente ? (
          <ElegirCliente />
        ) : (
          <div className="campo">
            <label className="campo__etiqueta" htmlFor="monto-cobro">
              {medio === 'efectivo' ? 'Recibido en efectivo' : medio === 'cuenta_corriente' ? `Monto fiado a ${cliente?.nombre ?? ''}` : `Monto con ${titulo.toLowerCase()}`}
            </label>
            <input
              ref={(el) => {
                campos.monto = el
              }}
              id="monto-cobro"
              className="entrada entrada--grande entrada--monto"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder={formatearPesos(estado.faltaCentavos)}
              aria-describedby="ayuda-cobro"
              aria-invalid={aviso?.tipo === 'error' ? true : undefined}
              disabled={guardando}
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              onKeyDown={alApretar}
            />
            <p
              id="ayuda-cobro"
              className={`campo__ayuda${aviso?.tipo === 'error' ? ' campo__ayuda--error' : ''}`}
              role="status"
            >
              {aviso?.tipo === 'error'
                ? aviso.texto
                : guardando
                  ? 'Guardando la venta…'
                  : 'Enter sin monto: paga justo lo que falta.'}
            </p>
          </div>
        )}

        <dl className="atajos atajos--columna" aria-label="Teclas del cobro">
          <div>
            <dt className="tecla">E D C Q T F</dt>
            <dd>medio de pago (F: fiado)</dd>
          </div>
          <div>
            <dt className="tecla">Enter</dt>
            <dd>registrar el pago; si cubre el total, guarda la venta</dd>
          </div>
          <div>
            <dt className="tecla">Supr</dt>
            <dd>sacar el último pago</dd>
          </div>
          <div>
            <dt className="tecla">Esc</dt>
            <dd>volver a la venta</dd>
          </div>
        </dl>
      </div>
    </section>
  )
}
