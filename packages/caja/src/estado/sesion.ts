import { puede, type Credenciales, type Permiso, type UsuarioDeSesion } from '@kiosco/core'
import { create } from 'zustand'
import { api, cuandoSeCierreLaSesion, pedir, usarTokenDeSesion } from '../api'
import { reiniciarCatalogo } from './catalogo'
import { irA } from './navegacion'

/*
 * Quién está atendiendo. Entrar necesita red (la API verifica la contraseña); después la sesión queda guardada en
 * la caja y sobrevive a cortes de internet y a recargar la página: quien ya entró sigue vendiendo sin red.
 * Se sale con el botón Salir, o sola cuando la API avisa que la sesión se cerró (por ejemplo, el dueño dio de baja
 * al empleado). Lo que el rol no puede hacer, la caja no lo muestra (`usePuede`); la API igual lo rechaza.
 */

export interface Sesion {
  token: string
  usuario: UsuarioDeSesion
}

/** Donde se guarda la sesión. En el navegador es `localStorage`; los tests pasan otro. */
export type Almacen = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const CLAVE = 'kiosco.sesion'

/** La sesión guardada, o null si no hay o lo guardado no tiene la forma esperada. */
export function leerSesion(almacen: Almacen | null): Sesion | null {
  try {
    const guardada = JSON.parse(almacen?.getItem(CLAVE) ?? 'null') as Partial<Sesion> | null
    const u = guardada?.usuario
    if (typeof guardada?.token !== 'string' || !u || typeof u.id !== 'string' || typeof u.nombre !== 'string') return null
    if (u.rol !== 'dueno' && u.rol !== 'empleado') return null
    return { token: guardada.token, usuario: { id: u.id, nombre: u.nombre, usuario: String(u.usuario ?? ''), rol: u.rol } }
  } catch {
    return null
  }
}

export function guardarSesion(almacen: Almacen | null, sesion: Sesion | null) {
  try {
    if (sesion) almacen?.setItem(CLAVE, JSON.stringify(sesion))
    else almacen?.removeItem(CLAVE)
  } catch {
    // Sin almacenamiento (modo privado lleno): la sesión dura hasta recargar.
  }
}

function almacenDelNavegador(): Almacen | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

const almacen = almacenDelNavegador()
const inicial = leerSesion(almacen)
usarTokenDeSesion(inicial?.token ?? null)

export const useSesion = create<{ sesion: Sesion | null }>(() => ({ sesion: inicial }))

function cambiarSesion(sesion: Sesion | null) {
  const antes = useSesion.getState().sesion
  usarTokenDeSesion(sesion?.token ?? null)
  guardarSesion(almacen, sesion)
  useSesion.setState({ sesion })
  irA('venta')
  // Cambió quién atiende: el catálogo se vuelve a bajar entero, con los costos si el nuevo rol los puede ver
  // y sin ellos si no. Así la base local nunca tiene lo que el rol de turno no debe ver.
  if (antes?.usuario.rol !== sesion?.usuario.rol) void reiniciarCatalogo()
}

cuandoSeCierreLaSesion(() => {
  if (useSesion.getState().sesion) cambiarSesion(null)
})

/** Entra con usuario y contraseña. Lanza `ErrorDeApi` con el mensaje para mostrar si no se pudo. */
export async function entrar(credenciales: Credenciales): Promise<void> {
  const sesion = await pedir<Sesion>(() => api.api.sesion.$post({ json: credenciales }))
  cambiarSesion(sesion)
}

/** Sale de la caja. No espera a la API: sin red, la sesión se olvida igual en la caja. */
export function salir() {
  const sesion = useSesion.getState().sesion
  if (!sesion) return
  cambiarSesion(null)
  void api.api.sesion.$delete(undefined, { headers: { 'X-Sesion': sesion.token } }).catch(() => {})
}

/** Si quien atiende tiene el permiso. Para ocultar lo que no puede hacer. */
export function usePuede(permiso: Permiso): boolean {
  return useSesion((s) => puede(s.sesion?.usuario.rol, permiso))
}

export function puedeAhora(permiso: Permiso): boolean {
  return puede(useSesion.getState().sesion?.usuario.rol, permiso)
}
