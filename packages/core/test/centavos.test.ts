import { describe, expect, it } from 'vitest'
import { formatearPesos, pesosACentavos } from '../src'

describe('pesosACentavos', () => {
  it('convierte y redondea al centavo', () => {
    expect(pesosACentavos(1234.56)).toBe(123456)
    expect(pesosACentavos(0.1 + 0.2)).toBe(30)
  })
})

describe('formatearPesos', () => {
  it('usa el formato argentino', () => {
    expect(formatearPesos(123456).replace(/\s/g, ' ')).toBe('$ 1.234,56')
  })
})
