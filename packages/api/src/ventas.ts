import { loteDeVentasSchema, movimientosDeVenta, type Venta } from '@kiosco/core'
import { and, asc, eq, gte, inArray, lt } from 'drizzle-orm'
import { Hono, type MiddlewareHandler } from 'hono'
import { z } from 'zod'
import { exigir, type CajaAutenticada, type VariablesDeCaja } from './cajas'
import { clientes, itemsDeVenta, movimientosDeCuentaCorriente, pagosDeVenta, productos, ventas } from './db/esquema'
import type { BaseDeDatos } from './db/tipos'
import { recalcularStock } from './stock'
import { validar } from './validar'

/*
 * Las ventas que suben las cajas. Solo se agregan: la API nunca edita ni borra una venta.
 * Subir es idempotente porque la clave es el UUID v7 que generó la caja: si la misma venta llega dos veces
 * (la caja no se enteró de que la primera subida salió bien), la segunda no hace nada y se confirma igual.
 */

type Middleware = MiddlewareHandler<{ Variables: VariablesDeCaja }>

/** Lo que responde la subida. La caja marca como subidas solo las `guardadas`. */
export interface ResultadoDeSubida {
  /** Las que quedaron en la nube: recién guardadas o que ya estaban de una subida anterior. */
  guardadas: string[]
  /** Las que no se pudieron guardar, con el motivo. La caja las vuelve a intentar más tarde. */
  rechazadas: { id: string; motivo: string }[]
}

const fechaIso = (campo: string) => z.iso.datetime({ offset: true, error: `\`${campo}\` tiene que ser una fecha ISO 8601` })
const consultaDeVentas = z.object({ desde: fechaIso('desde'), hasta: fechaIso('hasta') })

export function rutasDeVentas(db: BaseDeDatos, cajaAutenticada: Middleware) {
  return new Hono<{ Variables: VariablesDeCaja }>()
    .post('/ventas', cajaAutenticada, validar('json', loteDeVentasSchema), async (c) => {
      const resultado = await guardarLote(db, c.get('caja'), c.req.valid('json').ventas)
      return c.json(resultado, 200)
    })
    .get('/ventas', cajaAutenticada, exigir('verReportes'), validar('query', consultaDeVentas), async (c) => {
      const { desde, hasta } = c.req.valid('query')
      return c.json({ ventas: await leerVentas(db, c.get('caja').comercioId, new Date(desde), new Date(hasta)) }, 200)
    })
}

/**
 * Guarda un lote en una transacción, con el comercio y la caja del token (nunca los del cuerpo).
 * Una venta que ya estaba en este comercio cuenta como guardada. Se rechaza, sin frenar al resto del lote,
 * la que tiene el id de una venta de otro comercio, nombra un producto que no es del comercio, anula una
 * venta que no está en la nube (la original sube antes, así que en el próximo intento entra) o le fía a un
 * cliente que todavía no está en la nube (la caja sube los clientes antes que las ventas).
 * Una venta fiada anota la deuda en la cuenta del cliente, en la misma transacción.
 */
