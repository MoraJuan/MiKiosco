import { actualizacionDePreciosSchema, aplicarCambiosDePrecio } from '@kiosco/core'
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm'
import { Hono, type MiddlewareHandler } from 'hono'
import { z } from 'zod'
import { exigir, type VariablesDeCaja } from './cajas'
import {
  actualizacionesDePrecios,
  cambiosDePrecio,
  codigosDeBarra,
  productos,
  proveedores,
  rubros,
  usuarios
} from './db/esquema'
import type { BaseDeDatos } from './db/tipos'
import { validar } from './validar'

/*
 * Actualización masiva de precios, solo para el dueño. La caja calcula la vista previa (aumento por porcentaje o
 * lista de un proveedor) y manda los precios finales; acá se aplican todos juntos o ninguno, y queda el historial
 * de qué cambió cada actualización. Los productos tocados cambian `actualizado_en`, así las cajas los bajan al
 * sincronizar.
 */

type Middleware = MiddlewareHandler<{ Variables: VariablesDeCaja }>

/** Cuántos productos se actualizan por sentencia: así mil productos son dos idas a la base, no mil. */
const POR_LOTE = 500

class ErrorDeCarga extends Error {
  constructor(
    mensaje: string,
    readonly status: 400 | 409
  ) {
    super(mensaje)
  }
}

function enLotes<T>(lista: readonly T[], tamano = POR_LOTE): T[][] {
  const lotes: T[][] = []
  for (let i = 0; i < lista.length; i += tamano) lotes.push(lista.slice(i, i + tamano))
  return lotes
}

