import { faltantes } from '@kiosco/core'
import { useMemo, useState } from 'react'
import type { Producto, Proveedor } from '../../datos/catalogo'

/** Lo que hay que reponer: los productos con el stock en el mínimo o menos. Se arma con la base local: anda sin red. */
export function Faltantes({ productos, proveedores }: { productos: Producto[]; proveedores: Proveedor[] }) {
  const [proveedorId, setProveedorId] = useState('')
  const nombreDeProveedor = useMemo(() => new Map(proveedores.map((p) => [p.id, p.nombre])), [proveedores])
  const todos = useMemo(() => faltantes(productos), [productos])
  const lista = proveedorId ? todos.filter((p) => p.proveedorId === proveedorId) : todos
  const llevanStock = productos.some((p) => p.stock !== null)

  if (!llevanStock) {
    return (
      <div className="vacio">
        <strong>Todavía ningún producto lleva stock.</strong>
        <p>Cargá un ingreso o un conteo en «Cargar mercadería» y desde ahí cada venta lo descuenta.</p>
      </div>
    )
  }

  return (
    <div className="stock">
      <div className="stock__opciones">
        <label className="campo">
          <span className="campo__etiqueta">Proveedor</span>
          <select className="entrada" value={proveedorId} onChange={(e) => setProveedorId(e.target.value)}>
            <option value="">Todos</option>
            {proveedores
              .filter((p) => p.activo)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
          </select>
        </label>
        <p className="stock__resumen" role="status">
          {lista.length === 0
            ? 'No falta nada.'
            : `${lista.length.toLocaleString('es-AR')} ${lista.length === 1 ? 'producto para reponer' : 'productos para reponer'}`}
        </p>
      </div>

      {lista.length > 0 ? (
        <table className="tabla" aria-label="Faltantes">
          <thead>
            <tr>
              <th scope="col">Producto</th>
              <th scope="col">Proveedor</th>
              <th scope="col" className="num">
                Hay
              </th>
              <th scope="col" className="num">
                Mínimo
              </th>
            </tr>
          </thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id}>
                <td>{p.nombre}</td>
                <td>{p.proveedorId ? (nombreDeProveedor.get(p.proveedorId) ?? '') : ''}</td>
                <td className={`num${p.stock! <= 0 ? ' stock__agotado' : ''}`}>{p.stock!.toLocaleString('es-AR')}</td>
                <td className="num">{p.stockMinimo === null ? '—' : p.stockMinimo.toLocaleString('es-AR')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  )
}