async function guardarLote(db: BaseDeDatos, caja: CajaAutenticada, lote: Venta[]): Promise<ResultadoDeSubida> {
  const { comercioId, cajaId } = caja
  return db.transaction(async (tx) => {
    const ids = lote.map((v) => v.id)
    const existentes = await tx
      .select({ id: ventas.id, comercioId: ventas.comercioId })
      .from(ventas)
      .where(inArray(ventas.id, ids))
    const yaEstaban = new Set(existentes.filter((v) => v.comercioId === comercioId).map((v) => v.id))
    const deOtroComercio = new Set(existentes.filter((v) => v.comercioId !== comercioId).map((v) => v.id))

    const productoIds = [...new Set(lote.flatMap((v) => v.items.map((i) => i.productoId)).filter((id) => id !== null))]
    const productosDelComercio = new Set(
      productoIds.length === 0
        ? []
        : (
            await tx
              .select({ id: productos.id })
              .from(productos)
              .where(and(eq(productos.comercioId, comercioId), inArray(productos.id, productoIds)))
          ).map((p) => p.id)
    )

    const anuladas = [...new Set(lote.map((v) => v.anulaVentaId).filter((id) => id !== null))]
    const anulablesEnLaNube = new Set(
      anuladas.length === 0
        ? []
        : (
            await tx
              .select({ id: ventas.id })
              .from(ventas)
              .where(and(eq(ventas.comercioId, comercioId), inArray(ventas.id, anuladas)))
          ).map((v) => v.id)
    )

    const clienteIds = [...new Set(lote.map((v) => v.clienteId).filter((id) => id !== null))]
    const clientesDelComercio = new Set(
      clienteIds.length === 0
        ? []
        : (
            await tx
              .select({ id: clientes.id })
              .from(clientes)
              .where(and(eq(clientes.comercioId, comercioId), inArray(clientes.id, clienteIds)))
          ).map((c) => c.id)
    )

    const rechazadas: ResultadoDeSubida['rechazadas'] = []
    const nuevas: Venta[] = []
    for (const venta of lote) {
      if (yaEstaban.has(venta.id)) continue
      const motivo = deOtroComercio.has(venta.id)
        ? 'Ya existe una venta con ese id'
        : venta.items.some((i) => i.productoId !== null && !productosDelComercio.has(i.productoId))
          ? 'La venta nombra un producto que no es de este comercio'
          : venta.anulaVentaId !== null && !anulablesEnLaNube.has(venta.anulaVentaId)
            ? 'La venta que anula todavía no está en la nube'
            : venta.clienteId !== null && !clientesDelComercio.has(venta.clienteId)
              ? 'El cliente de la venta todavía no está en la nube'
              : null
      if (motivo) {
        rechazadas.push({ id: venta.id, motivo })
        continue
      }
      nuevas.push(venta)
      // Una anulación que viene en el mismo lote que su original (la original va antes) entra junto con ella.
      anulablesEnLaNube.add(venta.id)
    }

    // `on conflict do nothing`: si otra subida de la misma venta ganó la carrera, o la venta anulada ya tiene
    // otra anulación (índice único), no se pisa nada. Sus ítems y pagos solo se guardan si la venta entró.
    const insertadas = new Set(
      nuevas.length === 0
        ? []
        : (
            await tx
              .insert(ventas)
              .values(
                nuevas.map((v) => ({
                  id: v.id,
                  comercioId,
                  cajaId,
                  fecha: new Date(v.fecha),
                  totalCentavos: v.totalCentavos,
                  vueltoCentavos: v.vueltoCentavos,
                  anulaVentaId: v.anulaVentaId,
                  clienteId: v.clienteId
                }))
              )
              .onConflictDoNothing()
              .returning({ id: ventas.id })
          ).map((v) => v.id)
    )
    const entraron = nuevas.filter((v) => insertadas.has(v.id))
    const items = entraron.flatMap((v) =>
      v.items.map((i, orden) => ({
        id: i.id,
        comercioId,
        ventaId: v.id,
        productoId: i.productoId,
        descripcion: i.descripcion,
        cantidad: i.cantidad,
        precioUnitarioCentavos: i.precioUnitarioCentavos,
        subtotalCentavos: i.subtotalCentavos,
        orden
      }))
    )
    const pagos = entraron.flatMap((v) =>
      v.pagos.map((p, orden) => ({ id: p.id, comercioId, ventaId: v.id, medio: p.medio, montoCentavos: p.montoCentavos, orden }))
    )
    if (items.length > 0) await tx.insert(itemsDeVenta).values(items)
    if (pagos.length > 0) await tx.insert(pagosDeVenta).values(pagos)
    // Lo fiado queda como deuda en la cuenta del cliente (o la baja, si es una anulación).
    const deudas = entraron.flatMap((v) => movimientosDeVenta(v))
    if (deudas.length > 0) {
      await tx
        .insert(movimientosDeCuentaCorriente)
        .values(deudas.map((m) => ({ ...m, comercioId, cajaId, fecha: new Date(m.fecha) })))
    }
    // Lo vendido baja el stock (y una anulación lo devuelve) en la misma transacción en que entra la venta.
    await recalcularStock(
      tx,
      comercioId,
      items.flatMap((i) => (i.productoId ? [i.productoId] : []))
    )

    for (const venta of nuevas) {
      if (!insertadas.has(venta.id)) rechazadas.push({ id: venta.id, motivo: 'La venta anulada ya tiene otra anulación' })
    }
    return {
      guardadas: lote.map((v) => v.id).filter((id) => yaEstaban.has(id) || insertadas.has(id)),
      rechazadas
    }
  })
}

