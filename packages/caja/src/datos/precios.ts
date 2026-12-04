import type { ActualizacionDePrecios, ProductoAActualizar } from '@kiosco/core'
import { api, pedir } from '../api'
import { actualizarCatalogo } from '../estado/catalogo'
import type { BaseLocal } from './db'

/*
 * La actualización masiva de precios. La vista previa se arma con el catálogo de la base local (el dueño lo tiene
 * con costos); aplicarla y ver el historial pasan por la API, así que necesitan conexión. No es el camino de cobro.
 */

/** Los productos de la base local, para calcular la vista previa. */
export async function productosParaActualizar(db: BaseLocal): Promise<ProductoAActualizar[]> {
  return db.productos.orderBy('nombre').toArray()
}

/** Aplica la actualización en la API y baja enseguida los precios nuevos a la caja. */
export async function aplicarActualizacion(actualizacion: ActualizacionDePrecios) {
  const resultado = await pedir<{ id: string; actualizados: number; creados: number }>(() =>
    api.api.precios.actualizaciones.$post({ json: actualizacion })
  )
  await actualizarCatalogo()
  return resultado
}

export interface ResumenDeActualizacion {
  id: string
  descripcion: string
  fecha: string
  usuario: string
  productos: number
}

export interface CambioDelHistorial {
  productoId: string
  nombre: string
  nuevo: boolean
  costoAntesCentavos: number | null
  precioAntesCentavos: number | null
  costoDespuesCentavos: number | null
  precioDespuesCentavos: number
}

export async function listarActualizaciones(): Promise<ResumenDeActualizacion[]> {
  const { actualizaciones } = await pedir<{ actualizaciones: ResumenDeActualizacion[] }>(() =>
    api.api.precios.actualizaciones.$get()
  )
  return actualizaciones
}

export function verActualizacion(id: string) {
  return pedir<ResumenDeActualizacion & { cambios: CambioDelHistorial[] }>(() =>
    api.api.precios.actualizaciones[':id'].$get({ param: { id } })
  )
}
