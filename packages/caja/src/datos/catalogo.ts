import type { AppType } from '@kiosco/api/app'
import type { hc, InferResponseType } from 'hono/client'
import type { BaseLocal } from './db'

type Cliente = ReturnType<typeof hc<AppType>>

/** Lo que devuelve `GET /api/catalogo`: lo cambiado desde `desde` y la fecha para pedir la próxima vez. */
export type Catalogo = InferResponseType<Cliente['api']['catalogo']['$get'], 200>
export type Producto = Catalogo['productos'][number]
export type Rubro = Catalogo['rubros'][number]
export type Proveedor = Catalogo['proveedores'][number]

/** Pide el catálogo a la API. Recibe el `hasta` de la sincronización anterior, o nada la primera vez. */
export type PedirCatalogo = (desde: string | undefined) => Promise<Catalogo>

const CLAVE_HASTA = 'catalogo.hasta'

/**
 * Baja de la API lo que cambió en el catálogo desde la última vez y lo guarda en la base local, que es de
 * donde lee la venta. Todo o nada: si el pedido falla, la base queda como estaba y la próxima vez se pide
 * desde la misma fecha. Los productos dados de baja también bajan (con `activo: false`).
 */
export async function sincronizarCatalogo(db: BaseLocal, pedir: PedirCatalogo): Promise<void> {
  const anterior = await db.meta.get(CLAVE_HASTA)
  const catalogo = await pedir(typeof anterior?.valor === 'string' ? anterior.valor : undefined)
  await db.transaction('rw', [db.productos, db.rubros, db.proveedores, db.meta], async () => {
    await guardarEnCatalogoLocal(db, catalogo)
    await db.meta.put({ clave: CLAVE_HASTA, valor: catalogo.hasta })
  })
}

/** Hace que la próxima sincronización baje el catálogo entero, no solo lo cambiado. */
export async function olvidarSincronizacionDelCatalogo(db: BaseLocal): Promise<void> {
  await db.meta.delete(CLAVE_HASTA)
}

/** Guarda en la base local lo que devolvió la API (un catálogo o lo que se acaba de cargar), pisando lo que había. */
export async function guardarEnCatalogoLocal(
  db: BaseLocal,
  cambios: { productos?: Producto[]; rubros?: Rubro[]; proveedores?: Proveedor[] }
): Promise<void> {
  await db.transaction('rw', [db.productos, db.rubros, db.proveedores], async () => {
    if (cambios.productos?.length) await db.productos.bulkPut(cambios.productos)
    if (cambios.rubros?.length) await db.rubros.bulkPut(cambios.rubros)
    if (cambios.proveedores?.length) await db.proveedores.bulkPut(cambios.proveedores)
  })
}
