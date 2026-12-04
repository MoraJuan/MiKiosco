import type { CambiosDeProveedor, CambiosDeRubro, ProductoNuevo, ProveedorNuevo, RubroNuevo } from '@kiosco/core'
import { api, pedir } from '../api'
import { puedeAhora } from '../estado/sesion'
import { guardarEnCatalogoLocal, type Producto, type Proveedor, type Rubro } from './catalogo'
import { db } from './db'

/*
 * Cargar y editar el catálogo pasa por la API (no es el camino de cobro: puede pedir red).
 * Lo que la API devuelve se guarda enseguida en la base local, así la venta lo ve sin esperar a sincronizar.
 * Si no hay conexión lanza `ErrorDeApi` y no toca nada.
 */

/**
 * Da de alta o edita un producto. Si quien atiende no puede ver costos, el costo y el margen no viajan: así una
 * edición del empleado no borra los que cargó el dueño.
 */
export async function guardarProducto(id: string | null, datos: ProductoNuevo): Promise<Producto> {
  const { costoCentavos, margenPorcentaje, ...sinCostos } = datos
  const json = puedeAhora('verCostos') ? { ...sinCostos, costoCentavos, margenPorcentaje } : sinCostos
  const producto = await pedir<Producto>(() =>
    id ? api.api.productos[':id'].$patch({ param: { id }, json }) : api.api.productos.$post({ json })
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
