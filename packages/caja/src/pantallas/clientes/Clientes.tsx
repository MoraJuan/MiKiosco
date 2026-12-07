import {
  deudaDesde,
  formatearPesos,
  MEDIOS_DE_ARQUEO,
  NOMBRE_DEL_MEDIO,
  normalizarTexto,
  saldoDeCuenta,
  textoACentavos,
  type MedioDeArqueo,
  type MovimientoDeCuenta,
  type OrdenDeDeudores
} from '@kiosco/core'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { crearCliente, editarClienteGuardado, historialDe, registrarPagoDeCuenta, type ClienteGuardado } from '../../datos/cuentas'
import { db } from '../../datos/db'
import { sincronizarYa } from '../../estado/sincronizacion'

/*
 * Clientes (F7): la cuenta corriente, que reemplaza el cuaderno del fiado. A la derecha, quién debe (por monto o
 * por antigüedad) o todos los clientes; a la izquierda, el alta o el cliente elegido, con su saldo, el pago y el
 * historial. Todo sale de la base local y se guarda ahí: anda sin red, y sube solo.
 */

type Aviso = { tipo: 'error' | 'hecho'; texto: string } | null

const fecha = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'numeric', year: '2-digit' })
const fechaYHora = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** «hace 12 días», para leer de un vistazo cuánto hace que debe. */
function haceCuanto(iso: string, ahora = Date.now()): string {
  const dias = Math.floor((ahora - Date.parse(iso)) / 86_400_000)
  if (dias <= 0) return 'hoy'
  if (dias === 1) return 'ayer'
  return `hace ${dias} días`
}

type Fila = { cliente: ClienteGuardado; saldoCentavos: number; desde: string | null }

const TECLA_DEL_MEDIO: Record<MedioDeArqueo, string> = { efectivo: 'E', debito: 'D', credito: 'C', qr: 'Q', transferencia: 'T' }

