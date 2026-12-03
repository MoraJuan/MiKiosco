import { describe, expect, it } from 'vitest'
import { pantallaDeTecla } from '../src/estado/navegacion'

describe('pantallaDeTecla', () => {
  it('F1 es la venta, F2 los productos y F3 la caja', () => {
    expect(pantallaDeTecla('F1')).toBe('venta')
    expect(pantallaDeTecla('F2')).toBe('productos')
    expect(pantallaDeTecla('F3')).toBe('caja')
  })

  it('otras teclas no navegan', () => {
    expect(pantallaDeTecla('Enter')).toBeNull()
    expect(pantallaDeTecla('F12')).toBeNull()
  })
})
