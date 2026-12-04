import { create } from 'zustand'
import { ErrorDeApi, pedirCatalogo } from '../api'
import { olvidarSincronizacionDelCatalogo, sincronizarCatalogo } from '../datos/catalogo'
import { db } from '../datos/db'

/** Cómo salió la última vez que la caja bajó el catálogo. La venta no lo espera: lee lo que ya hay en la base local. */
export type EstadoDelCatalogo =
  | { estado: 'sin sincronizar' }
  | { estado: 'sincronizando' }
  | { estado: 'al dia'; cuando: Date }
  | { estado: 'error'; mensaje: string }

export const useCatalogo = create<EstadoDelCatalogo>(() => ({ estado: 'sin sincronizar' }))

let enCurso: Promise<void> | null = null

/** Baja del servidor lo que cambió en el catálogo. Si ya hay una sincronización en curso, espera esa. */
export function actualizarCatalogo(): Promise<void> {
  enCurso ??= (async () => {
    useCatalogo.setState({ estado: 'sincronizando' }, true)
    try {
      await sincronizarCatalogo(db, pedirCatalogo)
      useCatalogo.setState({ estado: 'al dia', cuando: new Date() }, true)
    } catch (error) {
      const mensaje = error instanceof ErrorDeApi ? error.message : 'No se pudo guardar el catálogo en esta caja.'
      useCatalogo.setState({ estado: 'error', mensaje }, true)
    } finally {
      enCurso = null
    }
  })()
  return enCurso
}

/**
 * Baja el catálogo entero de nuevo. Para cuando cambia quién atiende: la API manda los costos solo al dueño,
 * así que lo guardado con otro rol se pisa. Si había una sincronización en curso (con el rol anterior), espera
 * que termine para no quedarse con su resultado.
 */
export async function reiniciarCatalogo(): Promise<void> {
  await enCurso
  await olvidarSincronizacionDelCatalogo(db)
  await actualizarCatalogo()
}
