import { loteDeCuentasSchema, type Cliente, type LoteDeCuentas, type MedioDeArqueo, type MovimientoDeCuenta } from '@kiosco/core'
import { and, eq, gt, inArray, lt, sql } from 'drizzle-orm'
import { Hono, type MiddlewareHandler } from 'hono'
import { z } from 'zod'
import type { CajaAutenticada, VariablesDeCaja } from './cajas'
import { clientes, comercios, movimientosDeCuentaCorriente } from './db/esquema'
import type { BaseDeDatos } from './db/tipos'
import { validar } from './validar'

/*
 * La cuenta corriente (fiado). Clientes y pagos nacen en la caja con UUID v7 y suben como las ventas: subir dos
 * veces no duplica. Las deudas no llegan por acá: las anota `ventas.ts` al guardar cada venta fiada.
 * Cualquier caja del comercio baja clientes y movimientos, así todas ven el mismo saldo.
 */

type Middleware = MiddlewareHandler<{ Variables: VariablesDeCaja }>

export interface ResultadoDeSubidaDeCuentas {
  /** Clientes y pagos que quedaron en la nube, recién o de antes. La caja marca solo estos. */
  guardados: string[]
  rechazados: { id: string; motivo: string }[]
}

/** Igual que el catálogo: cada bajada se superpone con la anterior para no perder lo guardado mientras se armaba. */
const SOLAPE_DE_SINCRONIZACION_SEGUNDOS = 30

const consultaDeCuentas = z.object({
  desde: z.iso.datetime({ offset: true, error: '`desde` tiene que ser una fecha ISO 8601' }).optional()
})

export function rutasDeCuentas(db: BaseDeDatos, cajaAutenticada: Middleware) {
  return new Hono<{ Variables: VariablesDeCaja }>()
    .post('/cuentas', cajaAutenticada, validar('json', loteDeCuentasSchema), async (c) => {
      return c.json(await guardarLote(db, c.get('caja'), c.req.valid('json')), 200)
    })
    .get('/cuentas', cajaAutenticada, validar('query', consultaDeCuentas), async (c) => {
      const { desde } = c.req.valid('query')
      return c.json(await leerCambios(db, c.get('caja').comercioId, desde ? new Date(desde) : null), 200)
    })
}

