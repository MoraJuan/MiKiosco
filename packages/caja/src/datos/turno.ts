import {
  abrirTurno,
  calcularArqueo,
  cerrarTurno,
  MAXIMO_POR_LOTE_DE_CAJA,
  nuevoMovimiento,
  ventasDelTurno,
  type Arqueo,
  type Centavos,
  type MedioDeArqueo,
  type MovimientoDeCaja,
  type OpcionesDeTurno,
  type TipoDeMovimiento,
  type Turno
} from '@kiosco/core'
import type { BaseLocal } from './db'
import type { EstadoDeSubida } from './ventas'

/*
 * La caja (turnos y movimientos de efectivo) en la base local. Igual que las ventas: todo pasa acá, sin red, y
 * queda `pendiente` hasta que la nube lo confirma. Un turno vuelve a quedar pendiente al cerrarlo, para que
 * suba el cierre. Hay a lo sumo un turno abierto: el último, si no tiene cierre.
 */

export type TurnoGuardado = Turno & { subida: EstadoDeSubida }
export type MovimientoGuardado = MovimientoDeCaja & { subida: EstadoDeSubida }
export type Conteo = Partial<Record<MedioDeArqueo, Centavos>>

type Resultado<T> = ({ ok: true } & T) | { ok: false; error: string }

/** El turno abierto de esta caja, si hay uno. */
export async function turnoAbierto(db: BaseLocal): Promise<TurnoGuardado | undefined> {
  const ultimo = await db.turnos.orderBy('abiertoEn').last()
  return ultimo && !ultimo.cierre ? ultimo : undefined
}

export async function abrirCaja(db: BaseLocal, efectivoInicialCentavos: Centavos, opciones: OpcionesDeTurno = {}): Promise<Resultado<{ turno: Turno }>> {
  return db.transaction('rw', db.turnos, async () => {
    if (await turnoAbierto(db)) return { ok: false, error: 'La caja ya está abierta.' }
    const r = abrirTurno(efectivoInicialCentavos, opciones)
    if (r.ok) await db.turnos.add({ ...r.turno, subida: 'pendiente' })
    return r
  })
}

export async function registrarMovimiento(
  db: BaseLocal,
  datos: { tipo: TipoDeMovimiento; montoCentavos: Centavos; motivo: string },
  opciones: OpcionesDeTurno = {}
): Promise<Resultado<{ movimiento: MovimientoDeCaja }>> {
  return db.transaction('rw', [db.turnos, db.movimientos], async () => {
    const turno = await turnoAbierto(db)
    if (!turno) return { ok: false, error: 'Primero abrí la caja (F3).' }
    const r = nuevoMovimiento(turno, datos, opciones)
    if (r.ok) await db.movimientos.add({ ...r.movimiento, subida: 'pendiente' })
    return r
  })
}

/** Ventas, movimientos y pagos de cuentas del turno, leídos de la base local. Las ventas, por índice de fecha desde la apertura. */
async function datosDelTurno(db: BaseLocal, turno: Turno) {
  const ventas = await db.ventas.where('fecha').aboveOrEqual(turno.abiertoEn).toArray()
  const movimientos = await db.movimientos.where('turnoId').equals(turno.id).sortBy('fecha')
  const pagosDeCuenta = await db.cuentas.where('turnoId').equals(turno.id).toArray()
  return { ventas: ventasDelTurno(turno, ventas), movimientos, pagosDeCuenta }
}

/** El arqueo del turno abierto con lo contado hasta ahora, para mostrarlo mientras se cuenta. */
export async function arqueoEnCurso(db: BaseLocal, contado: Conteo): Promise<Arqueo | undefined> {
  const turno = await turnoAbierto(db)
  if (!turno) return undefined
  const { ventas, movimientos, pagosDeCuenta } = await datosDelTurno(db, turno)
  return calcularArqueo(turno, ventas, movimientos, contado, pagosDeCuenta)
}

/** Los movimientos del turno abierto, del más viejo al más nuevo. */
export async function movimientosDelTurnoAbierto(db: BaseLocal): Promise<MovimientoGuardado[]> {
  const turno = await turnoAbierto(db)
  return turno ? db.movimientos.where('turnoId').equals(turno.id).sortBy('fecha') : []
}

