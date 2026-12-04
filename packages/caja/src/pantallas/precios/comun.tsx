import { REDONDEOS } from '@kiosco/core'
import { useState } from 'react'
import { ErrorDeApi } from '../../api'

export type Aviso = { tipo: 'error' | 'hecho'; texto: string } | null

export const mensajeDe = (error: unknown, otro = 'No se pudo aplicar.') => (error instanceof ErrorDeApi ? error.message : otro)

/**
 * Lee un porcentaje como lo tipea alguien: `8`, `8,5`, `-5` o `+12.5`. null si no es un número.
 * El signo % al final se ignora.
 */
export function leerPorcentaje(texto: string): number | null {
  const limpio = texto.trim().replace(/%$/, '').trim().replace(',', '.')
  if (!/^[+-]?\d+(\.\d+)?$/.test(limpio)) return null
  return Number(limpio)
}

export function SelectorDeRedondeo({ valor, cambiar }: { valor: number; cambiar: (centavos: number) => void }) {
  return (
    <label className="campo">
      <span className="campo__etiqueta">Redondeo del precio</span>
      <select className="entrada" value={valor} onChange={(e) => cambiar(Number(e.target.value))}>
        {REDONDEOS.map((r) => (
          <option key={r.centavos} value={r.centavos}>
            {r.nombre}
          </option>
        ))}
      </select>
    </label>
  )
}

/**
 * El botón de aplicar, con confirmación: el primer clic pregunta, el segundo aplica. Cambiar cientos de precios
 * no se deshace con un clic, así que se pide confirmar.
 */
export function BotonAplicar({
  cantidad,
  deshabilitado,
  aplicar
}: {
  cantidad: number
  deshabilitado?: boolean
  aplicar: () => Promise<void>
}) {
  const [confirmando, setConfirmando] = useState(false)
  const [aplicando, setAplicando] = useState(false)
  const texto = cantidad === 1 ? '1 producto' : `${cantidad.toLocaleString('es-AR')} productos`

  if (!confirmando) {
    return (
      <button
        type="button"
        className="boton boton--primario"
        disabled={deshabilitado || cantidad === 0}
        onClick={() => setConfirmando(true)}
      >
        Aplicar a {texto}
      </button>
    )
  }
  return (
    <div className="acciones" role="group" aria-label="Confirmar actualización">
      <span>¿Cambiar el precio de {texto}?</span>
      <button
        type="button"
        className="boton boton--primario"
        autoFocus
        disabled={aplicando}
        onClick={async () => {
          setAplicando(true)
          try {
            await aplicar()
          } finally {
            setAplicando(false)
            setConfirmando(false)
          }
        }}
      >
        {aplicando ? 'Aplicando…' : 'Sí, aplicar'}
      </button>
      <button type="button" className="boton boton--texto" disabled={aplicando} onClick={() => setConfirmando(false)}>
        Cancelar
      </button>
    </div>
  )
}
