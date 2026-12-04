import { create } from 'zustand'

/**
 * El tema de la pantalla: claro u oscuro. Se guarda en la caja (localStorage) y se aplica como
 * `data-tema` en `<html>`; los colores salen de los tokens de `estilos.css`.
 */
export type Tema = 'claro' | 'oscuro'

const CLAVE = 'kiosco.tema'

function temaGuardado(): Tema {
  try {
    const guardado = localStorage.getItem(CLAVE)
    if (guardado === 'claro' || guardado === 'oscuro') return guardado
  } catch {
    // Sin localStorage (modo privado): se sigue con el del sistema.
  }
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro'
}

export const useTema = create<{ tema: Tema }>(() => ({ tema: 'claro' }))

function aplicar(tema: Tema) {
  document.documentElement.dataset.tema = tema
}

/** Lee el tema guardado y lo aplica. Se llama una vez al arrancar, antes del primer dibujo. */
export function iniciarTema() {
  const tema = temaGuardado()
  useTema.setState({ tema })
  aplicar(tema)
}

export function alternarTema() {
  const tema: Tema = useTema.getState().tema === 'claro' ? 'oscuro' : 'claro'
  useTema.setState({ tema })
  aplicar(tema)
  try {
    localStorage.setItem(CLAVE, tema)
  } catch {
    // Si no se puede guardar, el cambio dura hasta recargar.
  }
}