export function Clientes({ activa }: { activa: boolean }) {
  const clientes = useLiveQuery(() => db.clientes.toArray(), [])
  const movimientos = useLiveQuery(() => db.cuentas.toArray(), [])
  const [vista, setVista] = useState<'deben' | 'todos'>('deben')
  const [orden, setOrden] = useState<OrdenDeDeudores>('monto')
  const [consulta, setConsulta] = useState('')
  const [elegida, setElegida] = useState(0)
  const [abierto, setAbierto] = useState<string | null>(null)
  // Cada vez que se elige un cliente (aunque ya estuviera abierto), el foco va a su cuenta.
  const [pedidoDeFoco, setPedidoDeFoco] = useState(0)
  const abrir = (id: string) => {
    setAbierto(id)
    setPedidoDeFoco((n) => n + 1)
  }
  const busqueda = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (activa && !abierto) busqueda.current?.focus()
  }, [activa, abierto])

  const filas = useMemo<Fila[]>(() => {
    if (!clientes || !movimientos) return []
    const porCliente = new Map<string, MovimientoDeCuenta[]>()
    for (const m of movimientos) porCliente.set(m.clienteId, [...(porCliente.get(m.clienteId) ?? []), m])
    const palabras = normalizarTexto(consulta).split(/\s+/).filter(Boolean)
    const todas = clientes
      .filter((c) => c.activo && palabras.every((p) => normalizarTexto(c.nombre).includes(p)))
      .map((cliente) => {
        const suyos = porCliente.get(cliente.id) ?? []
        return { cliente, saldoCentavos: saldoDeCuenta(suyos), desde: deudaDesde(suyos) }
      })
    const porNombre = (a: Fila, b: Fila) => a.cliente.nombre.localeCompare(b.cliente.nombre, 'es')
    if (vista === 'todos') return todas.sort(porNombre)
    return todas
      .filter((f) => f.saldoCentavos > 0)
      .sort((a, b) =>
        orden === 'monto'
          ? b.saldoCentavos - a.saldoCentavos || porNombre(a, b)
          : Date.parse(a.desde ?? '') - Date.parse(b.desde ?? '') || porNombre(a, b)
      )
  }, [clientes, movimientos, consulta, vista, orden])

  const totalFiado = useMemo(() => filas.reduce((s, f) => s + Math.max(0, f.saldoCentavos), 0), [filas])
  const filaElegida = Math.min(elegida, Math.max(filas.length - 1, 0))
  const clienteAbierto = clientes?.find((c) => c.id === abierto) ?? null

  const moverse = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setElegida(Math.max(0, Math.min(filas.length - 1, filaElegida + (e.key === 'ArrowDown' ? 1 : -1))))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const fila = filas[filaElegida]
      if (fila) abrir(fila.cliente.id)
    } else if (e.key === 'Escape' && consulta) {
      e.preventDefault()
      setConsulta('')
    }
  }

  return (
    <div className="productos">
      <aside className="panel-carga" aria-label={clienteAbierto ? `Cuenta de ${clienteAbierto.nombre}` : 'Nuevo cliente'}>
        {clienteAbierto ? (
          <CuentaDelCliente
            key={clienteAbierto.id}
            cliente={clienteAbierto}
            pedidoDeFoco={pedidoDeFoco}
            alCerrar={() => {
              setAbierto(null)
              busqueda.current?.focus()
            }}
          />
        ) : (
          <AltaDeCliente alCrear={abrir} />
        )}
      </aside>

      <section className="lista" aria-labelledby="titulo-clientes">
        <h2 id="titulo-clientes" className="visualmente-oculto">
          Clientes
        </h2>
        <div className="pestanas" role="tablist" aria-label="Qué clientes ver">
          {(
            [
              ['deben', 'Deben'],
              ['todos', 'Todos']
            ] as const
          ).map(([id, titulo]) => (
            <button key={id} type="button" role="tab" aria-selected={vista === id} tabIndex={vista === id ? 0 : -1} onClick={() => setVista(id)}>
              {titulo}
            </button>
          ))}
        </div>
        <div className="lista__cabecera">
          <div className="campo">
            <label className="campo__etiqueta" htmlFor="buscar-cliente-f7">
              Buscar por nombre
            </label>
            <input
              ref={busqueda}
              id="buscar-cliente-f7"
              className="entrada"
              type="search"
              autoComplete="off"
              spellCheck={false}
              placeholder="marta"
              role="combobox"
              aria-expanded="true"
              aria-controls="tabla-clientes"
              aria-activedescendant={filas[filaElegida] ? `cliente-f7-${filas[filaElegida].cliente.id}` : undefined}
              value={consulta}
              onChange={(e) => {
                setConsulta(e.target.value)
                setElegida(0)
              }}
              onKeyDown={moverse}
            />
          </div>
          {vista === 'deben' ? (
            <div className="medios medios--en-linea" role="radiogroup" aria-label="Ordenar">
              {(
                [
                  ['monto', 'Más deuda primero'],
                  ['antiguedad', 'Deuda más vieja primero']
                ] as const
              ).map(([id, titulo]) => (
                <button key={id} type="button" role="radio" className="medio" aria-checked={orden === id} onClick={() => setOrden(id)}>
                  {titulo}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {clientes === undefined || movimientos === undefined ? (
          <p className="vacio">Cargando…</p>
        ) : filas.length === 0 ? (
          <div className="vacio">
            <strong>
              {consulta
                ? `Ningún cliente coincide con «${consulta}».`
                : vista === 'deben'
                  ? 'Nadie debe nada.'
                  : 'Todavía no hay clientes.'}
            </strong>
            <p>Se dan de alta en el formulario, o al fiar desde el cobro (F).</p>
          </div>
        ) : (
          <table className="tabla tabla--elegible" id="tabla-clientes" role="listbox" aria-label="Clientes">
            <thead>
              <tr>
                <th scope="col">Nombre</th>
                <th scope="col">Teléfono</th>
                <th scope="col">Debe desde</th>
                <th scope="col" className="num">
                  Debe
                </th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f, i) => (
                <tr
                  key={f.cliente.id}
                  id={`cliente-f7-${f.cliente.id}`}
                  role="option"
                  aria-selected={i === filaElegida}
                  onClick={() => {
                    setElegida(i)
                    abrir(f.cliente.id)
                  }}
                >
                  <td>{f.cliente.nombre}</td>
                  <td>{f.cliente.telefono ?? ''}</td>
                  <td>{f.desde && f.saldoCentavos > 0 ? `${haceCuanto(f.desde)} (${fecha.format(new Date(f.desde))})` : ''}</td>
                  <td className="num">{f.saldoCentavos > 0 ? formatearPesos(f.saldoCentavos) : 'al día'}</td>
                </tr>
              ))}
            </tbody>
            {vista === 'deben' ? (
              <tfoot>
                <tr>
                  <th scope="row" colSpan={3}>
                    Total fiado
                  </th>
                  <td className="num">{formatearPesos(totalFiado)}</td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        )}

        <dl className="atajos" aria-label="Teclas">
          <div>
            <dt className="tecla">↑ ↓ Enter</dt>
            <dd>elegir un cliente y ver su cuenta</dd>
          </div>
          <div>
            <dt className="tecla">Esc</dt>
            <dd>en la cuenta, volver a la lista</dd>
          </div>
        </dl>
      </section>
    </div>
  )
}

function AltaDeCliente({ alCrear }: { alCrear: (id: string) => void }) {
  const [nombre, setNombre] = useState('')
  const [telefono, setTelefono] = useState('')
  const [aviso, setAviso] = useState<Aviso>(null)
  const campoTelefono = useRef<HTMLInputElement>(null)

  const guardar = async () => {
    const r = await crearCliente(db, { nombre, telefono })
    if (!r.ok) {
      setAviso({ tipo: 'error', texto: r.error })
      return
    }
    sincronizarYa()
    setNombre('')
    setTelefono('')
    alCrear(r.cliente.id)
  }

  return (
    <>
      <h2 className="panel-carga__titulo">Nuevo cliente</h2>
      <div className="campo">
        <label className="campo__etiqueta" htmlFor="nombre-cliente">
          Nombre
        </label>
        <input
          id="nombre-cliente"
          className="entrada"
          type="text"
          autoComplete="off"
          maxLength={100}
          placeholder="Marta del 3°B"
          value={nombre}
          onChange={(e) => {
            setNombre(e.target.value)
            setAviso(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              campoTelefono.current?.focus()
            }
          }}
        />
      </div>
      <div className="campo">
        <label className="campo__etiqueta" htmlFor="telefono-cliente">
          Teléfono (opcional)
        </label>
        <input
          ref={campoTelefono}
          id="telefono-cliente"
          className="entrada"
          type="tel"
          autoComplete="off"
          maxLength={40}
          value={telefono}
          onChange={(e) => setTelefono(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void guardar()
            }
          }}
        />
      </div>
      {aviso ? (
        <p className={`aviso aviso--${aviso.tipo}`} role="status">
          {aviso.texto}
        </p>
      ) : null}
      <div className="acciones">
        <button type="button" className="boton boton--primario" onClick={() => void guardar()}>
          Dar de alta
        </button>
      </div>
    </>
  )
}

function CuentaDelCliente({ cliente, pedidoDeFoco, alCerrar }: { cliente: ClienteGuardado; pedidoDeFoco: number; alCerrar: () => void }) {
  const historial = useLiveQuery(() => historialDe(db, cliente.id), [cliente.id])
  const [medio, setMedio] = useState<MedioDeArqueo>('efectivo')
  const [monto, setMonto] = useState('')
  const [aviso, setAviso] = useState<Aviso>(null)
  const [editando, setEditando] = useState(false)
  const campoMonto = useRef<HTMLInputElement>(null)
  const saldo = historial?.at(-1)?.saldoCentavos ?? 0
  const debe = saldo > 0

  // El campo del monto aparece recién cuando se sabe que debe: el foco va ahí cuando cambia eso.
  useEffect(() => {
    if (!editando && historial !== undefined) campoMonto.current?.focus()
  }, [editando, historial === undefined, debe, pedidoDeFoco])

  const cobrar = async () => {
    const centavos = monto.trim() === '' ? saldo : textoACentavos(monto)
    if (centavos === null || centavos <= 0) {
      setAviso({ tipo: 'error', texto: 'Escribí el monto, como 5000 o 5000,50.' })
      return
    }
    const r = await registrarPagoDeCuenta(db, cliente.id, { montoCentavos: centavos, medio })
    if (!r.ok) {
      setAviso({ tipo: 'error', texto: r.error })
      return
    }
    sincronizarYa()
    setMonto('')
    setMedio('efectivo')
    setAviso({ tipo: 'hecho', texto: `Pago de ${formatearPesos(centavos)} en ${NOMBRE_DEL_MEDIO[medio]} registrado.` })
  }

  const alApretar = (e: KeyboardEvent<HTMLInputElement>) => {
    const porLetra = MEDIOS_DE_ARQUEO.find((m) => TECLA_DEL_MEDIO[m] === e.key.toUpperCase())
    if (porLetra && !e.ctrlKey && !e.altKey) {
      e.preventDefault()
      setMedio(porLetra)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      void cobrar()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      alCerrar()
    }
  }

  if (editando) return <EditarCliente cliente={cliente} alTerminar={() => setEditando(false)} />

  return (
    <>
      <div className="cuenta__cabecera">
        <div>
          <h2 className="panel-carga__titulo">{cliente.nombre}</h2>
          {cliente.telefono ? <p className="etiqueta-cuerpo">{cliente.telefono}</p> : null}
        </div>
        <button type="button" className="boton boton--texto" onClick={() => setEditando(true)}>
          Editar
        </button>
      </div>
      <p className="cuenta__saldo">
        <span>{saldo > 0 ? 'Debe' : 'Saldo'}</span>
        <span className="monto">{formatearPesos(Math.max(saldo, 0))}</span>
      </p>

      {saldo > 0 ? (
        <>
          <h3 className="lateral__titulo">Registrar un pago</h3>
          <div className="medios" role="radiogroup" aria-label="Medio de pago">
            {MEDIOS_DE_ARQUEO.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                className="medio"
                tabIndex={-1}
                aria-checked={medio === m}
                aria-keyshortcuts={TECLA_DEL_MEDIO[m]}
                onClick={() => {
                  setMedio(m)
                  campoMonto.current?.focus()
                }}
              >
                <span className="tecla">{TECLA_DEL_MEDIO[m]}</span>
                {NOMBRE_DEL_MEDIO[m].replace(/^./, (l) => l.toUpperCase())}
              </button>
            ))}
          </div>
          <div className="campo">
            <label className="campo__etiqueta" htmlFor="monto-pago-cuenta">
              Monto
            </label>
            <input
              ref={campoMonto}
              id="monto-pago-cuenta"
              className="entrada entrada--monto"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder={formatearPesos(saldo)}
              value={monto}
              onChange={(e) => {
                setMonto(e.target.value)
                setAviso(null)
              }}
              onKeyDown={alApretar}
            />
            <p className="campo__ayuda">Enter sin monto: paga todo lo que debe. Si la caja está abierta, entra en el arqueo.</p>
          </div>
        </>
      ) : (
        <input ref={campoMonto} className="visualmente-oculto" aria-label="Volver a la lista con Esc" readOnly onKeyDown={alApretar} />
      )}
      {aviso ? (
        <p className={`aviso aviso--${aviso.tipo}`} role="status">
          {aviso.texto}
        </p>
      ) : null}

      <h3 className="lateral__titulo">Movimientos</h3>
      {historial === undefined ? null : historial.length === 0 ? (
        <p className="etiqueta-cuerpo">Todavía no tiene movimientos.</p>
      ) : (
        <table className="tabla tabla--cuenta">
          <thead>
            <tr>
              <th scope="col">Fecha</th>
              <th scope="col">Qué</th>
              <th scope="col" className="num">
                Monto
              </th>
              <th scope="col" className="num">
                Saldo
              </th>
            </tr>
          </thead>
          <tbody>
            {[...historial].reverse().map((m) => (
              <tr key={m.id}>
                <td>{fechaYHora.format(new Date(m.fecha))}</td>
                <td>{m.ventaId ? (m.montoCentavos >= 0 ? 'Compra fiada' : 'Anulación') : `Pago (${NOMBRE_DEL_MEDIO[m.medio ?? 'efectivo']})`}</td>
                <td className="num">{formatearPesos(m.montoCentavos)}</td>
                <td className="num">{formatearPesos(m.saldoCentavos)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="acciones">
        <button type="button" className="boton" onClick={alCerrar}>
          Volver a la lista <span className="tecla tecla--suave">Esc</span>
        </button>
      </div>
    </>
  )
}

function EditarCliente({ cliente, alTerminar }: { cliente: ClienteGuardado; alTerminar: () => void }) {
  const [nombre, setNombre] = useState(cliente.nombre)
  const [telefono, setTelefono] = useState(cliente.telefono ?? '')
  const [aviso, setAviso] = useState<Aviso>(null)

  const guardar = async (cambios: { nombre?: string; telefono?: string | null; activo?: boolean }) => {
    const r = await editarClienteGuardado(db, cliente.id, cambios)
    if (!r.ok) {
      setAviso({ tipo: 'error', texto: r.error })
      return
    }
    sincronizarYa()
    alTerminar()
  }

  const alApretar = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      void guardar({ nombre, telefono })
    } else if (e.key === 'Escape') {
      e.preventDefault()
      alTerminar()
    }
  }

  return (
    <>
      <h2 className="panel-carga__titulo">Editar cliente</h2>
      <div className="campo">
        <label className="campo__etiqueta" htmlFor="editar-nombre-cliente">
          Nombre
        </label>
        <input id="editar-nombre-cliente" className="entrada" type="text" autoComplete="off" autoFocus maxLength={100} value={nombre} onChange={(e) => setNombre(e.target.value)} onKeyDown={alApretar} />
      </div>
      <div className="campo">
        <label className="campo__etiqueta" htmlFor="editar-telefono-cliente">
          Teléfono (opcional)
        </label>
        <input id="editar-telefono-cliente" className="entrada" type="tel" autoComplete="off" maxLength={40} value={telefono} onChange={(e) => setTelefono(e.target.value)} onKeyDown={alApretar} />
      </div>
      {aviso ? (
        <p className="aviso aviso--error" role="status">
          {aviso.texto}
        </p>
      ) : null}
      <div className="acciones">
        <button type="button" className="boton boton--primario" onClick={() => void guardar({ nombre, telefono })}>
          Guardar
        </button>
        <button type="button" className="boton" onClick={alTerminar}>
          Cancelar
        </button>
        <button type="button" className="boton boton--peligro" onClick={() => void guardar({ activo: false })}>
          Dar de baja
        </button>
      </div>
    </>
  )
}
