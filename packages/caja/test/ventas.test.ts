import 'fake-indexeddb/auto'
import { agregarAlCarrito, carritoVacio, cerrarVenta, iniciarCobro, registrarPago, type Venta } from '@kiosco/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Producto } from '../src/datos/catalogo'
import { crearBaseLocal, type BaseLocal } from '../src/datos/db'
import { anularVentaGuardada, buscarPorCodigo, buscarPorNombre, guardarVenta, ultimasVentas } from '../src/datos/ventas'

const producto = (id: string, nombre: string, codigos: string[], cambios: Partial<Producto> = {}): Producto => ({
  id,
  nombre,
  codigos,
  rubroId: null,
  proveedorId: null,
  costoCentavos: null,
  margenPorcentaje: null,
  precioCentavos: 150000,
  stock: null,
  stockMinimo: null,
  accesoDirecto: false,
  activo: true,
  actualizadoEn: '2026-12-03T10:00:00.000Z',
  ...cambios
})

const coca = producto('coca', 'Coca-Cola 500 ml', ['7790895000997', '7790895000998'])

/** Una venta de `cantidad` Coca pagada justo en efectivo, cerrada en el minuto `minuto`. */
function ventaDeCoca(minuto: number, cantidad = 1): Venta {
  const carrito = agregarAlCarrito(carritoVacio, coca, cantidad)
  const cobro = registrarPago(iniciarCobro(coca.precioCentavos * cantidad), 'efectivo')
  if (!cobro.ok) throw new Error(cobro.error)
  const r = cerrarVenta(carrito, cobro.cobro, { ahora: Date.UTC(2026, 11, 3, 13, minuto) })
  if (!r.ok) throw new Error(r.error)
  return r.venta
}

describe('ventas en la base local', () => {
  let db: BaseLocal
  let n = 0
  beforeEach(() => {
    db = crearBaseLocal(`ventas-${n++}`)
  })
  afterEach(async () => {
    await db.delete()
  })

  it('encuentra un producto por cualquiera de sus códigos', async () => {
    await db.productos.bulkPut([coca, producto('alfajor', 'Alfajor', ['123'])])
    expect((await buscarPorCodigo(db, '7790895000998'))?.id).toBe('coca')
    expect(await buscarPorCodigo(db, '999')).toBeUndefined()
  })

  it('busca por nombre: primero los que empiezan con lo tipeado, después los que lo tienen en el medio', async () => {
    await db.productos.bulkPut([
      coca,
      producto('fanta', 'Fanta naranja 500 ml', ['1']),
      producto('coquito', 'Cocosette', ['2']),
      producto('vieja', 'Coca-Cola 1 l', ['3'], { activo: false }),
      producto('jugo', 'Jugo Cepita naranja', ['4'])
    ])
    expect((await buscarPorNombre(db, 'coc', 10)).map((p) => p.id)).toEqual(['coca', 'coquito'])
    expect((await buscarPorNombre(db, 'naranja', 10)).map((p) => p.id)).toEqual(['fanta', 'jugo'])
    expect((await buscarPorNombre(db, 'NARANJA 500', 10)).map((p) => p.id)).toEqual(['fanta'])
    expect(await buscarPorNombre(db, 'naranja', 1)).toHaveLength(1)
  })

  it('un producto dado de baja no se vende', async () => {
    await db.productos.put({ ...coca, activo: false })
    expect(await buscarPorCodigo(db, '7790895000997')).toBeUndefined()
  })

  it('guarda la venta pendiente de subir y la muestra primero entre las últimas', async () => {
    const primera = ventaDeCoca(10)
    const segunda = ventaDeCoca(20, 2)
    await guardarVenta(db, primera)
    await guardarVenta(db, segunda)
    const ultimas = await ultimasVentas(db, 10)
    expect(ultimas.map((v) => [v.id, v.subida, v.anulada])).toEqual([
      [segunda.id, 'pendiente', false],
      [primera.id, 'pendiente', false]
    ])
    expect(ultimas[0]).toMatchObject({ totalCentavos: 300000, items: [{ cantidad: 2 }] })
  })

  it('anular guarda una venta nueva en negativo y marca la original como anulada', async () => {
    const venta = ventaDeCoca(10)
    await guardarVenta(db, venta)
    const r = await anularVentaGuardada(db, venta.id, { ahora: Date.UTC(2026, 11, 3, 13, 30) })
    expect(r.ok).toBe(true)
    const ultimas = await ultimasVentas(db, 10)
    expect(ultimas.map((v) => [v.totalCentavos, v.anulaVentaId, v.anulada, v.subida])).toEqual([
      [-150000, venta.id, false, 'pendiente'],
      [150000, null, true, 'pendiente']
    ])
  })

  it('una venta no se anula dos veces', async () => {
    const venta = ventaDeCoca(10)
    await guardarVenta(db, venta)
    await anularVentaGuardada(db, venta.id)
    const r = await anularVentaGuardada(db, venta.id)
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/ya está anulada/i) })
    expect(await db.ventas.count()).toBe(2)
  })

  it('muestra solo las últimas que se piden', async () => {
    for (const minuto of [1, 2, 3, 4]) await guardarVenta(db, ventaDeCoca(minuto))
    const ultimas = await ultimasVentas(db, 2)
    expect(ultimas.map((v) => v.fecha)).toEqual(['2026-12-03T13:04:00.000Z', '2026-12-03T13:03:00.000Z'])
  })
})
