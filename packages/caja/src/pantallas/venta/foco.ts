import { useVenta } from '../../estado/venta'

/**
 * Los dos campos donde puede estar el foco en la venta: el de escanear y, durante el cobro, el del monto.
 * Después de cada acción (un clic en un acceso directo, cerrar un panel) el foco vuelve al que corresponde,
 * así lo próximo que mande el lector cae siempre en su lugar.
 */
export const campos: { escaneo: HTMLInputElement | null; monto: HTMLInputElement | null } = {
  escaneo: null,
  monto: null
}

export function enfocarCampoDeVenta() {
  const campo = useVenta.getState().cobro ? campos.monto : campos.escaneo
  campo?.focus()
}
