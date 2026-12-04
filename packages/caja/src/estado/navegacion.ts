import { create } from 'zustand'

/**
 * Las pantallas de la caja y la tecla de función que lleva a cada una. Se navega solo con teclado:
 * quien atiende tiene una mano en el lector y la otra en el teclado.
 */
export const PANTALLAS = [
  { id: 'venta', tecla: 'F1', titulo: 'Venta', encabezado: 'Nueva venta', bajada: 'Escaneá un producto o escribí su nombre' },
  { id: 'productos', tecla: 'F2', titulo: 'Productos', encabezado: 'Productos', bajada: 'Cargá, buscá y editá el catálogo' },
  { id: 'caja', tecla: 'F3', titulo: 'Caja', encabezado: 'Caja', bajada: 'Apertura, retiros, ingresos y cierre del turno' }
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
