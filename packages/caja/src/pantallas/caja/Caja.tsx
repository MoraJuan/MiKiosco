import { formatearPesos, MEDIOS_DE_ARQUEO, NOMBRE_DEL_MEDIO, textoACentavos, type MedioDeArqueo, type TipoDeMovimiento } from '@kiosco/core'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { db } from '../../datos/db'
import {
  abrirCaja,
  arqueoEnCurso,
  cerrarCaja,
  movimientosDelTurnoAbierto,
  registrarMovimiento,
  turnoAbierto,
  ultimosCierres,
  type CierreGuardado,
  type Conteo
} from '../../datos/turno'
import { usePuede } from '../../estado/sesion'
import { sincronizarYa } from '../../estado/sincronizacion'

/*
 * La pantalla de caja (F3): abrir con el efectivo inicial, registrar retiros e ingresos de efectivo, y cerrar
 * contando lo que hay con cada medio de pago. Todo se guarda en la base local y sube solo, como las ventas.
 */

const hora = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const dia = new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: 'numeric', month: 'numeric' })
const nombreDelMedio = (m: MedioDeArqueo) => NOMBRE_DEL_MEDIO[m].replace(/^./, (l) => l.toUpperCase())

type Aviso = { tipo: 'error' | 'hecho'; texto: string } | null

export function Caja({ activa }: { activa: boolean }) {
  // Envuelto en un objeto: `undefined` es "todavía cargando", `{ turno: undefined }` es "la caja está cerrada".
  const leido = useLiveQuery(async () => ({ turno: await turnoAbierto(db) }), [])
  const cargando = leido === undefined
  const turno = leido?.turno
  const [cerrando, setCerrando] = useState(false)
  const [aviso, setAviso] = useState<Aviso>(null)

  useEffect(() => {
    if (!turno) setCerrando(false)
  }, [turno])

  useEffect(() => {
    if (!activa || !turno) return
    const alApretar = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'F10' || e.ctrlKey || e.altKey || e.metaKey) return
      e.preventDefault()
      setAviso(null)
      setCerrando(true)
    }
    window.addEventListener('keydown', alApretar)
    return () => window.removeEventListener('keydown', alApretar)
  }, [activa, turno])

  return (
    <section className={`turno${turno && cerrando ? ' turno--cerrando' : ''}`} aria-label="Caja">
      <div className="panel-carga">
        {cargando ? null : !turno ? (
          <Apertura activa={activa} alAbrir={(texto) => setAviso({ tipo: 'hecho', texto })} />
        ) : cerrando ? (
          <Cierre
            activa={activa}
            alCancelar={() => setCerrando(false)}
            alCerrar={(texto) => {
              setCerrando(false)
              setAviso({ tipo: 'hecho', texto })
            }}
          />
        ) : (
          <Movimiento activa={activa} abiertoEn={turno.abiertoEn} efectivoInicial={turno.efectivoInicialCentavos} />
        )}
        {aviso ? (
          <p className={`aviso aviso--${aviso.tipo}`} role="status">
            {aviso.texto}
          </p>
        ) : null}
      </div>
      <div className="turno__detalle">
        {turno && !cerrando ? <EsperadoYMovimientos /> : null}
        <Historial />
      </div>
    </section>
  )
}

function Apertura({ activa, alAbrir }: { activa: boolean; alAbrir: (texto: string) => void }) {
  const [monto, setMonto] = useState('')
  const [error, setError] = useState<string | null>(null)
  const campo = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (activa) campo.current?.focus()
  }, [activa])

  const abrir = async () => {
    const centavos = monto.trim() === '' ? 0 : textoACentavos(monto)
    if (centavos === null) return setError(`«${monto}» no es un monto. Escribilo como 10000 o 10000,50.`)
    const r = await abrirCaja(db, centavos)
    if (!r.ok) return setError(r.error)
    sincronizarYa()
    alAbrir(`Caja abierta con ${formatearPesos(centavos)} en efectivo.`)
  }

  return (
    <>
      <h2 className="panel-carga__titulo">Abrir la caja</h2>
      <p className="etiqueta-cuerpo">Contá el efectivo que hay en el cajón para empezar el día.</p>
      <div className="campo">
        <label className="campo__etiqueta" htmlFor="efectivo-inicial">
          Efectivo inicial
        </label>
        <input
          ref={campo}
          id="efectivo-inicial"
          className="entrada entrada--grande entrada--monto"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder={formatearPesos(0)}
          aria-describedby="ayuda-apertura"
          aria-invalid={error ? true : undefined}
          value={monto}
          onChange={(e) => {
            setMonto(e.target.value)
            setError(null)
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            void abrir()
          }}
        />
        <p id="ayuda-apertura" className={`campo__ayuda${error ? ' campo__ayuda--error' : ''}`} role="status">
          {error ?? 'Enter abre la caja. Vacío: sin efectivo.'}
        </p>
      </div>
    </>
  )
}

