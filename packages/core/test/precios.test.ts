import { describe, expect, it } from 'vitest'
import { margenDesdePrecio, precioDesdeCosto } from '../src'

describe('precioDesdeCosto', () => {
  it('suma el margen al costo', () => {
    expect(precioDesdeCosto(100000, 35)).toBe(135000)
  })

  it('redondea hacia arriba al múltiplo pedido', () => {
    expect(precioDesdeCosto(91450, 35, 1000)).toBe(124000)
    expect(precioDesdeCosto(100000, 35, 5000)).toBe(135000)
  })

  it('rechaza costos con decimales o negativos', () => {
    expect(() => precioDesdeCosto(10.5, 35)).toThrow(RangeError)
    expect(() => precioDesdeCosto(-1, 35)).toThrow(RangeError)
  })
})

describe('margenDesdePrecio', () => {
  it('calcula el margen sobre el costo', () => {
    expect(margenDesdePrecio(100000, 135000)).toBe(35)
  })

  it('devuelve null sin costo', () => {
    expect(margenDesdePrecio(0, 5000)).toBeNull()
  })
})
