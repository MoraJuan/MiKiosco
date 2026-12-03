import { MAXIMO_DE_VENTAS_POR_LOTE, type Venta } from '@kiosco/core'
import type { BaseLocal } from './db'

/*
 * La cola de salida de la caja: las ventas `pendiente` en la base local. Se suben por lotes, en orden de
 * fecha (así una anulación llega después de su original), y se marcan como `subida` solo las que la API
 * confirmó. Si un pedido falla en el medio, lo que no se confirmó queda pendiente y se vuelve a mandar:
 * la API reconoce las ventas por su id, así que mandar dos veces la misma no la duplica.
 */

/** Lo que responde `POST /api/ventas`. */
export interface RespuestaDeSubida {
  guardadas: string[]
  rechazadas: { id: string; motivo: string }[]
}

/** Manda un lote a la nube. Lanza si no hubo respuesta (sin red, servidor caído). */
export type SubirVentas = (ventas: Venta[]) => Promise<RespuestaDeSubida>

export interface ResultadoDeSincronizacion {
  /** Cuántas ventas quedaron marcadas como subidas en esta pasada. */
  subidas: number
  /** Las que la API no aceptó todavía: siguen pendientes y se reintentan en la próxima pasada. */
  rechazadas: { id: string; motivo: string }[]
}

/** Cuántas ventas de esta caja faltan subir. */
export function contarPendientes(db: BaseLocal): Promise<number> {
  return db.ventas.where('subida').equals('pendiente').count()
}

/**
 * Sube todas las ventas pendientes. Lanza el error del primer pedido que no tuvo respuesta, después de
 * marcar lo que ya se había confirmado. Cada venta se manda a lo sumo una vez por pasada.
 */
export async function subirPendientes(
  db: BaseLocal,
  subir: SubirVentas,
  { tamanoDeLote = MAXIMO_DE_VENTAS_POR_LOTE }: { tamanoDeLote?: number } = {}
): Promise<ResultadoDeSincronizacion> {
  const pendientes = await db.ventas.where('subida').equals('pendiente').sortBy('fecha')
  let subidas = 0
  const rechazadas: ResultadoDeSincronizacion['rechazadas'] = []

  for (let i = 0; i < pendientes.length; i += tamanoDeLote) {
    const lote: Venta[] = pendientes.slice(i, i + tamanoDeLote).map(({ subida: _, ...venta }) => venta)
    const respuesta = await subir(lote)
    const confirmadas = new Set(respuesta.guardadas)
    const marcar = lote.filter((v) => confirmadas.has(v.id)).map((v) => v.id)
    if (marcar.length > 0) {
      await db.ventas.bulkUpdate(marcar.map((id) => ({ key: id, changes: { subida: 'subida' as const } })))
    }
    subidas += marcar.length
    rechazadas.push(...respuesta.rechazadas)
  }
  return { subidas, rechazadas }
}