function Movimiento({ activa, abiertoEn, efectivoInicial }: { activa: boolean; abiertoEn: string; efectivoInicial: number }) {
  // El empleado no retira efectivo: solo registra ingresos, y la opción de retiro ni aparece.
  const puedeRetirar = usePuede('retirarEfectivo')
  const tipoInicial: TipoDeMovimiento = puedeRetirar ? 'egreso' : 'ingreso'
  const [elegido, setTipo] = useState<TipoDeMovimiento>(tipoInicial)
  const tipo: TipoDeMovimiento = puedeRetirar ? elegido : 'ingreso'
  const [monto, setMonto] = useState('')
  const [motivo, setMotivo] = useState('')
  const [aviso, setAviso] = useState<Aviso>(null)
  const campoMonto = useRef<HTMLInputElement>(null)
  const campoMotivo = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (activa) campoMonto.current?.focus()
  }, [activa])

  const guardar = async () => {
    const centavos = textoACentavos(monto)
    if (centavos === null || centavos <= 0) {
      setAviso({ tipo: 'error', texto: 'Escribí el monto, como 5000 o 5000,50.' })
      campoMonto.current?.focus()
      return
    }
    const r = await registrarMovimiento(db, { tipo, montoCentavos: centavos, motivo })
    if (!r.ok) {
      setAviso({ tipo: 'error', texto: r.error })
      return
    }
    sincronizarYa()
    setAviso({ tipo: 'hecho', texto: `${tipo === 'egreso' ? 'Retiro' : 'Ingreso'} de ${formatearPesos(centavos)} registrado.` })
    setMonto('')
    setMotivo('')
    setTipo(tipoInicial)
    campoMonto.current?.focus()
  }

  const alApretarMonto = (e: KeyboardEvent<HTMLInputElement>) => {
    if (puedeRetirar && (e.key === '+' || e.key === '-')) {
      e.preventDefault()
      setTipo(e.key === '+' ? 'ingreso' : 'egreso')
    } else if (e.key === 'Enter') {
      e.preventDefault()
      campoMotivo.current?.focus()
    }
  }

  return (
    <>
      <h2 className="panel-carga__titulo">Caja abierta</h2>
      <p className="etiqueta-cuerpo">
        Desde las {hora.format(new Date(abiertoEn))}, con <span className="monto">{formatearPesos(efectivoInicial)}</span> de efectivo inicial.
      </p>

      <h3 className="lateral__titulo">{puedeRetirar ? 'Retiro o ingreso de efectivo' : 'Ingreso de efectivo'}</h3>
      <div className="medios" role="radiogroup" aria-label="Tipo de movimiento" hidden={!puedeRetirar}>
        {(
          [
            ['egreso', 'Retiro', '−'],
            ['ingreso', 'Ingreso', '+']
          ] as const
        ).map(([valor, titulo, tecla]) => (
          <button
            key={valor}
            type="button"
            role="radio"
            className="medio"
            tabIndex={-1}
            aria-checked={tipo === valor}
            aria-keyshortcuts={tecla === '−' ? '-' : '+'}
            onClick={() => {
              setTipo(valor)
              campoMonto.current?.focus()
            }}
          >
            <span className="tecla">{tecla}</span>
            {titulo}
          </button>
        ))}
      </div>
      <div className="campo">
        <label className="campo__etiqueta" htmlFor="monto-movimiento">
          Monto
        </label>
        <input
          ref={campoMonto}
          id="monto-movimiento"
          className="entrada entrada--monto"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={monto}
          onChange={(e) => {
            setMonto(e.target.value)
            setAviso(null)
          }}
          onKeyDown={alApretarMonto}
        />
      </div>
      <div className="campo">
        <label className="campo__etiqueta" htmlFor="motivo-movimiento">
          Motivo
        </label>
        <input
          ref={campoMotivo}
          id="motivo-movimiento"
          className="entrada"
          type="text"
          autoComplete="off"
          maxLength={200}
          placeholder={tipo === 'egreso' ? 'Pago al proveedor de bebidas' : 'Cambio del banco'}
          value={motivo}
          onChange={(e) => {
            setMotivo(e.target.value)
            setAviso(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void guardar()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              campoMonto.current?.focus()
            }
          }}
        />
      </div>
      {aviso ? (
        <p className={`aviso aviso--${aviso.tipo}`} role="status">
          {aviso.texto}
        </p>
      ) : null}
      <dl className="atajos atajos--columna" aria-label="Teclas de la caja">
        {puedeRetirar ? (
          <div>
            <dt className="tecla">− +</dt>
            <dd>en el monto: retiro o ingreso</dd>
          </div>
        ) : null}
        <div>
          <dt className="tecla">Enter</dt>
          <dd>al motivo; en el motivo, guardar</dd>
        </div>
        <div>
          <dt className="tecla">F10</dt>
          <dd>cerrar la caja y contar</dd>
        </div>
      </dl>
    </>
  )
}

