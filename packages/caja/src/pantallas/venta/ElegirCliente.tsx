import { formatearPesos, normalizarTexto } from '@kiosco/core'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { buscarClientes, crearCliente, saldoDe } from '../../datos/cuentas'
import { db } from '../../datos/db'
import { avisar, dejarDeElegirCliente, elegirCliente, useVenta } from '../../estado/venta'

/** Cuántos clientes se muestran: más no se leen de un vistazo. */
const RESULTADOS = 6

type Opcion = { tipo: 'cliente'; id: string; nombre: string; saldoCentavos: number } | { tipo: 'nuevo'; nombre: string }

/**
 * A quién se le fía, dentro del cobro: se tipea el nombre, flechas y Enter eligen. Si nadie se llama así, la
 * última opción da de alta al cliente con lo tipeado (el teléfono se carga después en Clientes, F7). Anda sin red.
 */
export function ElegirCliente() {
  const [texto, setTexto] = useState('')
  const [opciones, setOpciones] = useState<Opcion[]>([])
  const [elegida, setElegida] = useState(0)
  const busqueda = useRef(0)
  const campo = useRef<HTMLInputElement>(null)
  const aviso = useVenta((s) => s.aviso)

  useEffect(() => {
    campo.current?.focus()
  }, [])

  useEffect(() => {
    const n = ++busqueda.current
    void (async () => {
      const encontrados = await buscarClientes(db, texto, RESULTADOS)
      const conSaldo = await Promise.all(
        encontrados.map(async (c) => ({ tipo: 'cliente' as const, id: c.id, nombre: c.nombre, saldoCentavos: await saldoDe(db, c.id) }))
      )
      if (n !== busqueda.current) return
      const nombre = texto.trim().replace(/\s+/g, ' ')
      const existe = conSaldo.some((c) => normalizarTexto(c.nombre) === normalizarTexto(nombre))
      setOpciones(nombre && !existe ? [...conSaldo, { tipo: 'nuevo', nombre }] : conSaldo)
      setElegida(0)
    })()
  }, [texto])

  const usar = async (opcion: Opcion | undefined) => {
    if (!opcion) return
    if (opcion.tipo === 'cliente') {
      elegirCliente({ id: opcion.id, nombre: opcion.nombre })
      return
    }
    const r = await crearCliente(db, { nombre: opcion.nombre })
    if (r.ok) elegirCliente({ id: r.cliente.id, nombre: r.cliente.nombre })
    else avisar({ tipo: 'error', texto: r.error })
  }

  const alApretar = (e: KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case 'Enter':
        e.preventDefault()
        void usar(opciones[elegida])
        return
      case 'ArrowDown':
      case 'ArrowUp':
        e.preventDefault()
        setElegida((i) => Math.max(0, Math.min(opciones.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))))
        return
      case 'Escape':
        e.preventDefault()
        dejarDeElegirCliente()
        return
    }
  }

  const idOpcion = (o: Opcion) => (o.tipo === 'cliente' ? `cliente-${o.id}` : 'cliente-nuevo')

  return (
    <div className="campo elegir-cliente">
      <label className="campo__etiqueta" htmlFor="buscar-cliente">
        ¿A quién se le fía?
      </label>
      <input
        ref={campo}
        id="buscar-cliente"
        className="entrada entrada--grande"
        type="text"
        autoComplete="off"
        spellCheck={false}
        placeholder="Nombre del cliente…"
        role="combobox"
        aria-expanded={opciones.length > 0}
        aria-controls="clientes-encontrados"
        aria-activedescendant={opciones[elegida] ? idOpcion(opciones[elegida]) : undefined}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={alApretar}
      />
      <ul className="resultados resultados--en-linea" id="clientes-encontrados" role="listbox" aria-label="Clientes" hidden={opciones.length === 0}>
        {opciones.map((o, i) => (
          <li
            key={idOpcion(o)}
            id={idOpcion(o)}
            role="option"
            aria-selected={i === elegida}
            className="resultados__opcion"
            onMouseDown={(e) => {
              e.preventDefault()
              void usar(o)
            }}
          >
            {o.tipo === 'cliente' ? (
              <>
                <span>{o.nombre}</span>
                <span className="monto">{o.saldoCentavos > 0 ? `debe ${formatearPesos(o.saldoCentavos)}` : 'al día'}</span>
              </>
            ) : (
              <span>
                Nuevo cliente: <strong>{o.nombre}</strong>
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className={`campo__ayuda${aviso?.tipo === 'error' ? ' campo__ayuda--error' : ''}`} role="status">
        {aviso?.tipo === 'error'
          ? aviso.texto
          : opciones.length === 0 && texto.trim() === ''
            ? 'Todavía no hay clientes: escribí el nombre para darlo de alta.'
            : 'Enter elige · Esc vuelve al cobro'}
      </p>
    </div>
  )
}