/** Las ventas del comercio entre `desde` (incluido) y `hasta` (excluido), por fecha, como las subió la caja. */
async function leerVentas(db: BaseDeDatos, comercioId: string, desde: Date, hasta: Date): Promise<(Venta & { cajaId: string })[]> {
  const filas = await db
    .select({
      id: ventas.id,
      cajaId: ventas.cajaId,
      fecha: ventas.fecha,
      totalCentavos: ventas.totalCentavos,
      vueltoCentavos: ventas.vueltoCentavos,
      anulaVentaId: ventas.anulaVentaId,
      clienteId: ventas.clienteId
    })
    .from(ventas)
    .where(and(eq(ventas.comercioId, comercioId), gte(ventas.fecha, desde), lt(ventas.fecha, hasta)))
    .orderBy(asc(ventas.fecha), asc(ventas.id))
  if (filas.length === 0) return []

  const ids = filas.map((v) => v.id)
  const items = await db
    .select({
      ventaId: itemsDeVenta.ventaId,
      id: itemsDeVenta.id,
      productoId: itemsDeVenta.productoId,
      descripcion: itemsDeVenta.descripcion,
      cantidad: itemsDeVenta.cantidad,
      precioUnitarioCentavos: itemsDeVenta.precioUnitarioCentavos,
      subtotalCentavos: itemsDeVenta.subtotalCentavos
    })
    .from(itemsDeVenta)
    .where(and(eq(itemsDeVenta.comercioId, comercioId), inArray(itemsDeVenta.ventaId, ids)))
    .orderBy(asc(itemsDeVenta.orden))
  const pagos = await db
    .select({
      ventaId: pagosDeVenta.ventaId,
      id: pagosDeVenta.id,
      medio: pagosDeVenta.medio,
      montoCentavos: pagosDeVenta.montoCentavos
    })
    .from(pagosDeVenta)
    .where(and(eq(pagosDeVenta.comercioId, comercioId), inArray(pagosDeVenta.ventaId, ids)))
    .orderBy(asc(pagosDeVenta.orden))

  const porVenta = <T extends { ventaId: string }>(filas: T[]) => {
    const mapa = new Map<string, Omit<T, 'ventaId'>[]>()
    for (const { ventaId, ...resto } of filas) {
      const lista = mapa.get(ventaId)
      if (lista) lista.push(resto)
      else mapa.set(ventaId, [resto])
    }
    return mapa
  }
  const itemsPorVenta = porVenta(items)
  const pagosPorVenta = porVenta(pagos)
  return filas.map((v) => ({
    id: v.id,
    cajaId: v.cajaId,
    fecha: v.fecha.toISOString(),
    totalCentavos: v.totalCentavos,
    vueltoCentavos: v.vueltoCentavos,
    anulaVentaId: v.anulaVentaId,
    clienteId: v.clienteId,
    items: itemsPorVenta.get(v.id) ?? [],
    pagos: pagosPorVenta.get(v.id) ?? []
  }))
}
