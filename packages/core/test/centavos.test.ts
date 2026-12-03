import { describe, expect, it } from 'vitest'
import { centavosATexto, formatearPesos, pesosACentavos, textoACentavos } from '../src'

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

describe('textoACentavos', () => {
  it('lee pesos enteros y con coma decimal', () => {
    expect(textoACentavos('1250')).toBe(125000)
    expect(textoACentavos('1250,5')).toBe(125050)
    expect(textoACentavos('0,99')).toBe(99)
  })

  it('acepta separador de miles y el punto del teclado numérico como decimal', () => {
    expect(textoACentavos('1.250,50')).toBe(125050)
    expect(textoACentavos('1.250')).toBe(125000)
    expect(textoACentavos('12.5')).toBe(1250)
    expect(textoACentavos('$ 1.250')).toBe(125000)
  })

  it('devuelve null si no es un monto', () => {
    expect(textoACentavos('')).toBeNull()
    expect(textoACentavos('abc')).toBeNull()
    expect(textoACentavos('1,234')).toBeNull()
    expect(textoACentavos('-5')).toBeNull()
  })
})

describe('centavosATexto', () => {
  it('escribe el monto como se tipea, sin símbolo ni miles', () => {
    expect(centavosATexto(125000)).toBe('1250')
    expect(centavosATexto(125050)).toBe('1250,50')
    expect(centavosATexto(99)).toBe('0,99')
  })
})
