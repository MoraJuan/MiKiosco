import { describe, expect, it } from 'vitest'
import { agregarAlCarrito, carritoVacio, type Carrito } from '../src/carrito'
import { iniciarCobro, registrarPago, type Cobro, type MedioDePago } from '../src/cobro'
import { anularVenta, cerrarVenta, type Venta } from '../src/venta'

const coca = { id: 'coca', nombre: 'Coca-Cola 500 ml', precioCentavos: 150000 }
const alfajor = { id: 'alfajor', nombre: 'Alfajor triple', precioCentavos: 80050 }

/** 2 Coca y 1 alfajor: $ 3.800,50. */
const carrito: Carrito = agregarAlCarrito(agregarAlCarrito(agregarAlCarrito(carritoVacio, coca), alfajor), coca)

const AHORA = Date.UTC(2026, 11, 3, 13, 45, 0)

function cobrar(total: number, ...pagos: [MedioDePago, number?][]): Cobro {
  return pagos.reduce((cobro, [medio, monto]) => {
    const r = registrarPago(cobro, medio, monto)
    if (!r.ok) throw new Error(r.error)
    return r.cobro
  }, iniciarCobro(total))
}

function cerrada(c: Carrito, cobro: Cobro, ahora = AHORA): Venta {
  const r = cerrarVenta(c, cobro, { ahora })
  if (!r.ok) throw new Error(r.error)
  return r.venta
}

describe('cerrarVenta', () => {
  it('arma la venta lista para guardar: id de la caja, fecha, ítems con su precio y el efectivo sin el vuelto', () => {
    const venta = cerrada(carrito, cobrar(380050, ['efectivo', 500000]))
    expect(venta).toMatchObject({
      fecha: '2026-12-03T13:45:00.000Z',
      totalCentavos: 380050,
      vueltoCentavos: 119950,
      anulaVentaId: null,
      items: [
        { productoId: 'coca', descripcion: 'Coca-Cola 500 ml', cantidad: 2, precioUnitarioCentavos: 150000, subtotalCentavos: 300000 },
        { productoId: 'alfajor', descripcion: 'Alfajor triple', cantidad: 1, precioUnitarioCentavos: 80050, subtotalCentavos: 80050 }
      ],
      pagos: [{ medio: 'efectivo', montoCentavos: 380050 }]
    })
  })

  it('el id es un UUID v7 con el momento de la venta, y cada ítem y pago tiene el suyo', () => {
    const venta = cerrada(carrito, cobrar(380050, ['efectivo']))
    expect(venta.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    // Los primeros 48 bits del UUID v7 son el milisegundo: 2026-12-03T13:45:00Z = 1796305500000 = 0x01a23c26b760.
    expect(venta.id.replace('-', '').slice(0, 12)).toBe('01a23c26b760')
    const ids = [venta.id, ...venta.items.map((i) => i.id), ...venta.pagos.map((p) => p.id)]
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('con varios medios, los pagos guardados suman el total', () => {
    const venta = cerrada(carrito, cobrar(380050, ['debito', 300000], ['efectivo', 100000]))
    expect(venta.pagos.map((p) => [p.medio, p.montoCentavos])).toEqual([
      ['debito', 300000],
      ['efectivo', 80050]
    ])
    expect(venta.vueltoCentavos).toBe(19950)
  })

  it('no se puede cerrar un carrito vacío', () => {
    const r = cerrarVenta(carritoVacio, iniciarCobro(0), { ahora: AHORA })
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/no hay productos/i) })
  })

  it('no se puede cerrar si los pagos no cubren el total', () => {
    const r = cerrarVenta(carrito, cobrar(380050, ['debito', 300000]), { ahora: AHORA })
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/falta/i) })
  })

  it('no se puede cerrar con un cobro de otro total (el carrito cambió mientras se cobraba)', () => {
    const r = cerrarVenta(carrito, cobrar(150000, ['efectivo']), { ahora: AHORA })
    expect(r.ok).toBe(false)
  })

  it('la venta no se puede modificar después de cerrada', () => {
    const venta = cerrada(carrito, cobrar(380050, ['efectivo']))
    expect(Object.isFrozen(venta)).toBe(true)
    expect(Object.isFrozen(venta.items)).toBe(true)
    expect(Object.isFrozen(venta.items[0])).toBe(true)
    expect(Object.isFrozen(venta.pagos[0])).toBe(true)
  })
})

describe('anularVenta', () => {
  const original = cerrada(carrito, cobrar(380050, ['debito', 300000], ['efectivo', 100000]))
  const MAS_TARDE = AHORA + 10 * 60 * 1000

  it('es una venta nueva en negativo que apunta a la anulada', () => {
    const r = anularVenta(original, { ahora: MAS_TARDE })
    if (!r.ok) throw new Error(r.error)
    const anulacion = r.venta
    expect(anulacion).toMatchObject({
      fecha: '2026-12-03T13:55:00.000Z',
      totalCentavos: -380050,
      vueltoCentavos: 0,
      anulaVentaId: original.id,
      items: [
        { productoId: 'coca', cantidad: -2, precioUnitarioCentavos: 150000, subtotalCentavos: -300000 },
        { productoId: 'alfajor', cantidad: -1, precioUnitarioCentavos: 80050, subtotalCentavos: -80050 }
      ],
      pagos: [
        { medio: 'debito', montoCentavos: -300000 },
        { medio: 'efectivo', montoCentavos: -80050 }
      ]
    })
    expect(anulacion.id).not.toBe(original.id)
    expect(anulacion.id > original.id).toBe(true)
    expect(Object.isFrozen(anulacion)).toBe(true)
  })

  it('la anulada queda como estaba', () => {
    anularVenta(original, { ahora: MAS_TARDE })
    expect(original.totalCentavos).toBe(380050)
    expect(original.anulaVentaId).toBeNull()
  })

  it('una anulación no se puede anular', () => {
    const r = anularVenta(original, { ahora: MAS_TARDE })
    if (!r.ok) throw new Error(r.error)
    expect(anularVenta(r.venta, { ahora: MAS_TARDE + 1000 }).ok).toBe(false)
  })
})
