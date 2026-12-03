import { describe, expect, it } from 'vitest'
import { leerEntrada } from '../src/pantallas/venta/entrada'

describe('leerEntrada: lo que se tipea o escanea en el campo de la venta', () => {
  it('vacío es cobrar', () => {
    expect(leerEntrada('')).toEqual({ tipo: 'cobrar' })
    expect(leerEntrada('   ')).toEqual({ tipo: 'cobrar' })
  })

  it('un código o un nombre es un producto, una unidad', () => {
    expect(leerEntrada('7790895000997')).toEqual({ tipo: 'producto', texto: '7790895000997', cantidad: 1 })
    expect(leerEntrada(' coca 500 ')).toEqual({ tipo: 'producto', texto: 'coca 500', cantidad: 1 })
  })

  it('un número y asterisco antes del código son las unidades', () => {
    expect(leerEntrada('3*7790895000997')).toEqual({ tipo: 'producto', texto: '7790895000997', cantidad: 3 })
    expect(leerEntrada('12 * alfajor')).toEqual({ tipo: 'producto', texto: 'alfajor', cantidad: 12 })
  })

  it('un número y asterisco solos cambian la cantidad del renglón elegido', () => {
    expect(leerEntrada('4*')).toEqual({ tipo: 'cantidad', cantidad: 4 })
  })

  it('cero unidades o más de 999 no es una cantidad válida', () => {
    expect(leerEntrada('0*')).toEqual({ tipo: 'invalida', error: expect.any(String) })
    expect(leerEntrada('0*779')).toEqual({ tipo: 'invalida', error: expect.any(String) })
    expect(leerEntrada('1000*779')).toEqual({ tipo: 'invalida', error: expect.any(String) })
  })
})
