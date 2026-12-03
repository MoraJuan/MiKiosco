import { create } from 'zustand'
import { api } from '../api'

/**
 * Si la caja llega a la API. `sin red` es que el navegador no tiene conexión;
 * `sin api` es que hay red pero la API no responde. En ningún caso se deja de vender.
 */
export type Conexion = 'conectada' | 'sin red' | 'sin api' | 'verificando'

export const useConexion = create<{ conexion: Conexion }>(() => ({ conexion: 'verificando' }))

export function textoConexion(conexion: Conexion): string {
  switch (conexion) {
    case 'conectada':
      return 'Conectada'
    case 'sin red':
      return 'Sin internet: se sigue vendiendo'
    case 'sin api':
      return 'Sin servidor: se sigue vendiendo'
    case 'verificando':
      return 'Verificando conexión…'
  }
}

async function verificar() {
  if (!navigator.onLine) {
    useConexion.setState({ conexion: 'sin red' })
    return
  }
  try {
    const res = await api.api.salud.$get()
    useConexion.setState({ conexion: res.ok ? 'conectada' : 'sin api' })
  } catch {
    useConexion.setState({ conexion: 'sin api' })
  }
}

/** Verifica la conexión al arrancar, cada 30 segundos y cuando el navegador avisa que cambió la red. */
export function vigilarConexion() {
  void verificar()
  window.addEventListener('online', () => void verificar())
  window.addEventListener('offline', () => void verificar())
  setInterval(() => void verificar(), 30_000)
}