async function guardarLote(db: BaseDeDatos, caja: CajaAutenticada, lote: LoteDeCuentas): Promise<ResultadoDeSubidaDeCuentas> {
  const { comercioId, cajaId } = caja
  return db.transaction(async (tx) => {
    const guardados = new Set<string>()
    const rechazados: ResultadoDeSubidaDeCuentas['rechazados'] = []

    // Clientes: se agregan, o se actualizan si la edición que llega es más nueva que la guardada.
    const idsDeClientes = [...new Set([...lote.clientes.map((c) => c.id), ...lote.pagos.map((p) => p.clienteId)])]
    const existentes =
      idsDeClientes.length === 0
        ? []
        : await tx.select({ id: clientes.id, comercioId: clientes.comercioId }).from(clientes).where(inArray(clientes.id, idsDeClientes))
    const delComercio = new Set(existentes.filter((c) => c.comercioId === comercioId).map((c) => c.id))
    const ajenos = new Set(existentes.filter((c) => c.comercioId !== comercioId).map((c) => c.id))

    for (const cliente of lote.clientes) {
      if (ajenos.has(cliente.id)) {
        rechazados.push({ id: cliente.id, motivo: 'Ya existe un cliente con ese id' })
        continue
      }
      const datos = { nombre: cliente.nombre, telefono: cliente.telefono, activo: cliente.activo, editadoEn: new Date(cliente.actualizadoEn) }
      if (delComercio.has(cliente.id)) {
        await tx
          .update(clientes)
          .set({ ...datos, actualizadoEn: sql`now()` })
          .where(and(eq(clientes.id, cliente.id), eq(clientes.comercioId, comercioId), lt(clientes.editadoEn, datos.editadoEn)))
      } else {
        await tx.insert(clientes).values({ id: cliente.id, comercioId, ...datos }).onConflictDoNothing()
        delComercio.add(cliente.id)
      }
      guardados.add(cliente.id)
    }

    // Pagos: necesitan su cliente en la nube (de antes o de este mismo lote).
    const idsDePagos = lote.pagos.map((p) => p.id)
    const pagosExistentes =
      idsDePagos.length === 0
        ? []
        : await tx
            .select({ id: movimientosDeCuentaCorriente.id, comercioId: movimientosDeCuentaCorriente.comercioId })
            .from(movimientosDeCuentaCorriente)
            .where(inArray(movimientosDeCuentaCorriente.id, idsDePagos))
    const yaEstaban = new Set(pagosExistentes.filter((m) => m.comercioId === comercioId).map((m) => m.id))
    const pagosAjenos = new Set(pagosExistentes.filter((m) => m.comercioId !== comercioId).map((m) => m.id))

    const nuevos = []
    for (const p of lote.pagos) {
      if (yaEstaban.has(p.id)) guardados.add(p.id)
      else if (pagosAjenos.has(p.id)) rechazados.push({ id: p.id, motivo: 'Ya existe un movimiento con ese id' })
      else if (!delComercio.has(p.clienteId)) rechazados.push({ id: p.id, motivo: 'El cliente del pago todavía no está en la nube' })
      else nuevos.push(p)
    }
    if (nuevos.length > 0) {
      const insertados = await tx
        .insert(movimientosDeCuentaCorriente)
        .values(nuevos.map((p) => ({ ...p, comercioId, cajaId, fecha: new Date(p.fecha) })))
        .onConflictDoNothing()
        .returning({ id: movimientosDeCuentaCorriente.id })
      for (const { id } of insertados) guardados.add(id)
    }

    const orden = [...lote.clientes.map((c) => c.id), ...lote.pagos.map((p) => p.id)]
    return { guardados: orden.filter((id) => guardados.has(id)), rechazados }
  })
}

/** Los clientes y movimientos del comercio que cambiaron desde `desde` (todo, si es null), y `hasta` para la próxima vez. */
async function leerCambios(
  db: BaseDeDatos,
  comercioId: string,
  desde: Date | null
): Promise<{ clientes: Cliente[]; movimientos: MovimientoDeCuenta[]; hasta: string }> {
  const [reloj] = await db
    .select({ ahora: sql<number>`extract(epoch from now())`.mapWith(Number) })
    .from(comercios)
    .where(eq(comercios.id, comercioId))
  const hasta = new Date(reloj!.ahora * 1000 - SOLAPE_DE_SINCRONIZACION_SEGUNDOS * 1000)

  const filasDeClientes = await db
    .select({ id: clientes.id, nombre: clientes.nombre, telefono: clientes.telefono, activo: clientes.activo, editadoEn: clientes.editadoEn })
    .from(clientes)
    .where(and(eq(clientes.comercioId, comercioId), desde ? gt(clientes.actualizadoEn, desde) : undefined))
  const filasDeMovimientos = await db
    .select({
      id: movimientosDeCuentaCorriente.id,
      clienteId: movimientosDeCuentaCorriente.clienteId,
      ventaId: movimientosDeCuentaCorriente.ventaId,
      montoCentavos: movimientosDeCuentaCorriente.montoCentavos,
      medio: movimientosDeCuentaCorriente.medio,
      turnoId: movimientosDeCuentaCorriente.turnoId,
      nota: movimientosDeCuentaCorriente.nota,
      fecha: movimientosDeCuentaCorriente.fecha
    })
    .from(movimientosDeCuentaCorriente)
    .where(and(eq(movimientosDeCuentaCorriente.comercioId, comercioId), desde ? gt(movimientosDeCuentaCorriente.recibidoEn, desde) : undefined))

  return {
    clientes: filasDeClientes.map(({ editadoEn, ...c }) => ({ ...c, actualizadoEn: editadoEn.toISOString() })),
    movimientos: filasDeMovimientos.map((m) => ({ ...m, medio: m.medio as MedioDeArqueo | null, fecha: m.fecha.toISOString() })),
    hasta: hasta.toISOString()
  }
}
