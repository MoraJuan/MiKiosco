import 'fake-indexeddb/auto'
import { carritoVacio } from '@kiosco/core'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Producto } from '../src/datos/catalogo'
import { db } from '../src/datos/db'
import { ultimasVentas } from '../src/datos/ventas'
import { elegirMedio, empezarCobro, pagar, procesarLinea, quitarElegido, useVenta } from '../src/estado/venta'

const producto = (id: string, nombre: string, codigo: string, precioCentavos: number): Producto => ({
  id,
  nombre,
  codigos: [codigo],
  rubroId: null,
  proveedorId: null,
  costoCentavos: null,
  margenPorcentaje: null,
  precioCentavos,
  stock: null,
  stockMinimo: null,
  accesoDirecto: false,
  activo: true,
  actualizadoEn: '2026-12-03T10:00:00.000Z'
})

describe('la venta en la caja (store)', () => {
  beforeEach(async () => {
    await db.ventas.clear()
    await db.productos.clear()
    await db.productos.bulkPut([
      producto('coca', 'Coca-Cola 500 ml', '779001', 150000),
      producto('alfajor', 'Alfajor triple', '779002', 80050),
      producto('agua', 'Agua 1,5 l', '779003', 120000)
    ])
    useVenta.setState({ carrito: carritoVacio, elegido: 0, cobro: null, medio: 'efectivo', aviso: null, ultima: null })
  })

  it('tres productos escaneados, Enter para cobrar y el efectivo recibido: la venta queda guardada pendiente de subir', async () => {
    void procesarLinea('779001', undefined)
    void procesarLinea('779002', undefined)
    void procesarLinea('779003', undefined)
    await procesarLinea('', undefined)
    expect(useVenta.getState().cobro?.totalCentavos).toBe(350050)

    await pagar(500000)

    expect(useVenta.getState()).toMatchObject({ carrito: carritoVacio, cobro: null, ultima: { vueltoCentavos: 149950 } })
    const [venta] = await ultimasVentas(db, 1)
    expect(venta).toMatchObject({ totalCentavos: 350050, subida: 'pendiente', pagos: [{ medio: 'efectivo', montoCentavos: 350050 }] })
    expect(venta?.items.map((i) => i.productoId)).toEqual(['coca', 'alfajor', 'agua'])
  })

  it('Enter, Enter, Enter seguidos: el último llega al campo antes que el cobro tome el foco y paga justo igual', async () => {
    void procesarLinea('779001', undefined)
    void procesarLinea('', undefined)
    await procesarLinea('', undefined)

    expect(useVenta.getState()).toMatchObject({ carrito: carritoVacio, cobro: null, ultima: { vueltoCentavos: 0 } })
    const [venta] = await ultimasVentas(db, 1)
    expect(venta).toMatchObject({ totalCentavos: 150000, pagos: [{ medio: 'efectivo', montoCentavos: 150000 }] })
  })

  it('Supr apretado enseguida después de escanear quita el producto recién escaneado', async () => {
    void procesarLinea('779001', undefined)
    void procesarLinea('779002', undefined)
    await quitarElegido()
    expect(useVenta.getState().carrito.items.map((i) => i.productoId)).toEqual(['coca'])
  })

  it('un código que no existe avisa y no frena la venta', async () => {
    await procesarLinea('000', undefined)
    expect(useVenta.getState().aviso).toEqual({ tipo: 'error', texto: expect.stringContaining('000') })
    await procesarLinea('779001', undefined)
    expect(useVenta.getState()).toMatchObject({ aviso: null, carrito: { items: [{ productoId: 'coca' }] } })
  })

  it('con dos medios: parte con débito, el resto en efectivo', async () => {
    await procesarLinea('779001', undefined)
    await empezarCobro()
    elegirMedio('debito')
    await pagar(100000)
    expect(useVenta.getState()).toMatchObject({ medio: 'efectivo', cobro: { pagos: [{ medio: 'debito' }] } })
    await pagar()
    const [venta] = await ultimasVentas(db, 1)
    expect(venta?.pagos.map((p) => [p.medio, p.montoCentavos])).toEqual([
      ['debito', 100000],
      ['efectivo', 50000]
    ])
  })
})
