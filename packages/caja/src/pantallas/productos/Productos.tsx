import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { crearProveedor, crearRubro, editarProveedor, editarRubro } from '../../datos/cargas'
import { db } from '../../datos/db'
import { actualizarCatalogo } from '../../estado/catalogo'
import { useConexion } from '../../estado/conexion'
import { AbmSimple } from './AbmSimple'
import { enfocar } from './estadoFormulario'
import { FormularioProducto } from './FormularioProducto'
import { ListaProductos } from './ListaProductos'

const SECCIONES = [
  { id: 'productos', titulo: 'Productos' },
  { id: 'rubros', titulo: 'Rubros' },
  { id: 'proveedores', titulo: 'Proveedores' }
] as const
type Seccion = (typeof SECCIONES)[number]['id']

/** La pantalla de catálogo: productos (alta rápida, edición, baja), rubros y proveedores. */
export function Productos({ activa }: { activa: boolean }) {
  const [seccion, setSeccion] = useState<Seccion>('productos')
  const conexion = useConexion((s) => s.conexion)
  const pestanas = useRef<(HTMLButtonElement | null)[]>([])

  // Al entrar a la pantalla: trae lo último del catálogo y deja el foco listo para escanear.
  useEffect(() => {
    if (!activa) return
    void actualizarCatalogo()
    if (seccion === 'productos') enfocar('codigo')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activa])

  const moverConFlechas = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    const actual = SECCIONES.findIndex((s) => s.id === seccion)
    const siguiente = (actual + (e.key === 'ArrowRight' ? 1 : SECCIONES.length - 1)) % SECCIONES.length
    setSeccion(SECCIONES[siguiente]!.id)
    pestanas.current[siguiente]?.focus()
  }

  return (
    <section aria-labelledby="titulo-productos">
      <h1 id="titulo-productos" className="visualmente-oculto">
        Productos
      </h1>
      <div className="pestanas" role="tablist" aria-label="Catálogo" onKeyDown={moverConFlechas}>
        {SECCIONES.map((s, i) => (
          <button
            key={s.id}
            ref={(el) => {
              pestanas.current[i] = el
            }}
            type="button"
            role="tab"
            id={`pestana-${s.id}`}
            aria-selected={seccion === s.id}
            aria-controls={`seccion-${s.id}`}
            tabIndex={seccion === s.id ? 0 : -1}
            onClick={() => setSeccion(s.id)}
          >
            {s.titulo}
          </button>
        ))}
      </div>

      {conexion === 'sin red' || conexion === 'sin api' ? (
        <p className="aviso aviso--sin-conexion aviso--separado" role="status">
          Sin conexión con el servidor. Podés buscar en el catálogo guardado en esta caja; para guardar cambios hace falta
          conexión. Lo que escribas queda en el formulario.
        </p>
      ) : null}

      <div role="tabpanel" id="seccion-productos" aria-labelledby="pestana-productos" hidden={seccion !== 'productos'}>
        <div className="productos">
          <FormularioProducto />
          <ListaProductos activa={activa && seccion === 'productos'} />
        </div>
      </div>
      <div role="tabpanel" id="seccion-rubros" aria-labelledby="pestana-rubros" hidden={seccion !== 'rubros'}>
        <AbmSimple
          cosa="rubro"
          cosas="rubros"
          leer={() => db.rubros.orderBy('nombre').toArray()}
          campos={[{ clave: 'nombre', etiqueta: 'Nombre del rubro', ejemplo: 'Bebidas' }]}
          crear={(v) => crearRubro({ nombre: v.nombre ?? '' })}
          editar={(id, cambios) => editarRubro(id, cambios)}
          vacio="Los rubros agrupan productos (bebidas, golosinas, almacén) para buscarlos y ver qué se vende."
        />
      </div>
      <div role="tabpanel" id="seccion-proveedores" aria-labelledby="pestana-proveedores" hidden={seccion !== 'proveedores'}>
        <AbmSimple
          cosa="proveedor"
          cosas="proveedores"
          leer={() => db.proveedores.orderBy('nombre').toArray()}
          campos={[
            { clave: 'nombre', etiqueta: 'Nombre del proveedor', ejemplo: 'Distribuidora Sur' },
            { clave: 'telefono', etiqueta: 'Teléfono', ejemplo: '11 5555-0000', opcional: true },
            { clave: 'notas', etiqueta: 'Notas', ejemplo: 'Pasa los martes', opcional: true }
          ]}
          crear={(v) => crearProveedor({ nombre: v.nombre ?? '', telefono: v.telefono, notas: v.notas })}
          editar={(id, cambios) => editarProveedor(id, cambios)}
          vacio="Anotá a quién le comprás cada producto, con su teléfono, para pedirle cuando falte."
        />
      </div>
    </section>
  )
}
