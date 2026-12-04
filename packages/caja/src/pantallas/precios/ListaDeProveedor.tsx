import {
  armarActualizacion,
  compararLista,
  formatearPesos,
  leerLista,
  type Celda,
  type ProductoAActualizar
} from '@kiosco/core'
import { useMemo, useRef, useState } from 'react'
import type { Proveedor } from '../../datos/catalogo'
import { adivinarColumnas, ErrorDePlanilla, leerPlanilla, letraDeColumna } from '../../datos/planilla'
import { aplicarActualizacion } from '../../datos/precios'
import { BotonAplicar, leerPorcentaje, mensajeDe, SelectorDeRedondeo, type Aviso } from './comun'
import { RENGLONES_A_LA_VISTA, TablaDeCambios } from './TablaDeCambios'

interface Planilla {
  nombre: string
  filas: Celda[][]
}

const textoDeCelda = (celda: Celda | undefined) =>
  celda === null || celda === undefined ? '' : celda instanceof Date ? celda.toLocaleDateString('es-AR') : String(celda)

/**
 * La lista de precios de un proveedor, en Excel o CSV: se elige qué columna es el código, el nombre y el costo, y
 * se ve qué cambia antes de aplicar. Lo que no está en el catálogo se puede dar de alta.
 */
export function ListaDeProveedor({ productos, proveedores }: { productos: ProductoAActualizar[]; proveedores: Proveedor[] }) {
  const [planilla, setPlanilla] = useState<Planilla | null>(null)
  const [leyendo, setLeyendo] = useState(false)
  const [columnas, setColumnas] = useState<{ codigo: number | null; nombre: number | null; costo: number | null }>({
    codigo: null,
    nombre: null,
    costo: null
  })
  const [proveedorId, setProveedorId] = useState('')
  const [textoMargen, setTextoMargen] = useState('')
  const [darDeAlta, setDarDeAlta] = useState(false)
  const [redondeo, setRedondeo] = useState(1000)
  const [aviso, setAviso] = useState<Aviso>(null)
  const archivo = useRef<HTMLInputElement>(null)

  const elegirArchivo = async (elegido: File | undefined) => {
    if (!elegido) return
    setAviso(null)
    setLeyendo(true)
    try {
      const filas = await leerPlanilla(elegido)
      setPlanilla({ nombre: elegido.name, filas })
      setColumnas(adivinarColumnas(filas))
    } catch (error) {
      setPlanilla(null)
      setAviso({ tipo: 'error', texto: error instanceof ErrorDePlanilla ? error.message : 'No se pudo leer el archivo.' })
    } finally {
      setLeyendo(false)
    }
  }

  const margenPorDefecto = textoMargen.trim() === '' ? null : leerPorcentaje(textoMargen)
  const margenInvalido = textoMargen.trim() !== '' && (margenPorDefecto === null || margenPorDefecto < 0 || margenPorDefecto > 10000)

  const comparacion = useMemo(() => {
    if (!planilla || columnas.codigo === null || columnas.costo === null || margenInvalido) return null
    const { renglones, problemas } = leerLista(planilla.filas, { codigo: columnas.codigo, costo: columnas.costo, nombre: columnas.nombre })
    const resultado = compararLista(renglones, productos, { redondeo, margenPorDefecto, proveedorId: proveedorId || null })
    return { ...resultado, problemas: [...problemas, ...resultado.problemas].sort((a, b) => a.fila - b.fila) }
  }, [planilla, columnas, productos, redondeo, margenPorDefecto, margenInvalido, proveedorId])

  const nuevosQueSePuedenDarDeAlta = comparacion?.nuevos.filter((n) => n.nombre !== '' && n.precioCentavos !== null) ?? []
  const altas = darDeAlta ? nuevosQueSePuedenDarDeAlta : []
  const proveedor = proveedores.find((p) => p.id === proveedorId)

  const aplicar = async () => {
    if (!comparacion || !planilla) return
    setAviso(null)
    try {
      const descripcion = `Lista ${proveedor ? `de ${proveedor.nombre}` : planilla.nombre}`
      const { actualizados, creados } = await aplicarActualizacion(
        armarActualizacion(descripcion, comparacion.cambios, altas, proveedorId || null)
      )
      setAviso({
        tipo: 'hecho',
        texto: `Listo: ${actualizados.toLocaleString('es-AR')} precios actualizados${creados > 0 ? ` y ${creados.toLocaleString('es-AR')} productos nuevos` : ''}.`
      })
      setPlanilla(null)
      if (archivo.current) archivo.current.value = ''
    } catch (error) {
      setAviso({ tipo: 'error', texto: mensajeDe(error) })
    }
  }

  const cantidadDeColumnas = planilla ? Math.max(0, ...planilla.filas.slice(0, 50).map((f) => f.length)) : 0
  const opcionesDeColumna = Array.from({ length: cantidadDeColumnas }, (_, i) => {
    const titulo = planilla?.filas.slice(0, 5).map((f) => f[i]).find((c) => typeof c === 'string' && c.trim() !== '')
    return { valor: i, texto: `${letraDeColumna(i)}${typeof titulo === 'string' ? ` · ${titulo.slice(0, 30)}` : ''}` }
  })
  // Una función y no un componente: definido acá adentro, React lo volvería a montar en cada cambio y el select perdería el foco.
  const selectorDeColumna = (clave: keyof typeof columnas, etiqueta: string, opcional = false) => (
    <label className="campo">
      <span className="campo__etiqueta">{etiqueta}</span>
      <select
        className="entrada"
        value={columnas[clave] ?? ''}
        onChange={(e) => setColumnas({ ...columnas, [clave]: e.target.value === '' ? null : Number(e.target.value) })}
      >
        <option value="">{opcional ? 'No tiene' : 'Elegí la columna'}</option>
        {opcionesDeColumna.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.texto}
          </option>
        ))}
      </select>
    </label>
  )

  return (
    <div className="precios">
      <div className="precios__opciones">
        <label className="campo">
          <span className="campo__etiqueta">Lista del proveedor</span>
          <input
            ref={archivo}
            className="entrada"
            type="file"
            accept=".xlsx,.csv,.txt"
            onChange={(e) => void elegirArchivo(e.target.files?.[0])}
            aria-describedby="lista-ayuda"
          />
          <span id="lista-ayuda" className="campo__ayuda">
            Excel (.xlsx) o CSV
          </span>
        </label>
        <label className="campo">
          <span className="campo__etiqueta">Proveedor</span>
          <select className="entrada" value={proveedorId} onChange={(e) => setProveedorId(e.target.value)}>
            <option value="">Sin elegir</option>
            {proveedores
              .filter((p) => p.activo)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
          </select>
        </label>
        <SelectorDeRedondeo valor={redondeo} cambiar={setRedondeo} />
      </div>

      {aviso ? (
        <p className={`aviso aviso--${aviso.tipo}`} role={aviso.tipo === 'error' ? 'alert' : 'status'}>
          {aviso.texto}
        </p>
      ) : null}

      {leyendo ? <p className="vacio">Leyendo la planilla…</p> : null}

      {!planilla ? (
        leyendo ? null : (
          <p className="vacio">
            Elegí el Excel o CSV que te mandó el proveedor. Se buscan los productos por código de barras y se muestra qué
            precios cambian antes de aplicar.
          </p>
        )
      ) : (
        <>
          <section className="precios__bloque" aria-labelledby="titulo-columnas">
            <h2 id="titulo-columnas" className="tarjeta__titulo tarjeta__titulo--chico">
              {planilla.nombre}: ¿qué hay en cada columna?
            </h2>
            <div className="precios__opciones">
              {selectorDeColumna('codigo', 'Código de barras')}
              {selectorDeColumna('costo', 'Costo')}
              {selectorDeColumna('nombre', 'Nombre', true)}
            </div>
            <div className="precios__muestra">
              <table className="tabla">
                <caption className="visualmente-oculto">Primeras filas de la planilla</caption>
                <thead>
                  <tr>
                    <th scope="col">Fila</th>
                    {opcionesDeColumna.map((o) => (
                      <th key={o.valor} scope="col">
                        {letraDeColumna(o.valor)}
                        {columnas.codigo === o.valor ? ' · código' : columnas.costo === o.valor ? ' · costo' : columnas.nombre === o.valor ? ' · nombre' : ''}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {planilla.filas.slice(0, 5).map((fila, i) => (
                    <tr key={i}>
                      <td className="num">{i + 1}</td>
                      {opcionesDeColumna.map((o) => (
                        <td key={o.valor}>{textoDeCelda(fila[o.valor])}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {comparacion === null ? (
            margenInvalido ? null : <p className="vacio">Elegí la columna del código y la del costo.</p>
          ) : (
            <>
              <div className="precios__resumen" role="status">
                <span>
                  <strong>{comparacion.cambios.length.toLocaleString('es-AR')}</strong> cambian
                </span>
                <span>
                  <strong>{comparacion.sinCambios.toLocaleString('es-AR')}</strong> quedan igual
                </span>
                <span>
                  <strong>{comparacion.nuevos.length.toLocaleString('es-AR')}</strong> no están en el catálogo
                </span>
                {comparacion.problemas.length > 0 ? (
                  <span className="etiqueta-suave">{comparacion.problemas.length.toLocaleString('es-AR')} filas con problemas</span>
                ) : null}
                <BotonAplicar cantidad={comparacion.cambios.length + altas.length} aplicar={aplicar} />
              </div>

              {comparacion.cambios.length > 0 ? (
                <TablaDeCambios cambios={comparacion.cambios} titulo="Precios que cambian con la lista" />
              ) : null}

              {comparacion.nuevos.length > 0 ? (
                <section className="precios__bloque" aria-labelledby="titulo-nuevos">
                  <h2 id="titulo-nuevos" className="tarjeta__titulo tarjeta__titulo--chico">
                    No están en el catálogo
                  </h2>
                  <div className="precios__opciones">
                    <label className="campo">
                      <span className="campo__etiqueta">Margen para los nuevos</span>
                      <input
                        className="entrada entrada--monto"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="35"
                        value={textoMargen}
                        onChange={(e) => setTextoMargen(e.target.value)}
                        aria-invalid={margenInvalido}
                        aria-describedby="margen-ayuda"
                      />
                      <span id="margen-ayuda" className={`campo__ayuda${margenInvalido ? ' campo__ayuda--error' : ''}`}>
                        {margenInvalido ? 'Escribí el margen con números, por ejemplo 35.' : '% sobre el costo'}
                      </span>
                    </label>
                    <label className="casilla">
                      <input
                        type="checkbox"
                        checked={darDeAlta}
                        disabled={nuevosQueSePuedenDarDeAlta.length === 0}
                        onChange={(e) => setDarDeAlta(e.target.checked)}
                      />
                      <span>
                        Darlos de alta
                        <span className="campo__ayuda casilla__ayuda">
                          {columnas.nombre === null
                            ? 'Elegí la columna del nombre para poder darlos de alta.'
                            : margenPorDefecto === null
                              ? 'Escribí el margen para calcular su precio.'
                              : `Se cargan ${nuevosQueSePuedenDarDeAlta.length.toLocaleString('es-AR')} con su código, nombre, costo y precio.`}
                        </span>
                      </span>
                    </label>
                  </div>
                  <table className="tabla">
                    <caption className="visualmente-oculto">Productos de la lista que no están en el catálogo</caption>
                    <thead>
                      <tr>
                        <th scope="col">Fila</th>
                        <th scope="col">Código</th>
                        <th scope="col">Nombre</th>
                        <th scope="col" className="tabla__numero">
                          Costo
                        </th>
                        <th scope="col" className="tabla__numero">
                          Precio
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {comparacion.nuevos.slice(0, RENGLONES_A_LA_VISTA).map((n) => (
                        <tr key={n.fila}>
                          <td className="num">{n.fila}</td>
                          <td className="codigo">{n.codigo}</td>
                          <td>{n.nombre || '—'}</td>
                          <td className="num">{formatearPesos(n.costoCentavos)}</td>
                          <td className="num">{n.precioCentavos === null ? '—' : formatearPesos(n.precioCentavos)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              ) : null}

              {comparacion.problemas.length > 0 ? (
                <details className="precios__bloque">
                  <summary>Filas que no se usan ({comparacion.problemas.length.toLocaleString('es-AR')})</summary>
                  <ul className="precios__problemas">
                    {comparacion.problemas.slice(0, RENGLONES_A_LA_VISTA).map((p, i) => (
                      <li key={i}>
                        Fila {p.fila}: {p.motivo}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </>
          )}
        </>
      )}
    </div>
  )
}
