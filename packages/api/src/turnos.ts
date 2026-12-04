import { loteDeCajaSchema, type LoteDeCaja, type MedioDeArqueo, type MovimientoDeCaja, type Turno } from '@kiosco/core'
import { and, asc, eq, gte, inArray, isNull, lt } from 'drizzle-orm'
import { Hono, type MiddlewareHandler } from 'hono'
import { z } from 'zod'
import { exigir, type CajaAutenticada, type VariablesDeCaja } from './cajas'
import { arqueosDeTurno, movimientosDeCaja, turnos } from './db/esquema'
import type { BaseDeDatos } from './db/tipos'
import { validar } from './validar'

/*
 * Los turnos de caja y sus movimientos, como los sube cada caja. Igual que las ventas: la clave es el UUID v7
 * de la caja, así subir dos veces no duplica. Un turno se sube al abrirlo y otra vez al cerrarlo; el cierre
 * (hora, efectivo contado y arqueo) se guarda una sola vez: si llega otro cierre del mismo turno, gana el primero.
 */

type Middleware = MiddlewareHandler<{ Variables: VariablesDeCaja }>

export interface ResultadoDeSubidaDeCaja {
  /** Turnos y movimientos que quedaron en la nube, recién o de antes. La caja marca solo estos. */
  guardados: string[]
  rechazados: { id: string; motivo: string }[]
}

const fechaIso = (campo: string) => z.iso.datetime({ offset: true, error: `\`${campo}\` tiene que ser una fecha ISO 8601` })
const consultaDeTurnos = z.object({ desde: fechaIso('desde'), hasta: fechaIso('hasta') })

export function rutasDeTurnos(db: BaseDeDatos, cajaAutenticada: Middleware) {
  return new Hono<{ Variables: VariablesDeCaja }>()
    .post('/caja', cajaAutenticada, validar('json', loteDeCajaSchema), async (c) => {
      return c.json(await guardarLote(db, c.get('caja'), c.req.valid('json')), 200)
    })
    .get('/turnos', cajaAutenticada, exigir('verReportes'), validar('query', consultaDeTurnos), async (c) => {
      const { desde, hasta } = c.req.valid('query')
      return c.json({ turnos: await leerTurnos(db, c.get('caja').comercioId, new Date(desde), new Date(hasta)) }, 200)
    })
}

async function guardarLote(db: BaseDeDatos, caja: CajaAutenticada, lote: LoteDeCaja): Promise<ResultadoDeSubidaDeCaja> {
  const { comercioId, cajaId } = caja
  return db.transaction(async (tx) => {
    const guardados = new Set<string>()
    const rechazados: ResultadoDeSubidaDeCaja['rechazados'] = []

    // Turnos: los que nombran el id de un turno de otro comercio se rechazan; el resto se agrega o se cierra.
    const idsDeTurnos = [...new Set([...lote.turnos.map((t) => t.id), ...lote.movimientos.map((m) => m.turnoId)])]
    const existentes =
      idsDeTurnos.length === 0
        ? []
        : await tx
            .select({ id: turnos.id, comercioId: turnos.comercioId })
            .from(turnos)
            .where(inArray(turnos.id, idsDeTurnos))
    const turnosDelComercio = new Set(existentes.filter((t) => t.comercioId === comercioId).map((t) => t.id))
    const turnosAjenos = new Set(existentes.filter((t) => t.comercioId !== comercioId).map((t) => t.id))

    for (const turno of lote.turnos) {
      if (turnosAjenos.has(turno.id)) {
        rechazados.push({ id: turno.id, motivo: 'Ya existe un turno con ese id' })
        continue
      }
      await tx
        .insert(turnos)
        .values({
          id: turno.id,
          comercioId,
          cajaId,
          abiertoEn: new Date(turno.abiertoEn),
          efectivoInicialCentavos: turno.efectivoInicialCentavos
        })
        .onConflictDoNothing()
      if (turno.cierre) await guardarCierre(tx, comercioId, turno.id, turno.cierre)
      turnosDelComercio.add(turno.id)
      guardados.add(turno.id)
    }

    // Movimientos: necesitan su turno en la nube (de antes o de este mismo lote).
    const idsDeMovimientos = lote.movimientos.map((m) => m.id)
    const movimientosExistentes =
      idsDeMovimientos.length === 0
        ? []
        : await tx
            .select({ id: movimientosDeCaja.id, comercioId: movimientosDeCaja.comercioId })
            .from(movimientosDeCaja)
            .where(inArray(movimientosDeCaja.id, idsDeMovimientos))
    const yaEstaban = new Set(movimientosExistentes.filter((m) => m.comercioId === comercioId).map((m) => m.id))
    const ajenos = new Set(movimientosExistentes.filter((m) => m.comercioId !== comercioId).map((m) => m.id))

    const nuevos = []
    for (const m of lote.movimientos) {
      if (yaEstaban.has(m.id)) guardados.add(m.id)
      else if (ajenos.has(m.id)) rechazados.push({ id: m.id, motivo: 'Ya existe un movimiento con ese id' })
      else if (!turnosDelComercio.has(m.turnoId)) rechazados.push({ id: m.id, motivo: 'El turno del movimiento todavía no está en la nube' })
      else nuevos.push(m)
    }
    if (nuevos.length > 0) {
      const insertados = await tx
        .insert(movimientosDeCaja)
        .values(nuevos.map((m) => ({ ...m, comercioId, fecha: new Date(m.fecha) })))
        .onConflictDoNothing()
        .returning({ id: movimientosDeCaja.id })
      for (const { id } of insertados) guardados.add(id)
    }

    const orden = [...lote.turnos.map((t) => t.id), ...lote.movimientos.map((m) => m.id)]
    return { guardados: orden.filter((id) => guardados.has(id)), rechazados }
  })
}