/** Cierra el turno abierto con lo contado. El arqueo se calcula acá, en la misma transacción que lo guarda. */
export async function cerrarCaja(db: BaseLocal, contado: Conteo, opciones: Pick<OpcionesDeTurno, 'ahora'> = {}): Promise<Resultado<{ turno: Turno }>> {
  return db.transaction('rw', [db.turnos, db.movimientos, db.ventas, db.cuentas], async () => {
    const turno = await turnoAbierto(db)
    if (!turno) return { ok: false, error: 'La caja no está abierta.' }
    const { ventas, movimientos, pagosDeCuenta } = await datosDelTurno(db, turno)
    const { subida: _, ...abierto } = turno
    const r = cerrarTurno(abierto, calcularArqueo(abierto, ventas, movimientos, contado, pagosDeCuenta), opciones)
    if (r.ok) await db.turnos.put({ ...r.turno, subida: 'pendiente' })
    return r
  })
}

export type CierreGuardado = TurnoGuardado & { cierre: NonNullable<Turno['cierre']>; movimientos: MovimientoGuardado[] }

/** Los últimos cierres de esta caja, del más nuevo al más viejo, con sus movimientos. */
export async function ultimosCierres(db: BaseLocal, cantidad: number): Promise<CierreGuardado[]> {
  const cerrados = (await db.turnos.orderBy('abiertoEn').reverse().filter((t) => t.cierre !== null).limit(cantidad).toArray()) as (TurnoGuardado & {
    cierre: NonNullable<Turno['cierre']>
  })[]
  return Promise.all(cerrados.map(async (t) => ({ ...t, movimientos: await db.movimientos.where('turnoId').equals(t.id).sortBy('fecha') })))
}

/** Lo que responde `POST /api/caja`. */
export interface RespuestaDeSubidaDeCaja {
  guardados: string[]
  rechazados: { id: string; motivo: string }[]
}

export type SubirCaja = (lote: { turnos: Turno[]; movimientos: MovimientoDeCaja[] }) => Promise<RespuestaDeSubidaDeCaja>

export async function contarCajaPendiente(db: BaseLocal): Promise<number> {
  const [turnos, movimientos] = await Promise.all([
    db.turnos.where('subida').equals('pendiente').count(),
    db.movimientos.where('subida').equals('pendiente').count()
  ])
  return turnos + movimientos
}

/**
 * Sube turnos y movimientos pendientes, por lotes. Los turnos van en el mismo lote que sus movimientos o antes,
 * así la nube ya tiene el turno cuando llega el movimiento. Lanza si un pedido no tuvo respuesta.
 */
export async function subirCajaPendiente(db: BaseLocal, subir: SubirCaja): Promise<RespuestaDeSubidaDeCaja['rechazados']> {
  const turnos = (await db.turnos.where('subida').equals('pendiente').sortBy('abiertoEn')).map(({ subida: _, ...t }) => t)
  const movimientos = (await db.movimientos.where('subida').equals('pendiente').sortBy('fecha')).map(({ subida: _, ...m }) => m)
  const rechazados: RespuestaDeSubidaDeCaja['rechazados'] = []
  const total = turnos.length + movimientos.length
  for (let i = 0; i < total; i += MAXIMO_POR_LOTE_DE_CAJA) {
    // Primero todos los turnos, después los movimientos: un lote nunca trae un movimiento antes que su turno.
    const lote = [...turnos, ...movimientos].slice(i, i + MAXIMO_POR_LOTE_DE_CAJA)
    const deTurnos = lote.filter((x): x is Turno => 'abiertoEn' in x)
    const deMovimientos = lote.filter((x): x is MovimientoDeCaja => 'turnoId' in x)
    const respuesta = await subir({ turnos: deTurnos, movimientos: deMovimientos })
    const confirmados = new Set(respuesta.guardados)
    await db.transaction('rw', [db.turnos, db.movimientos], async () => {
      for (const t of deTurnos) {
        // Si el turno se cerró mientras se subía, sigue pendiente: falta subir el cierre.
        if (confirmados.has(t.id)) await db.turnos.where('id').equals(t.id).and((x) => (x.cierre === null) === (t.cierre === null)).modify({ subida: 'subida' })
      }
      const movs = deMovimientos.filter((m) => confirmados.has(m.id)).map((m) => ({ key: m.id, changes: { subida: 'subida' as const } }))
      if (movs.length > 0) await db.movimientos.bulkUpdate(movs)
    })
    rechazados.push(...respuesta.rechazados)
  }
  return rechazados
}