export function rutasDePrecios(db: BaseDeDatos, cajaAutenticada: Middleware) {
  const soloQuienPuede = exigir('actualizarPrecios')

  /** Los productos del comercio con esos ids. Si falta alguno, la vista previa quedó vieja (o es de otro comercio). */
  async function preciosAnteriores(comercioId: string, ids: string[]) {
    const anteriores = new Map<string, { costoCentavos: number | null; precioCentavos: number }>()
    for (const lote of enLotes(ids)) {
      const filas = await db
        .select({ id: productos.id, costoCentavos: productos.costoCentavos, precioCentavos: productos.precioCentavos })
        .from(productos)
        .where(and(eq(productos.comercioId, comercioId), inArray(productos.id, lote)))
      for (const { id, ...precio } of filas) anteriores.set(id, precio)
    }
    if (anteriores.size !== ids.length) {
      throw new ErrorDeCarga('Hay productos que ya no están en el catálogo. Volvé a armar la vista previa.', 400)
    }
    return anteriores
  }

  /** Los códigos de los productos nuevos no pueden repetirse entre ellos ni estar ya en el comercio. */
  async function verificarCodigosNuevos(comercioId: string, codigos: string[]) {
    const repetido = codigos.find((c, i) => codigos.indexOf(c) !== i)
    if (repetido) throw new ErrorDeCarga(`El código ${repetido} está dos veces entre los productos nuevos`, 409)
    for (const lote of enLotes(codigos)) {
      const [ocupado] = await db
        .select({ codigo: codigosDeBarra.codigo, nombre: productos.nombre })
        .from(codigosDeBarra)
        .innerJoin(productos, eq(productos.id, codigosDeBarra.productoId))
        .where(and(eq(codigosDeBarra.comercioId, comercioId), inArray(codigosDeBarra.codigo, lote)))
        .limit(1)
      if (ocupado) throw new ErrorDeCarga(`El código ${ocupado.codigo} ya es de «${ocupado.nombre}»`, 409)
    }
  }

  /** Los rubros y proveedores de los productos nuevos tienen que ser del comercio. */
  async function verificarReferencias(comercioId: string, rubroIds: string[], proveedorIds: string[]) {
    const unicos = (ids: string[]) => [...new Set(ids)]
    if (rubroIds.length > 0) {
      const ids = unicos(rubroIds)
      const [{ n }] = (await db
        .select({ n: count() })
        .from(rubros)
        .where(and(eq(rubros.comercioId, comercioId), inArray(rubros.id, ids)))) as [{ n: number }]
      if (n !== ids.length) throw new ErrorDeCarga('Un rubro elegido no existe', 400)
    }
    if (proveedorIds.length > 0) {
      const ids = unicos(proveedorIds)
      const [{ n }] = (await db
        .select({ n: count() })
        .from(proveedores)
        .where(and(eq(proveedores.comercioId, comercioId), inArray(proveedores.id, ids)))) as [{ n: number }]
      if (n !== ids.length) throw new ErrorDeCarga('El proveedor elegido no existe', 400)
    }
  }

  return (
    new Hono<{ Variables: VariablesDeCaja }>()
      .onError((error, c) => {
        if (error instanceof ErrorDeCarga) return c.json({ error: error.message }, error.status)
        console.error(error)
        return c.json({ error: 'Error interno del servidor' }, 500)
      })

      /**
       * Aplica una actualización: los precios finales de cada producto y, si vienen, productos nuevos (de una lista
       * de proveedor). Todo o nada. Responde el id de la actualización en el historial.
       */
      .post(
        '/precios/actualizaciones',
        cajaAutenticada,
        soloQuienPuede,
        validar('json', actualizacionDePreciosSchema),
        async (c) => {
          const { comercioId } = c.get('caja')
          const usuario = c.get('usuario')!
          const { descripcion, cambios, nuevos } = c.req.valid('json')

          const anteriores = await preciosAnteriores(
            comercioId,
            cambios.map((cambio) => cambio.productoId)
          )
          await verificarCodigosNuevos(
            comercioId,
            nuevos.flatMap((n) => n.codigos)
          )
          await verificarReferencias(
            comercioId,
            nuevos.flatMap((n) => (n.rubroId ? [n.rubroId] : [])),
            nuevos.flatMap((n) => (n.proveedorId ? [n.proveedorId] : []))
          )
          const nuevosConPrecio = nuevos.map(({ codigos, costoCentavos, margenPorcentaje, precioCentavos, ...resto }) => ({
            codigos,
            fila: { ...resto, ...aplicarCambiosDePrecio(null, { costoCentavos, margenPorcentaje, precioCentavos }), comercioId }
          }))

          const id = await db.transaction(async (tx) => {
            const [actualizacion] = await tx
              .insert(actualizacionesDePrecios)
              .values({ comercioId, usuarioId: usuario.id, descripcion })
              .returning({ id: actualizacionesDePrecios.id })
            const actualizacionId = actualizacion!.id

            for (const lote of enLotes(cambios)) {
              const valores = sql.join(
                lote.map(
                  (p) =>
                    sql`(${p.productoId}::uuid, ${p.costoCentavos}::bigint, ${p.margenPorcentaje}::numeric, ${p.precioCentavos}::bigint)`
                ),
                sql`, `
              )
              await tx.execute(sql`
                update ${productos}
                set costo_centavos = v.costo, margen_porcentaje = v.margen, precio_centavos = v.precio, actualizado_en = now()
                from (values ${valores}) as v(id, costo, margen, precio)
                where ${productos.id} = v.id and ${productos.comercioId} = ${comercioId}
              `)
            }

            const historial: (typeof cambiosDePrecio.$inferInsert)[] = cambios.map((p) => {
              const antes = anteriores.get(p.productoId)!
              return {
                comercioId,
                actualizacionId,
                productoId: p.productoId,
                costoAntesCentavos: antes.costoCentavos,
                precioAntesCentavos: antes.precioCentavos,
                costoDespuesCentavos: p.costoCentavos,
                precioDespuesCentavos: p.precioCentavos
              }
            })

            for (const lote of enLotes(nuevosConPrecio)) {
              const creados = await tx
                .insert(productos)
                .values(lote.map((n) => n.fila))
                .returning({ id: productos.id })
              const codigos = lote.flatMap((n, i) => n.codigos.map((codigo) => ({ comercioId, codigo, productoId: creados[i]!.id })))
              if (codigos.length > 0) await tx.insert(codigosDeBarra).values(codigos)
              lote.forEach((n, i) =>
                historial.push({
                  comercioId,
                  actualizacionId,
                  productoId: creados[i]!.id,
                  costoDespuesCentavos: n.fila.costoCentavos,
                  precioDespuesCentavos: n.fila.precioCentavos,
                  nuevo: true
                })
              )
            }

            for (const lote of enLotes(historial, 1000)) await tx.insert(cambiosDePrecio).values(lote)
            return actualizacionId
          })

          return c.json({ id, actualizados: cambios.length, creados: nuevos.length }, 201)
        }
      )

      /** Las últimas actualizaciones del comercio, de la más nueva a la más vieja. */
      .get('/precios/actualizaciones', cajaAutenticada, soloQuienPuede, async (c) => {
        const { comercioId } = c.get('caja')
        const filas = await db
          .select({
            id: actualizacionesDePrecios.id,
            descripcion: actualizacionesDePrecios.descripcion,
            fecha: actualizacionesDePrecios.fecha,
            usuario: usuarios.nombre,
            productos: sql<number>`(select count(*) from ${cambiosDePrecio} where ${cambiosDePrecio.actualizacionId} = ${actualizacionesDePrecios.id})`.mapWith(
              Number
            )
          })
          .from(actualizacionesDePrecios)
          .innerJoin(usuarios, eq(usuarios.id, actualizacionesDePrecios.usuarioId))
          .where(eq(actualizacionesDePrecios.comercioId, comercioId))
          .orderBy(desc(actualizacionesDePrecios.fecha))
          .limit(100)
        return c.json({ actualizaciones: filas.map((f) => ({ ...f, fecha: f.fecha.toISOString() })) }, 200)
      })

      /** Qué cambió una actualización: cada producto con su costo y precio de antes y de después. */
      .get('/precios/actualizaciones/:id', cajaAutenticada, soloQuienPuede, async (c) => {
        const { comercioId } = c.get('caja')
        const id = c.req.param('id')
        const noEncontrada = () => c.json({ error: 'Actualización no encontrada' }, 404)
        if (!z.uuid().safeParse(id).success) return noEncontrada()
        const [actualizacion] = await db
          .select({
            id: actualizacionesDePrecios.id,
            descripcion: actualizacionesDePrecios.descripcion,
            fecha: actualizacionesDePrecios.fecha,
            usuario: usuarios.nombre
          })
          .from(actualizacionesDePrecios)
          .innerJoin(usuarios, eq(usuarios.id, actualizacionesDePrecios.usuarioId))
          .where(and(eq(actualizacionesDePrecios.comercioId, comercioId), eq(actualizacionesDePrecios.id, id)))
        if (!actualizacion) return noEncontrada()
        const cambios = await db
          .select({
            productoId: cambiosDePrecio.productoId,
            nombre: productos.nombre,
            nuevo: cambiosDePrecio.nuevo,
            costoAntesCentavos: cambiosDePrecio.costoAntesCentavos,
            precioAntesCentavos: cambiosDePrecio.precioAntesCentavos,
            costoDespuesCentavos: cambiosDePrecio.costoDespuesCentavos,
            precioDespuesCentavos: cambiosDePrecio.precioDespuesCentavos
          })
          .from(cambiosDePrecio)
          .innerJoin(productos, eq(productos.id, cambiosDePrecio.productoId))
          .where(and(eq(cambiosDePrecio.comercioId, comercioId), eq(cambiosDePrecio.actualizacionId, id)))
          .orderBy(productos.nombre)
        return c.json({ ...actualizacion, fecha: actualizacion.fecha.toISOString(), cambios }, 200)
      })
  )
}
