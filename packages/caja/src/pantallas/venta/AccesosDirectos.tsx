import { formatearPesos } from '@kiosco/core'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import type { Producto } from '../../datos/catalogo'
import { db } from '../../datos/db'
import { agregarProducto } from '../../estado/venta'
import { IconoEstrella } from '../../Iconos'
import { enfocarCampoDeVenta } from './foco'

/** Los primeros nueve tienen tecla (Alt+1 a Alt+9); el resto se elige con Tab o con el mouse. */
const CON_TECLA = 9

/**
 * Los productos marcados como acceso directo (lo que no tiene código: pan, cigarrillos sueltos), como botones.
 * Se leen de la base local y se actualizan solos cuando cambia el catálogo.
 */
export function AccesosDirectos({ activa }: { activa: boolean }) {
  const accesos = useLiveQuery(
    () => db.productos.filter((p) => p.accesoDirecto && p.activo).sortBy('nombre'),
    [],
    [] as Producto[]
  )

  useEffect(() => {
    if (!activa) return
    const alApretar = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return
      // e.code y no e.key: con Alt, algunas distribuciones de teclado cambian el carácter.
      const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1]
      const producto = n ? accesos[Number(n) - 1] : undefined
      if (!producto) return
      e.preventDefault()
      agregar(producto)
    }
    window.addEventListener('keydown', alApretar)
    return () => window.removeEventListener('keydown', alApretar)
  }, [activa, accesos])

  if (accesos.length === 0) return null

  return (
    <section className="tarjeta accesos" aria-labelledby="titulo-accesos">
      <h2 id="titulo-accesos" className="tarjeta__titulo tarjeta__titulo--chico">
        <IconoEstrella tamano={20} className="icono-acento" />
        Accesos directos
      </h2>
      <div className="accesos__lista">
        {accesos.map((p, i) => (
          <button
            key={p.id}
            type="button"
            className="acceso"
            aria-keyshortcuts={i < CON_TECLA ? `Alt+${i + 1}` : undefined}
            onClick={() => agregar(p)}
          >
            <span className="acceso__inicial" aria-hidden="true">
              {p.nombre.trim().charAt(0).toUpperCase()}
            </span>
            <span className="acceso__textos">
              <span className="acceso__nombre">{p.nombre}</span>
              <span className="acceso__precio monto">{formatearPesos(p.precioCentavos)}</span>
            </span>
            {i < CON_TECLA ? <span className="tecla tecla--acento">Alt {i + 1}</span> : null}
          </button>
        ))}
      </div>
    </section>
  )
}

function agregar(producto: Producto) {
  void agregarProducto(producto)
  enfocarCampoDeVenta()
}
