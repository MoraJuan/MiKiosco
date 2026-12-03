import { describe, expect, it } from 'vitest'
import { aplicarCambiosDePrecio, margenDesdePrecio, precioDesdeCosto } from '../src'

describe('precioDesdeCosto', () => {
  it('suma el margen al costo', () => {
    expect(precioDesdeCosto(100000, 35)).toBe(135000)
  })

  it('redondea hacia arriba al múltiplo pedido', () => {
    expect(precioDesdeCosto(91450, 35, 1000)).toBe(124000)
    expect(precioDesdeCosto(100000, 35, 5000)).toBe(135000)
  })

  it('no sube un precio que ya es múltiplo del redondeo', () => {
    expect(precioDesdeCosto(80000, 25, 1000)).toBe(100000)
  })

  it('acepta márgenes con decimales y margen cero', () => {
    // $333 + 12,5% = $374,625 → $374,63
    expect(precioDesdeCosto(33300, 12.5)).toBe(37463)
    expect(precioDesdeCosto(33300, 0, 1000)).toBe(34000)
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

describe('aplicarCambiosDePrecio', () => {
  it('en un alta con precio, guarda ese precio', () => {
    expect(aplicarCambiosDePrecio(null, { precioCentavos: 150000 })).toEqual({
      costoCentavos: null,
      margenPorcentaje: null,
      precioCentavos: 150000
    })
  })

  it('en un alta con costo y margen, calcula el precio redondeado a $10', () => {
    expect(aplicarCambiosDePrecio(null, { costoCentavos: 91450, margenPorcentaje: 35 })).toEqual({
      costoCentavos: 91450,
      margenPorcentaje: 35,
      precioCentavos: 124000
    })
  })

  it('el precio tipeado gana sobre el calculado', () => {
    expect(
      aplicarCambiosDePrecio(null, { costoCentavos: 91450, margenPorcentaje: 35, precioCentavos: 130000 }).precioCentavos
    ).toBe(130000)
  })

  it('al cambiar el costo recalcula con el margen que ya tenía', () => {
    const antes = { costoCentavos: 100000, margenPorcentaje: 40, precioCentavos: 140000 }
    expect(aplicarCambiosDePrecio(antes, { costoCentavos: 120000 })).toEqual({
      costoCentavos: 120000,
      margenPorcentaje: 40,
      precioCentavos: 168000
    })
  })

  it('al cambiar el margen recalcula con el costo que ya tenía', () => {
    const antes = { costoCentavos: 100000, margenPorcentaje: 40, precioCentavos: 140000 }
    expect(aplicarCambiosDePrecio(antes, { margenPorcentaje: 50 }).precioCentavos).toBe(150000)
  })

  it('si falta el costo o el margen, el precio queda como estaba', () => {
    const antes = { costoCentavos: null, margenPorcentaje: null, precioCentavos: 140000 }
    expect(aplicarCambiosDePrecio(antes, { costoCentavos: 120000 })).toEqual({
      costoCentavos: 120000,
      margenPorcentaje: null,
      precioCentavos: 140000
    })
  })

  it('cambiar solo el precio no toca costo ni margen', () => {
    const antes = { costoCentavos: 100000, margenPorcentaje: 40, precioCentavos: 140000 }
    expect(aplicarCambiosDePrecio(antes, { precioCentavos: 145000 })).toEqual({
      costoCentavos: 100000,
      margenPorcentaje: 40,
      precioCentavos: 145000
    })
  })

  it('un alta sin precio ni costo y margen no tiene precio', () => {
    expect(() => aplicarCambiosDePrecio(null, { costoCentavos: 1000 })).toThrow(RangeError)
  })
})