type Transaccion = Parameters<Parameters<BaseDeDatos['transaction']>[0]>[0]

/** Guarda el cierre solo si el turno sigue abierto en la nube: el primer cierre que llega es el que queda. */
async function guardarCierre(tx: Transaccion, comercioId: string, turnoId: string, cierre: NonNullable<Turno['cierre']>) {
  const efectivo = cierre.arqueo.renglones.find((r) => r.medio === 'efectivo')
  const cerrados = await tx
    .update(turnos)
    .set({ cerradoEn: new Date(cierre.cerradoEn), efectivoContadoCentavos: efectivo?.contadoCentavos ?? 0 })
    .where(and(eq(turnos.id, turnoId), eq(turnos.comercioId, comercioId), isNull(turnos.cerradoEn)))
    .returning({ id: turnos.id })
  if (cerrados.length === 0 || cierre.arqueo.renglones.length === 0) return
  await tx.insert(arqueosDeTurno).values(cierre.arqueo.renglones.map((r) => ({ ...r, comercioId, turnoId })))
}

type TurnoGuardado = Turno & { cajaId: string; movimientos: MovimientoDeCaja[] }

/** Los turnos del comercio abiertos entre `desde` (incluido) y `hasta` (excluido), con su cierre y sus movimientos. */
async function leerTurnos(db: BaseDeDatos, comercioId: string, desde: Date, hasta: Date): Promise<TurnoGuardado[]> {
  const filas = await db
    .select()
    .from(turnos)
    .where(and(eq(turnos.comercioId, comercioId), gte(turnos.abiertoEn, desde), lt(turnos.abiertoEn, hasta)))
    .orderBy(asc(turnos.abiertoEn))
  if (filas.length === 0) return []
  const ids = filas.map((t) => t.id)
  const arqueos = await db
    .select()
    .from(arqueosDeTurno)
    .where(and(eq(arqueosDeTurno.comercioId, comercioId), inArray(arqueosDeTurno.turnoId, ids)))
  const movimientos = await db
    .select({
      id: movimientosDeCaja.id,
      turnoId: movimientosDeCaja.turnoId,
      tipo: movimientosDeCaja.tipo,
      montoCentavos: movimientosDeCaja.montoCentavos,
      motivo: movimientosDeCaja.motivo,
      fecha: movimientosDeCaja.fecha
    })
    .from(movimientosDeCaja)
    .where(and(eq(movimientosDeCaja.comercioId, comercioId), inArray(movimientosDeCaja.turnoId, ids)))
    .orderBy(asc(movimientosDeCaja.fecha), asc(movimientosDeCaja.id))

  const MEDIOS: readonly MedioDeArqueo[] = ['efectivo', 'debito', 'credito', 'qr', 'transferencia']
  return filas.map((t) => {
    const renglones = arqueos
      .filter((a) => a.turnoId === t.id)
      .sort((a, b) => MEDIOS.indexOf(a.medio as MedioDeArqueo) - MEDIOS.indexOf(b.medio as MedioDeArqueo))
      .map(({ medio, esperadoCentavos, contadoCentavos, diferenciaCentavos }) => ({
        medio: medio as MedioDeArqueo,
        esperadoCentavos,
        contadoCentavos,
        diferenciaCentavos
      }))
    return {
      id: t.id,
      cajaId: t.cajaId,
      abiertoEn: t.abiertoEn.toISOString(),
      efectivoInicialCentavos: t.efectivoInicialCentavos,
      cierre: t.cerradoEn
        ? {
            cerradoEn: t.cerradoEn.toISOString(),
            arqueo: { renglones, diferenciaCentavos: renglones.reduce((s, r) => s + r.diferenciaCentavos, 0) }
          }
        : null,
      movimientos: movimientos.filter((m) => m.turnoId === t.id).map((m) => ({ ...m, fecha: m.fecha.toISOString() }))
    }
  })
}
