import { descontarVentasSinSubir, type CargaDeMercaderia } from '@kiosco/core'
import { api, pedir } from '../api'
import { actualizarCatalogo } from '../estado/catalogo'
import type { Producto } from './catalogo'
import type { BaseLocal } from './db'

/*
 * El stock en la caja. El de cada producto baja con el catálogo (lo calcula la nube); a eso se le resta lo que
 * esta caja vendió y todavía no subió, así los faltantes se ven bien aunque no haya red. Cargar mercadería pasa
 * por la API: necesita conexión, pero no está en el camino de cobro.
 */

/** Los productos de la base local con el stock que hay ahora según esta caja. */
export async function productosConStock(db: BaseLocal): Promise<Producto[]> {
  const [productos, sinSubir] = await Promise.all([
    db.productos.orderBy('nombre').toArray(),
    db.ventas.where('subida').equals('pendiente').toArray()
  ])
  // Un producto guardado antes de que el catálogo trajera el stock no tiene esos campos hasta que se baja de nuevo.
  const conCampos = productos.map((p) => ({ ...p, stock: p.stock ?? null, stockMinimo: p.stockMinimo ?? null }))
  return descontarVentasSinSubir(
    conCampos,
    sinSubir.flatMap((v) => v.items)
  )
}

/** Manda una carga de mercadería y baja enseguida el stock nuevo. Devuelve el stock de cada producto cargado. */
export async function guardarCarga(carga: CargaDeMercaderia) {
  const resultado = await pedir<{ productos: { id: string; stock: number | null }[] }>(() =>
    api.api.stock.cargas.$post({ json: carga })
  )
  await actualizarCatalogo()
  return resultado
}
