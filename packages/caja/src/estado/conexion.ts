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

/** Pregunta a la API si está, deja el resultado a la vista y lo devuelve. La sincronización lo llama en cada pasada. */
export async function verificarConexion(): Promise<Conexion> {
  let conexion: Conexion
  if (!navigator.onLine) {
    conexion = 'sin red'
  } else {
    try {
      const res = await api.api.salud.$get()
      conexion = res.ok ? 'conectada' : 'sin api'
    } catch {
      conexion = 'sin api'
    }
  }
  useConexion.setState({ conexion })
  return conexion
}
