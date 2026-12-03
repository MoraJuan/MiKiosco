import type { CambiosDeProveedor, CambiosDeRubro, ProductoNuevo, ProveedorNuevo, RubroNuevo } from '@kiosco/core'
import { api, pedir } from '../api'
import { guardarEnCatalogoLocal, type Producto, type Proveedor, type Rubro } from './catalogo'
import { db } from './db'

/*
 * Cargar y editar el catálogo pasa por la API (no es el camino de cobro: puede pedir red).
 * Lo que la API devuelve se guarda enseguida en la base local, así la venta lo ve sin esperar a sincronizar.
 * Si no hay conexión lanza `ErrorDeApi` y no toca nada.
 */

export async function guardarProducto(id: string | null, datos: ProductoNuevo): Promise<Producto> {
  const producto = await pedir<Producto>(() =>
    id ? api.api.productos[':id'].$patch({ param: { id }, json: datos }) : api.api.productos.$post({ json: datos })
  )
  await guardarEnCatalogoLocal(db, { productos: [producto] })
  return producto
}

export async function cambiarActivoDeProducto(id: string, activo: boolean): Promise<Producto> {
  const producto = await pedir<Producto>(() => api.api.productos[':id'].$patch({ param: { id }, json: { activo } }))
  await guardarEnCatalogoLocal(db, { productos: [producto] })
  return producto
}

export async function crearRubro(datos: RubroNuevo): Promise<Rubro> {
  const rubro = await pedir<Rubro>(() => api.api.rubros.$post({ json: datos }))
  await guardarEnCatalogoLocal(db, { rubros: [rubro] })
  return rubro
}

export async function editarRubro(id: string, cambios: CambiosDeRubro): Promise<Rubro> {
  const rubro = await pedir<Rubro>(() => api.api.rubros[':id'].$patch({ param: { id }, json: cambios }))
  await guardarEnCatalogoLocal(db, { rubros: [rubro] })
  return rubro
}

export async function crearProveedor(datos: ProveedorNuevo): Promise<Proveedor> {
  const proveedor = await pedir<Proveedor>(() => api.api.proveedores.$post({ json: datos }))
  await guardarEnCatalogoLocal(db, { proveedores: [proveedor] })
  return proveedor
}

export async function editarProveedor(id: string, cambios: CambiosDeProveedor): Promise<Proveedor> {
  const proveedor = await pedir<Proveedor>(() => api.api.proveedores[':id'].$patch({ param: { id }, json: cambios }))
  await guardarEnCatalogoLocal(db, { proveedores: [proveedor] })
  return proveedor
}
