import type { CambiosDeUsuario, Rol } from '@kiosco/core'
import { api, pedir } from '../api'

/*
 * La lista de usuarios del comercio, para el dueño. No se guarda en la caja: se lee y se cambia en la API,
 * así que necesita conexión (no es el camino de cobro).
 */

export interface UsuarioDelComercio {
  id: string
  nombre: string
  usuario: string
  rol: Rol
  activo: boolean
}

export async function listarUsuarios(): Promise<UsuarioDelComercio[]> {
  const { usuarios } = await pedir<{ usuarios: UsuarioDelComercio[] }>(() => api.api.usuarios.$get())
  return usuarios
}

export function crearUsuario(datos: { nombre: string; usuario: string; contrasena: string; rol: Rol }): Promise<UsuarioDelComercio> {
  return pedir<UsuarioDelComercio>(() => api.api.usuarios.$post({ json: datos }))
}

export function editarUsuario(id: string, cambios: CambiosDeUsuario): Promise<UsuarioDelComercio> {
  return pedir<UsuarioDelComercio>(() => api.api.usuarios[':id'].$patch({ param: { id }, json: cambios }))
}
