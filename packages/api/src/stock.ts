import { aplicarCambiosDePrecio, cargaDeMercaderiaSchema, puede } from '@kiosco/core'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { Hono, type MiddlewareHandler } from 'hono'
import { exigirSesion, type VariablesDeCaja } from './cajas'
import { movimientosDeStock, productos } from './db/esquema'
import type { BaseDeDatos } from './db/tipos'
import { validar } from './validar'

/*
 * El stock. La nube es la fuente de verdad: el stock de cada producto se recalcula entero (último conteo, más
 * ingresos, menos ventas después de él; ver `calcularStock` en core) cada vez que llega una carga de mercadería o
 * una venta que lo nombra. Como cuenta por la fecha de cada venta, no importa en qué orden suban las cajas.
 */

type Middleware = MiddlewareHandler<{ Variables: VariablesDeCaja }>

/** Productos por sentencia al recalcular. */
const POR_LOTE = 500

/** Una transacción o la base: lo que tiene `execute`. */
type Ejecutor = Pick<BaseDeDatos, 'execute'>

/**
 * Recalcula el stock de esos productos del comercio con sus movimientos y sus ventas, y les cambia
 * `actualizado_en` para que las cajas lo bajen. Es la misma cuenta que `calcularStock`, en SQL.
 */
export async function recalcularStock(db: Ejecutor, comercioId: string, productoIds: readonly string[]): Promise<void> {
  const ids = [...new Set(productoIds)]
  for (let i = 0; i < ids.length; i += POR_LOTE) {
    const lote = sql.join(
      ids.slice(i, i + POR_LOTE).map((id) => sql`${id}::uuid`),
      sql`, `
    )
    await db.execute(sql`
      update productos p
      set stock = calculo.stock, actualizado_en = now()
      from (
        select p2.id,
          case when conteo.fecha is null and primero.fecha is null then null
          else coalesce(conteo.cantidad, 0)
            + (select coalesce(sum(m.cantidad), 0) from movimientos_de_stock m
               where m.producto_id = p2.id and m.tipo = 'ingreso'
                 and (conteo.fecha is null or m.fecha > conteo.fecha))
            - (select coalesce(sum(i.cantidad), 0) from items_de_venta i join ventas v on v.id = i.venta_id
               where i.producto_id = p2.id
                 and (case when conteo.fecha is null then v.fecha >= primero.fecha else v.fecha > conteo.fecha end))
          end as stock
        from productos p2
        left join lateral (
          select m.cantidad, m.fecha from movimientos_de_stock m
          where m.producto_id = p2.id and m.tipo = 'conteo'
          order by m.fecha desc limit 1
        ) conteo on true
        left join lateral (
          select min(m.fecha) as fecha from movimientos_de_stock m where m.producto_id = p2.id
        ) primero on true
        where p2.comercio_id = ${comercioId} and p2.id in (${lote})
      ) calculo
      where p.id = calculo.id and p.stock is distinct from calculo.stock
    `)
  }
}

export function rutasDeStock(db: BaseDeDatos, cajaAutenticada: Middleware) {
  return new Hono<{ Variables: VariablesDeCaja }>().post(
    '/stock/cargas',
    cajaAutenticada,
    exigirSesion,
    validar('json', cargaDeMercaderiaSchema),
    /**
     * Una carga de mercadería: un ingreso (suma lo que llegó, y puede actualizar el costo) o un conteo (lo que hay).
     * Todo o nada. Un renglón que ya estaba (la caja la mandó dos veces) no vuelve a contar.
     */
    async (c) => {
      const { comercioId } = c.get('caja')
      const usuario = c.get('usuario')!
      const { tipo, fecha, renglones } = c.req.valid('json')
      const conCosto = renglones.filter((r) => r.costoCentavos !== undefined)
      if (conCosto.length > 0 && !puede(usuario.rol, 'verCostos')) {
        return c.json({ error: 'Tu usuario no puede cargar costos.' }, 403)
      }

      const ids = renglones.map((r) => r.productoId)
      const delComercio = await db
        .select({
          id: productos.id,
          costoCentavos: productos.costoCentavos,
          margenPorcentaje: productos.margenPorcentaje,
          precioCentavos: productos.precioCentavos
        })
        .from(productos)
        .where(and(eq(productos.comercioId, comercioId), inArray(productos.id, ids)))
      if (delComercio.length !== ids.length) {
        return c.json({ error: 'Hay productos que no están en el catálogo. Volvé a cargarlos.' }, 400)
      }
      const anteriores = new Map(delComercio.map(({ id, ...precio }) => [id, precio]))

      await db.transaction(async (tx) => {
        await tx
          .insert(movimientosDeStock)
          .values(
            renglones.map((r) => ({
              id: r.id,
              comercioId,
              productoId: r.productoId,
              tipo,
              cantidad: r.cantidad,
              fecha: new Date(fecha),
              usuarioId: usuario.id
            }))
          )
          .onConflictDoNothing()
        // El costo nuevo recalcula el precio si el producto tiene margen, como al editarlo.
        for (const r of conCosto) {
          const precio = aplicarCambiosDePrecio(anteriores.get(r.productoId)!, { costoCentavos: r.costoCentavos })
          await tx
            .update(productos)
            .set({ ...precio, actualizadoEn: sql`now()` })
            .where(and(eq(productos.comercioId, comercioId), eq(productos.id, r.productoId)))
        }
        await recalcularStock(tx, comercioId, ids)
      })

      const stocks = await db
        .select({ id: productos.id, stock: productos.stock })
        .from(productos)
        .where(and(eq(productos.comercioId, comercioId), inArray(productos.id, ids)))
      return c.json({ productos: stocks }, 201)
    }
  )
}
