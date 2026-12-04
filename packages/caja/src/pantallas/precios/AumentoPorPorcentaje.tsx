import { armarActualizacion, aumentoSchema, calcularAumento, type ProductoAActualizar, type SobreQue } from '@kiosco/core'
import { useMemo, useState } from 'react'
import type { Proveedor, Rubro } from '../../datos/catalogo'
import { aplicarActualizacion } from '../../datos/precios'
import { BotonAplicar, leerPorcentaje, mensajeDe, SelectorDeRedondeo, type Aviso } from './comun'
import { TablaDeCambios } from './TablaDeCambios'

/** Aumento (o baja) por porcentaje sobre todo el catálogo, un rubro o un proveedor, con vista previa. */
export function AumentoPorPorcentaje({
  productos,
  rubros,
  proveedores
}: {
  productos: ProductoAActualizar[]
  rubros: Rubro[]
  proveedores: Proveedor[]
}) {
  const [texto, setTexto] = useState('')
  const [sobre, setSobre] = useState<SobreQue>('costo')
  const [rubroId, setRubroId] = useState('')
  const [proveedorId, setProveedorId] = useState('')
  const [redondeo, setRedondeo] = useState(1000)
  const [aviso, setAviso] = useState<Aviso>(null)

  const lectura = useMemo(() => {
    if (texto.trim() === '') return null
    const porcentaje = leerPorcentaje(texto)
    if (porcentaje === null) return { error: 'Escribí el porcentaje con números, por ejemplo 8 o 8,5.' }
    const aumento = aumentoSchema.safeParse({ porcentaje, sobre, redondeo, rubroId: rubroId || null, proveedorId: proveedorId || null })
    if (!aumento.success) return { error: aumento.error.issues[0]?.message ?? 'Revisá el porcentaje.' }
    return { aumento: aumento.data, ...calcularAumento(productos, aumento.data) }
  }, [texto, sobre, redondeo, rubroId, proveedorId, productos])

  const descripcion = () => {
    if (!lectura || !('aumento' in lectura)) return ''
    const { porcentaje } = lectura.aumento
    const partes = [
      `${porcentaje > 0 ? 'Aumento' : 'Baja'} ${Math.abs(porcentaje).toLocaleString('es-AR')}% sobre ${sobre}`,
      rubroId ? `rubro ${rubros.find((r) => r.id === rubroId)?.nombre ?? ''}` : null,
      proveedorId ? `proveedor ${proveedores.find((p) => p.id === proveedorId)?.nombre ?? ''}` : null
    ]
    return partes.filter(Boolean).join(', ')
  }

  const aplicar = async () => {
    if (!lectura || !('aumento' in lectura)) return
    setAviso(null)
    try {
      const { actualizados } = await aplicarActualizacion(armarActualizacion(descripcion(), lectura.cambios))
      setAviso({ tipo: 'hecho', texto: `Listo: ${actualizados.toLocaleString('es-AR')} precios actualizados. Ya están en la venta.` })
      setTexto('')
    } catch (error) {
      setAviso({ tipo: 'error', texto: mensajeDe(error) })
    }
  }

  const activos = (lista: { id: string; nombre: string; activo: boolean }[]) => lista.filter((x) => x.activo)

  return (
    <div className="precios">
      <div className="precios__opciones">
        <label className="campo">
          <span className="campo__etiqueta">Porcentaje</span>
          <input
            className="entrada entrada--monto"
            inputMode="decimal"
            autoComplete="off"
            placeholder="8"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            aria-describedby="porcentaje-ayuda"
          />
          <span id="porcentaje-ayuda" className="campo__ayuda">
            Negativo para bajar: −5
          </span>
        </label>
        <label className="campo">
          <span className="campo__etiqueta">Sobre</span>
          <select
            className="entrada"
            value={sobre}
            onChange={(e) => setSobre(e.target.value as SobreQue)}
            aria-describedby="sobre-ayuda"
          >
            <option value="costo">Costo</option>
            <option value="precio">Precio de venta</option>
          </select>
          <span id="sobre-ayuda" className="campo__ayuda">
            {sobre === 'costo' ? 'El precio sale del margen' : 'El costo queda igual'}
          </span>
        </label>
        <label className="campo">
          <span className="campo__etiqueta">Rubro</span>
          <select className="entrada" value={rubroId} onChange={(e) => setRubroId(e.target.value)}>
            <option value="">Todos</option>
            {activos(rubros).map((r) => (
              <option key={r.id} value={r.id}>
                {r.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="campo">
          <span className="campo__etiqueta">Proveedor</span>
          <select className="entrada" value={proveedorId} onChange={(e) => setProveedorId(e.target.value)}>
            <option value="">Todos</option>
            {activos(proveedores).map((p) => (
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

      {lectura === null ? (
        <p className="vacio">Escribí un porcentaje para ver cómo quedan los precios antes de aplicarlos.</p>
      ) : 'error' in lectura ? (
        <p className="aviso aviso--error" role="alert">
          {lectura.error}
        </p>
      ) : (
        <>
          <div className="precios__resumen" role="status">
            <span>
              <strong>{lectura.cambios.length.toLocaleString('es-AR')}</strong>{' '}
              {lectura.cambios.length === 1 ? 'producto cambia' : 'productos cambian'}
            </span>
            {lectura.sinCosto > 0 ? (
              <span className="etiqueta-suave">
                {lectura.sinCosto.toLocaleString('es-AR')} sin costo cargado no cambian: subilos sobre el precio.
              </span>
            ) : null}
            <BotonAplicar cantidad={lectura.cambios.length} aplicar={aplicar} />
          </div>
          {lectura.cambios.length > 0 ? <TablaDeCambios cambios={lectura.cambios} titulo="Vista previa del aumento" /> : null}
        </>
      )}
    </div>
  )
}
