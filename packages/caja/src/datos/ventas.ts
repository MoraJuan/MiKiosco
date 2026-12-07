import { anularVenta, buscarProductos, normalizarTexto, type OpcionesDeVenta, type ResultadoDeVenta, type Venta } from '@kiosco/core'
import type { Producto } from './catalogo'
import { anotarVentaEnCuenta } from './cuentas'
import type { BaseLocal } from './db'

/** Si la venta ya llegó a la nube. La subida es aparte (#7): vender nunca la espera. */
export type EstadoDeSubida = 'pendiente' | 'subida'

/** Una venta como queda guardada en la caja. */
export type VentaGuardada = Venta & { subida: EstadoDeSubida }

/** Para la lista de últimas ventas: si ya se anuló. */
export type VentaReciente = VentaGuardada & { anulada: boolean }

/** El producto activo que tiene ese código de barras, buscado por el índice de códigos. */
export async function buscarPorCodigo(db: BaseLocal, codigo: string): Promise<Producto | undefined> {
  const encontrados = await db.productos.where('codigos').equals(codigo).toArray()
  return encontrados.find((p) => p.activo)
}

/**
 * Productos activos cuyo nombre tiene todas las palabras tipeadas, los que empiezan con el texto primero.
 * Primero pide al índice por nombre los que empiezan con el texto (lo rápido); si no llegan a `limite`,
 * completa recorriendo el catálogo hasta juntarlos. Así una PC vieja no ordena miles de productos por tecla.
 */
export async function buscarPorNombre(db: BaseLocal, consulta: string, limite: number): Promise<Producto[]> {
  const texto = consulta.trim()
  const palabras = normalizarTexto(texto).split(/\s+/).filter(Boolean)
  if (palabras.length === 0) return []
  const porPrefijo = await db.productos
    .where('nombre')
    .startsWithIgnoreCase(texto)
    .filter((p) => p.activo)
    .limit(limite)
    .toArray()
  let candidatos = porPrefijo
  if (porPrefijo.length < limite) {
    const vistos = new Set(porPrefijo.map((p) => p.id))
    const resto = await db.productos
      .filter((p) => {
        if (!p.activo || vistos.has(p.id)) return false
        const nombre = normalizarTexto(p.nombre)
        return palabras.every((palabra) => nombre.includes(palabra))
      })
      .limit(limite - porPrefijo.length)
      .toArray()
    candidatos = [...porPrefijo, ...resto]
  }
  return buscarProductos(candidatos, texto).slice(0, limite)
}

/**
 * Guarda una venta cerrada, pendiente de subir. Es lo único que pasa al cobrar: no hay red de por medio. Si es
 * fiada, en la misma transacción anota la deuda en la cuenta del cliente.
 */
export async function guardarVenta(db: BaseLocal, venta: Venta): Promise<void> {
  await db.transaction('rw', [db.ventas, db.cuentas], async () => {
    await db.ventas.add({ ...venta, subida: 'pendiente' })
    await anotarVentaEnCuenta(db, venta)
  })
}

/** Las últimas `cantidad` ventas de esta caja, de la más nueva a la más vieja, con las anulaciones incluidas. */
export async function ultimasVentas(db: BaseLocal, cantidad: number): Promise<VentaReciente[]> {
  const ventas = await db.ventas.orderBy('fecha').reverse().limit(cantidad).toArray()
  const anulaciones = await db.ventas
    .where('anulaVentaId')
    .anyOf(ventas.map((v) => v.id))
    .toArray()
  const anuladas = new Set(anulaciones.map((a) => a.anulaVentaId))
  return ventas.map((v) => ({ ...v, anulada: anuladas.has(v.id) }))
}

/**
 * Anula una venta guardada: guarda una venta nueva en negativo que la nombra. Todo en una transacción,
 * así dos pedidos seguidos no la anulan dos veces.
 */
export async function anularVentaGuardada(
  db: BaseLocal,
  ventaId: string,
  opciones: OpcionesDeVenta = {}
): Promise<ResultadoDeVenta> {
  return db.transaction('rw', [db.ventas, db.cuentas], async () => {
    const venta = await db.ventas.get(ventaId)
    if (!venta) return { ok: false, error: 'No se encontró la venta.' }
    if ((await db.ventas.where('anulaVentaId').equals(ventaId).count()) > 0) {
      return { ok: false, error: 'Esa venta ya está anulada.' }
    }
    const { subida: _, ...original } = venta
    // Las ventas guardadas antes de la cuenta corriente no tienen cliente.
    const r = anularVenta({ ...original, clienteId: original.clienteId ?? null }, opciones)
    if (r.ok) await guardarVenta(db, r.venta)
    return r
  })
}
