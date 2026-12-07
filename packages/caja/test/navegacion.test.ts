import { describe, expect, it } from 'vitest'
import { pantallaDeTecla, pantallasDe } from '../src/estado/navegacion'

describe('pantallaDeTecla', () => {
  it('F1 es la venta, F2 los productos y F3 la caja', () => {
    for (const rol of ['dueno', 'empleado'] as const) {
      expect(pantallaDeTecla('F1', rol)).toBe('venta')
      expect(pantallaDeTecla('F2', rol)).toBe('productos')
      expect(pantallaDeTecla('F3', rol)).toBe('caja')
    }
  })

  it('F4 lleva a los usuarios solo al dueño; el empleado ni la ve', () => {
    expect(pantallaDeTecla('F4', 'dueno')).toBe('usuarios')
    expect(pantallaDeTecla('F4', 'empleado')).toBeNull()
    expect(pantallasDe('empleado').map((p) => p.id)).toEqual(['venta', 'productos', 'caja', 'mercaderia', 'clientes'])
  })

  it('F5 lleva a actualizar precios solo al dueño', () => {
    expect(pantallaDeTecla('F5', 'dueno')).toBe('precios')
    expect(pantallaDeTecla('F5', 'empleado')).toBeNull()
  })

  it('F6 lleva a mercadería a cualquiera', () => {
    expect(pantallaDeTecla('F6', 'dueno')).toBe('mercaderia')
    expect(pantallaDeTecla('F6', 'empleado')).toBe('mercaderia')
  })

  it('F7 lleva a los clientes a cualquiera', () => {
    expect(pantallaDeTecla('F7', 'dueno')).toBe('clientes')
    expect(pantallaDeTecla('F7', 'empleado')).toBe('clientes')
  })

  it('otras teclas no navegan', () => {
    expect(pantallaDeTecla('Enter', 'dueno')).toBeNull()
    expect(pantallaDeTecla('F12', 'dueno')).toBeNull()
  })
})