function Cierre({ activa, alCancelar, alCerrar }: { activa: boolean; alCancelar: () => void; alCerrar: (texto: string) => void }) {
  const [textos, setTextos] = useState<Partial<Record<MedioDeArqueo, string>>>({})
  const [confirmando, setConfirmando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const campos = useRef<Partial<Record<MedioDeArqueo, HTMLInputElement | null>>>({})

  const contado: Conteo = {}
  const invalidos: MedioDeArqueo[] = []
  for (const m of MEDIOS_DE_ARQUEO) {
    const texto = textos[m]?.trim() ?? ''
    if (texto === '') continue
    const centavos = textoACentavos(texto)
    if (centavos === null || centavos < 0) invalidos.push(m)
    else contado[m] = centavos
  }
  const clave = JSON.stringify(contado)
  const arqueo = useLiveQuery(() => arqueoEnCurso(db, contado), [clave])

  useEffect(() => {
    if (activa) campos.current.efectivo?.focus()
  }, [activa])

  const cerrar = async () => {
    const r = await cerrarCaja(db, contado)
    if (!r.ok) return setError(r.error)
    sincronizarYa()
    const diferencia = r.turno.cierre?.arqueo.diferenciaCentavos ?? 0
    alCerrar(
      diferencia === 0
        ? 'Caja cerrada: la plata cierra justo.'
        : `Caja cerrada con ${diferencia < 0 ? 'faltante' : 'sobrante'} de ${formatearPesos(Math.abs(diferencia))}.`
    )
  }

  const alApretar = (medio: MedioDeArqueo) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      if (confirmando) setConfirmando(false)
      else alCancelar()
      return
    }
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (invalidos.length > 0) {
      setError(`Lo contado con ${NOMBRE_DEL_MEDIO[invalidos[0]!]} no es un monto.`)
      campos.current[invalidos[0]!]?.focus()
      return
    }
    const i = MEDIOS_DE_ARQUEO.indexOf(medio)
    const siguiente = MEDIOS_DE_ARQUEO[i + 1]
    if (siguiente) campos.current[siguiente]?.focus()
    else if (confirmando) void cerrar()
    else setConfirmando(true)
  }

  return (
    <>
      <h2 className="panel-carga__titulo">Cerrar la caja</h2>
      <p className="etiqueta-cuerpo">Contá lo que hay con cada medio. Lo que no se cuenta vale cero.</p>
      <table className="tabla tabla--arqueo">
        <thead>
          <tr>
            <th scope="col">Medio</th>
            <th scope="col">Contado</th>
            <th scope="col" className="tabla__numero">
              Esperado
            </th>
            <th scope="col" className="tabla__numero">
              Diferencia
            </th>
          </tr>
        </thead>
        <tbody>
          {MEDIOS_DE_ARQUEO.map((m) => {
            const renglon = arqueo?.renglones.find((r) => r.medio === m)
            return (
              <tr key={m}>
                <th scope="row">
                  <label htmlFor={`contado-${m}`}>{nombreDelMedio(m)}</label>
                </th>
                <td>
                  <input
                    ref={(el) => {
                      campos.current[m] = el
                    }}
                    id={`contado-${m}`}
                    className="entrada entrada--monto"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    aria-invalid={invalidos.includes(m) ? true : undefined}
                    value={textos[m] ?? ''}
                    onChange={(e) => {
                      setTextos((t) => ({ ...t, [m]: e.target.value }))
                      setConfirmando(false)
                      setError(null)
                    }}
                    onKeyDown={alApretar(m)}
                  />
                </td>
                <td className="tabla__numero monto">{renglon ? formatearPesos(renglon.esperadoCentavos) : null}</td>
                <td className="tabla__numero">{renglon ? <Diferencia centavos={renglon.diferenciaCentavos} /> : null}</td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={3}>
              Diferencia total
            </th>
            <td className="tabla__numero">{arqueo ? <Diferencia centavos={arqueo.diferenciaCentavos} /> : null}</td>
          </tr>
        </tfoot>
      </table>
      <p className={`campo__ayuda${error ? ' campo__ayuda--error' : ''}`} role="status">
        {error ??
          (confirmando
            ? 'Enter otra vez para cerrar la caja. Esc para seguir contando.'
            : 'Enter pasa al medio siguiente; en el último, cierra. Esc vuelve sin cerrar.')}
      </p>
      <div className="acciones">
        <button type="button" className="boton boton--primario" onClick={() => (confirmando ? void cerrar() : setConfirmando(true))}>
          {confirmando ? 'Confirmar el cierre' : 'Cerrar la caja'}
        </button>
        <button type="button" className="boton boton--texto" onClick={alCancelar}>
          Seguir vendiendo
        </button>
      </div>
    </>
  )
}

function Diferencia({ centavos }: { centavos: number }) {
  const clase = centavos < 0 ? 'falta' : centavos > 0 ? 'sobra' : 'justa'
  const texto = centavos === 0 ? formatearPesos(0) : `${centavos < 0 ? '−' : '+'}${formatearPesos(Math.abs(centavos))}`
  return (
    <span className={`monto diferencia diferencia--${clase}`}>
      {texto}
      <span className="visualmente-oculto">{centavos < 0 ? ', falta' : centavos > 0 ? ', sobra' : ', justo'}</span>
    </span>
  )
}

function EsperadoYMovimientos() {
  const arqueo = useLiveQuery(() => arqueoEnCurso(db, {}), [])
  const movimientos = useLiveQuery(() => movimientosDelTurnoAbierto(db), [])

  return (
    <>
      <h2 className="lateral__titulo">Lo que tendría que haber ahora</h2>
      <table className="tabla">
        <tbody>
          {arqueo?.renglones.map((r) => (
            <tr key={r.medio}>
              <th scope="row">{nombreDelMedio(r.medio)}</th>
              <td className="tabla__numero monto">{formatearPesos(r.esperadoCentavos)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="lateral__titulo">Retiros e ingresos del turno</h2>
      {movimientos && movimientos.length > 0 ? (
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">Hora</th>
              <th scope="col">Motivo</th>
              <th scope="col" className="tabla__numero">
                Monto
              </th>
            </tr>
          </thead>
          <tbody>
            {movimientos.map((m) => (
              <tr key={m.id}>
                <td className="monto">{hora.format(new Date(m.fecha))}</td>
                <td>{m.motivo}</td>
                <td className="tabla__numero">
                  <span className="monto">
                    {m.tipo === 'egreso' ? '−' : '+'}
                    {formatearPesos(m.montoCentavos)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="etiqueta-cuerpo">Todavía no hubo retiros ni ingresos.</p>
      )}
    </>
  )
}

function Historial() {
  const cierres = useLiveQuery(() => ultimosCierres(db, 10), [])
  if (!cierres) return null

  return (
    <>
      <h2 className="lateral__titulo">Cierres anteriores</h2>
      {cierres.length === 0 ? (
        <p className="etiqueta-cuerpo">Todavía no se cerró la caja en esta PC.</p>
      ) : (
        <div className="cierres">
          {cierres.map((c) => (
            <CierreAnterior key={c.id} cierre={c} />
          ))}
        </div>
      )}
    </>
  )
}

function CierreAnterior({ cierre }: { cierre: CierreGuardado }) {
  const { arqueo, cerradoEn } = cierre.cierre
  return (
    <details className="cierre">
      <summary className="cierre__resumen">
        <span>
          {dia.format(new Date(cierre.abiertoEn))}, de {hora.format(new Date(cierre.abiertoEn))} a {hora.format(new Date(cerradoEn))}
        </span>
        <Diferencia centavos={arqueo.diferenciaCentavos} />
      </summary>
      <table className="tabla">
        <thead>
          <tr>
            <th scope="col">Medio</th>
            <th scope="col" className="tabla__numero">
              Esperado
            </th>
            <th scope="col" className="tabla__numero">
              Contado
            </th>
            <th scope="col" className="tabla__numero">
              Diferencia
            </th>
          </tr>
        </thead>
        <tbody>
          {arqueo.renglones.map((r) => (
            <tr key={r.medio}>
              <th scope="row">{nombreDelMedio(r.medio)}</th>
              <td className="tabla__numero monto">{formatearPesos(r.esperadoCentavos)}</td>
              <td className="tabla__numero monto">{formatearPesos(r.contadoCentavos)}</td>
              <td className="tabla__numero">
                <Diferencia centavos={r.diferenciaCentavos} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {cierre.movimientos.length > 0 ? (
        <ul className="cierre__movimientos">
          {cierre.movimientos.map((m) => (
            <li key={m.id}>
              <span className="monto">
                {m.tipo === 'egreso' ? '−' : '+'}
                {formatearPesos(m.montoCentavos)}
              </span>{' '}
              {m.motivo}
            </li>
          ))}
        </ul>
      ) : null}
    </details>
  )
}
