import { create } from 'zustand'

/**
 * Las pantallas de la caja y la tecla de función que lleva a cada una. Se navega solo con teclado:
 * quien atiende tiene una mano en el lector y la otra en el teclado.
 */
export const PANTALLAS = [
  { id: 'venta', tecla: 'F1', titulo: 'Venta' },
  { id: 'productos', tecla: 'F2', titulo: 'Productos' },
  { id: 'caja', tecla: 'F3', titulo: 'Caja' }
] as const

export type Pantalla = (typeof PANTALLAS)[number]['id']

export const usePantalla = create<{ pantalla: Pantalla }>(() => ({ pantalla: 'venta' }))

export function irA(pantalla: Pantalla) {
  usePantalla.setState({ pantalla })
}

/** La pantalla a la que lleva una tecla (`KeyboardEvent.key`), o null si la tecla no es de navegación. */
export function pantallaDeTecla(tecla: string): Pantalla | null {
  return PANTALLAS.find((p) => p.tecla === tecla)?.id ?? null
}
