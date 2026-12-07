import { puede, type Permiso, type Rol } from '@kiosco/core'
import { create } from 'zustand'

/**
 * Las pantallas de la caja y la tecla de función que lleva a cada una. Se navega solo con teclado:
 * quien atiende tiene una mano en el lector y la otra en el teclado.
 */
export const PANTALLAS = [
  { id: 'venta', tecla: 'F1', titulo: 'Venta', encabezado: 'Nueva venta', bajada: 'Escaneá un producto o escribí su nombre' },
  { id: 'productos', tecla: 'F2', titulo: 'Productos', encabezado: 'Productos', bajada: 'Cargá, buscá y editá el catálogo' },
  { id: 'caja', tecla: 'F3', titulo: 'Caja', encabezado: 'Caja', bajada: 'Apertura, retiros, ingresos y cierre del turno' },
  {
    id: 'usuarios',
    tecla: 'F4',
    titulo: 'Usuarios',
    encabezado: 'Usuarios',
    bajada: 'Quién puede entrar en la caja',
    permiso: 'administrarUsuarios'
  },
  {
    id: 'precios',
    tecla: 'F5',
    titulo: 'Precios',
    encabezado: 'Actualizar precios',
    bajada: 'Aumentos por porcentaje y listas de proveedores',
    permiso: 'actualizarPrecios'
  },
  {
    id: 'mercaderia',
    tecla: 'F6',
    titulo: 'Mercadería',
    encabezado: 'Mercadería',
    bajada: 'Faltantes, ingresos y conteo de stock'
  },
  {
    id: 'clientes',
    tecla: 'F7',
    titulo: 'Clientes',
    encabezado: 'Clientes',
    bajada: 'Cuenta corriente: quién debe, cuánto y desde cuándo'
  }
] as const satisfies readonly { id: string; tecla: string; titulo: string; encabezado: string; bajada: string; permiso?: Permiso }[]

export type Pantalla = (typeof PANTALLAS)[number]['id']

/** Las pantallas que ve un rol: las que no piden permiso y las que el rol tiene. */
export function pantallasDe(rol: Rol | null | undefined) {
  return PANTALLAS.filter((p) => !('permiso' in p) || puede(rol, p.permiso))
}

export const usePantalla = create<{ pantalla: Pantalla }>(() => ({ pantalla: 'venta' }))

export function irA(pantalla: Pantalla) {
  usePantalla.setState({ pantalla })
}

/** La pantalla a la que lleva una tecla (`KeyboardEvent.key`) para ese rol, o null si la tecla no lleva a ninguna. */
export function pantallaDeTecla(tecla: string, rol: Rol | null | undefined): Pantalla | null {
  return pantallasDe(rol).find((p) => p.tecla === tecla)?.id ?? null
}
