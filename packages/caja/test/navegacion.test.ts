import { describe, expect, it } from 'vitest'
import { pantallaDeTecla } from '../src/estado/navegacion'

describe('pantallaDeTecla', () => {
  it('F1 es la venta y F2 los productos', () => {
    expect(pantallaDeTecla('F1')).toBe('venta')
    expect(pantallaDeTecla('F2')).toBe('productos')
  })

  it('otras teclas no navegan', () => {
    expect(pantallaDeTecla('Enter')).toBeNull()
    expect(pantallaDeTecla('F12')).toBeNull()
  })
})
