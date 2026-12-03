import { formatearPesos, type Centavos } from './centavos'

/** Con qué se paga. `cuenta_corriente` es fiado: lo anota el comercio y se cobra después. */
export type MedioDePago = 'efectivo' | 'debito' | 'credito' | 'qr' | 'transferencia' | 'cuenta_corriente'

export interface Pago {
  readonly medio: MedioDePago
  readonly montoCentavos: Centavos
}

/** Lo que se va pagando de un total. Nunca se modifica: cada pago devuelve un cobro nuevo. */
export interface Cobro {
  readonly totalCentavos: Centavos
  /** Uno por medio, en el orden en que se usaron. El de efectivo es lo que se recibió, vuelto incluido. */
  readonly pagos: readonly Pago[]
}

export interface EstadoDelCobro {
  totalCentavos: Centavos
  pagadoCentavos: Centavos
  /** Lo que todavía falta pagar. */
  faltaCentavos: Centavos
  /** Lo que se devuelve. Solo sale del efectivo. */
  vueltoCentavos: Centavos
  completo: boolean
}

export type ResultadoDelPago = { ok: true; cobro: Cobro } | { ok: false; error: string }

export const NOMBRE_DEL_MEDIO: Record<MedioDePago, string> = {
  efectivo: 'efectivo',
  debito: 'débito',
  credito: 'crédito',
  qr: 'QR',
  transferencia: 'transferencia',
  cuenta_corriente: 'cuenta corriente'
}

export function iniciarCobro(totalCentavos: Centavos): Cobro {
  return { totalCentavos, pagos: [] }
}

/**
 * Registra un pago. Sin monto, paga justo lo que falta. Con efectivo se puede dar de más (sale vuelto); con
 * cualquier otro medio no, porque el vuelto solo sale del efectivo. Dos pagos con el mismo medio se juntan.
 * Si el pago no se puede registrar, devuelve el error para mostrarle a quien cobra.
 */
export function registrarPago(cobro: Cobro, medio: MedioDePago, montoCentavos?: Centavos): ResultadoDelPago {
  const { faltaCentavos, completo } = estadoDelCobro(cobro)
  if (completo) return { ok: false, error: 'La venta ya está paga.' }
  const monto = montoCentavos ?? faltaCentavos
  if (!Number.isInteger(monto) || monto <= 0) return { ok: false, error: 'El monto tiene que ser mayor a cero.' }
  if (medio !== 'efectivo' && monto > faltaCentavos) {
    const falta = formatearPesos(faltaCentavos)
    return {
      ok: false,
      error: `Con ${NOMBRE_DEL_MEDIO[medio]} se cobra como mucho lo que falta, ${falta}. El vuelto solo sale del efectivo.`
    }
  }
  const existente = cobro.pagos.findIndex((p) => p.medio === medio)
  const pagos =
    existente === -1
      ? [...cobro.pagos, { medio, montoCentavos: monto }]
      : cobro.pagos.map((p, i) => (i === existente ? { medio, montoCentavos: p.montoCentavos + monto } : p))
  return { ok: true, cobro: { ...cobro, pagos } }
}

/** Saca el último medio de pago registrado (por ejemplo, si la tarjeta fue rechazada). */
export function quitarUltimoPago(cobro: Cobro): Cobro {
  return { ...cobro, pagos: cobro.pagos.slice(0, -1) }
}

export function estadoDelCobro(cobro: Cobro): EstadoDelCobro {
  const pagado = cobro.pagos.reduce((suma, p) => suma + p.montoCentavos, 0)
  return {
    totalCentavos: cobro.totalCentavos,
    pagadoCentavos: pagado,
    faltaCentavos: Math.max(0, cobro.totalCentavos - pagado),
    vueltoCentavos: Math.max(0, pagado - cobro.totalCentavos),
    completo: pagado >= cobro.totalCentavos
  }
}
