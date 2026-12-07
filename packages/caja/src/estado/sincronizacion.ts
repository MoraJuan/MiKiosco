import { create } from 'zustand'
import { ErrorDeApi, pedirCuentas, subirCaja, subirCuentas, subirVentas } from '../api'
import { sincronizarCuentas, subirCuentasPendientes } from '../datos/cuentas'
import { db } from '../datos/db'
import { subirPendientes } from '../datos/sincronizacion'
import { subirCajaPendiente } from '../datos/turno'
import { actualizarCatalogo } from './catalogo'
import { crearCiclo } from './ciclo'
import { useConexion, verificarConexion } from './conexion'

/*
 * La sincronización de fondo de la caja: en cada pasada mira si llega a la API, sube los clientes y pagos de
 * cuenta corriente (antes que las ventas, que pueden fiarle a un cliente nuevo), las ventas pendientes y los turnos
 * y movimientos de caja, y baja lo que cambió en el catálogo y en las cuentas. Nadie la espera: vender solo
 * escribe en la base local y le avisa (`sincronizarYa`).
 */

/** Ventas que la API no aceptó en la última pasada (siguen pendientes). Para mostrarlo si pasa. */
export const useRechazos = create<{ rechazadas: { id: string; motivo: string }[] }>(() => ({ rechazadas: [] }))

async function pasada(): Promise<boolean> {
  if ((await verificarConexion()) !== 'conectada') return false
  try {
    const deCuentas = await subirCuentasPendientes(db, subirCuentas)
    const { rechazadas } = await subirPendientes(db, subirVentas)
    const deCaja = await subirCajaPendiente(db, subirCaja)
    useRechazos.setState({ rechazadas: [...rechazadas, ...deCaja, ...deCuentas] })
  } catch (error) {
    // Se cerró la sesión de quien atendía: la API anda, y lo pendiente sube en la próxima pasada, sin sesión.
    if (error instanceof ErrorDeApi && error.sesionCerrada) return false
    // Se cortó en el medio: lo confirmado ya quedó marcado, el resto sale en la próxima pasada.
    useConexion.setState({ conexion: 'sin api' })
    return false
  }
  await actualizarCatalogo()
  // Si falla, se vuelve a pedir en la próxima pasada; la caja sigue con los saldos que ya tiene.
  await sincronizarCuentas(db, pedirCuentas).catch(() => {})
  return true
}

const ciclo = crearCiclo(pasada, { minimo: 2_000, maximo: 60_000, enOrden: 30_000 })

/** Arranca la sincronización y la dispara de nuevo apenas el navegador avisa que volvió la red. */
export function iniciarSincronizacion() {
  ciclo.iniciar()
  window.addEventListener('online', () => ciclo.ahora())
  window.addEventListener('offline', () => useConexion.setState({ conexion: 'sin red' }))
}

/** Para después de guardar una venta, un movimiento o un cierre: que suba pronto, sin esperar el próximo turno. */
export function sincronizarYa() {
  ciclo.ahora()
}
