import {
  cargaDeMercaderiaSchema,
  textoACentavos,
  uuidV7,
  type CargaDeMercaderia,
  type TipoDeMovimientoDeStock
} from '@kiosco/core'

/** Un producto en la carga, como se ve y se tipea en la pantalla. */
export interface RenglonDeCarga {
  /** El id del movimiento: se genera al agregar, así reintentar el guardado no suma dos veces. */
  id: string
  productoId: string
  nombre: string
  /** Lo que hay según la caja, para mostrar al lado. */
  stockActual: number | null
  cantidad: string
  /** El costo nuevo por unidad; vacío deja el que tiene. */
  costo: string
}

/**
 * Agrega unidades de un producto: si ya estaba, le suma (escanear dos veces es contar dos); si no, lo agrega
 * arriba de todo, que es donde mira quien escanea. Los renglones `enVuelo` (se están guardando) no se tocan:
 * lo escaneado mientras tanto va en un renglón nuevo.
 */
export function agregarRenglon(
  renglones: readonly RenglonDeCarga[],
  producto: { id: string; nombre: string; stock: number | null },
  cantidad: number,
  ahora = Date.now(),
  enVuelo: ReadonlySet<string> = new Set()
): RenglonDeCarga[] {
  const existente = renglones.find((r) => r.productoId === producto.id && !enVuelo.has(r.id))
  if (existente) {
    const actual = Number(existente.cantidad)
    const suma = Number.isInteger(actual) ? actual + cantidad : cantidad
    return [{ ...existente, cantidad: String(suma) }, ...renglones.filter((r) => r !== existente)]
  }
  return [
    {
      id: uuidV7(ahora),
      productoId: producto.id,
      nombre: producto.nombre,
      stockActual: producto.stock,
      cantidad: String(cantidad),
      costo: ''
    },
    ...renglones
  ]
}

export type LecturaDeCarga = { ok: true; carga: CargaDeMercaderia } | { ok: false; error: string }

/** Convierte lo tipeado en la carga que espera la API, o dice qué está mal (nombrando el producto). */
export function armarCarga(tipo: TipoDeMovimientoDeStock, renglones: readonly RenglonDeCarga[], ahora = Date.now()): LecturaDeCarga {
  if (renglones.length === 0) return { ok: false, error: 'Escaneá al menos un producto.' }
  const armados: CargaDeMercaderia['renglones'] = []
  for (const r of renglones) {
    const texto = r.cantidad.trim()
    if (!/^\d+$/.test(texto)) return { ok: false, error: `Revisá la cantidad de «${r.nombre}»: tiene que ser un número entero.` }
    const cantidad = Number(texto)
    if (tipo === 'ingreso' && cantidad === 0) return { ok: false, error: `«${r.nombre}» tiene 0 unidades: quitalo o poné cuántas llegaron.` }
    let costoCentavos: number | undefined
    if (tipo === 'ingreso' && r.costo.trim() !== '') {
      const costo = textoACentavos(r.costo)
      if (costo === null) return { ok: false, error: `Revisá el costo de «${r.nombre}»: en pesos, por ejemplo 900 o 914,50.` }
      costoCentavos = costo
    }
    armados.push({ id: r.id, productoId: r.productoId, cantidad, ...(costoCentavos === undefined ? {} : { costoCentavos }) })
  }
  const resultado = cargaDeMercaderiaSchema.safeParse({ tipo, fecha: new Date(ahora).toISOString(), renglones: armados })
  if (!resultado.success) return { ok: false, error: resultado.error.issues[0]?.message ?? 'Revisá la carga.' }
  return { ok: true, carga: resultado.data }
}
