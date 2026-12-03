import { describe, expect, it } from 'vitest'
import { agregarAlCarrito, carritoVacio } from '../src/carrito'
import { iniciarCobro, registrarPago } from '../src/cobro'
import { anularVenta, cerrarVenta, loteDeVentasSchema, ventaSchema, type Venta } from '../src/venta'

const coca = { id: '0193a1b2-0000-7000-8000-000000000001', nombre: 'Coca-Cola 500 ml', precioCentavos: 150000 }

/** 2 Coca pagadas con $ 5.000 en efectivo: vuelto $ 2.000. */
function unaVenta(): Venta {
  const cobro = registrarPago(iniciarCobro(300000), 'efectivo', 500000)
  if (!cobro.ok) throw new Error(cobro.error)
  const r = cerrarVenta(agregarAlCarrito(carritoVacio, coca, 2), cobro.cobro, { ahora: Date.UTC(2026, 11, 3, 13, 45) })
  if (!r.ok) throw new Error(r.error)
  return r.venta
}

/** La venta como llega por la red: JSON, sin `readonly` ni objetos congelados. */
const comoJson = (v: Venta) => JSON.parse(JSON.stringify(v))

const primerError = (r: { success: boolean; error?: { issues: { message: string }[] } }) => r.error?.issues[0]?.message

describe('ventaSchema', () => {
  it('acepta una venta cerrada en la caja tal como viaja por la red', () => {
    const venta = unaVenta()
    const r = ventaSchema.safeParse(comoJson(venta))
    expect(r.success).toBe(true)
    expect(r.data).toEqual(comoJson(venta))
  })

  it('acepta una anulación: montos y cantidades en negativo, apuntando a la original', () => {
    const anulacion = anularVenta(unaVenta())
    if (!anulacion.ok) throw new Error(anulacion.error)
    expect(ventaSchema.safeParse(comoJson(anulacion.venta)).success).toBe(true)
  })

  it('rechaza montos con decimales: la plata va en centavos enteros', () => {
    const venta = comoJson(unaVenta())
    venta.totalCentavos = 3000.5
    expect(ventaSchema.safeParse(venta).success).toBe(false)
  })

  it('rechaza una venta cuyos ítems no suman el total', () => {
    const venta = comoJson(unaVenta())
    venta.items[0].subtotalCentavos = 1
    expect(primerError(ventaSchema.safeParse(venta))).toMatch(/ítems no suman el total/)
  })

  it('rechaza una venta cuyos pagos no suman el total', () => {
    const venta = comoJson(unaVenta())
    venta.pagos[0].montoCentavos = 500000
    expect(primerError(ventaSchema.safeParse(venta))).toMatch(/pagos no suman el total/)
  })

  it('rechaza una venta sin ítems, con un medio de pago desconocido o con ids que no son UUID', () => {
    expect(ventaSchema.safeParse({ ...comoJson(unaVenta()), items: [] }).success).toBe(false)
    const conMedioRaro = comoJson(unaVenta())
    conMedioRaro.pagos[0].medio = 'cheque'
    expect(ventaSchema.safeParse(conMedioRaro).success).toBe(false)
    expect(ventaSchema.safeParse({ ...comoJson(unaVenta()), id: 'venta-1' }).success).toBe(false)
  })
})

describe('loteDeVentasSchema', () => {
  it('es una lista de ventas, al menos una y como mucho 100', () => {
    expect(loteDeVentasSchema.safeParse({ ventas: [comoJson(unaVenta())] }).success).toBe(true)
    expect(loteDeVentasSchema.safeParse({ ventas: [] }).success).toBe(false)
    const muchas = Array.from({ length: 101 }, () => comoJson(unaVenta()))
    expect(loteDeVentasSchema.safeParse({ ventas: muchas }).success).toBe(false)
  })

  it('rechaza un lote con la misma venta dos veces', () => {
    const venta = comoJson(unaVenta())
    expect(primerError(loteDeVentasSchema.safeParse({ ventas: [venta, venta] }))).toMatch(/repetida/)
  })
})
