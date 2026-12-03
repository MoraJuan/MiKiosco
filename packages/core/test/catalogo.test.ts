import { describe, expect, it } from 'vitest'
import { cambiosDeProductoSchema, productoNuevoSchema, proveedorSchema, rubroSchema } from '../src'

const primerError = (r: { success: boolean; error?: { issues: { message: string }[] } }) => r.error?.issues[0]?.message

describe('productoNuevoSchema', () => {
  it('el alta rápida es código, nombre y precio', () => {
    const r = productoNuevoSchema.safeParse({ codigos: ['7790895000997'], nombre: 'Coca-Cola 500 ml', precioCentavos: 150000 })
    expect(r.success).toBe(true)
    expect(r.data).toMatchObject({ codigos: ['7790895000997'], nombre: 'Coca-Cola 500 ml', precioCentavos: 150000, accesoDirecto: false })
  })

  it('limpia espacios y códigos repetidos o vacíos', () => {
    const r = productoNuevoSchema.parse({ codigos: [' 779 ', '779', ''], nombre: '  Pan  ', precioCentavos: 100 })
    expect(r.codigos).toEqual(['779'])
    expect(r.nombre).toBe('Pan')
  })

  it('un producto puede no tener código (pan, cigarrillos sueltos)', () => {
    const r = productoNuevoSchema.parse({ nombre: 'Pan francés x kg', precioCentavos: 250000, accesoDirecto: true })
    expect(r.codigos).toEqual([])
    expect(r.accesoDirecto).toBe(true)
  })

  it('acepta costo y margen en lugar del precio', () => {
    expect(productoNuevoSchema.safeParse({ nombre: 'Alfajor', costoCentavos: 80000, margenPorcentaje: 40 }).success).toBe(true)
  })

  it('exige precio, o costo y margen', () => {
    const r = productoNuevoSchema.safeParse({ nombre: 'Alfajor', costoCentavos: 80000 })
    expect(r.success).toBe(false)
    expect(primerError(r)).toMatch(/precio/i)
  })

  it('rechaza nombre vacío, precios con decimales o negativos y códigos con espacios', () => {
    expect(primerError(productoNuevoSchema.safeParse({ nombre: ' ', precioCentavos: 100 }))).toMatch(/nombre/i)
    expect(productoNuevoSchema.safeParse({ nombre: 'X', precioCentavos: 10.5 }).success).toBe(false)
    expect(productoNuevoSchema.safeParse({ nombre: 'X', precioCentavos: -1 }).success).toBe(false)
    expect(primerError(productoNuevoSchema.safeParse({ nombre: 'X', precioCentavos: 1, codigos: ['77 90'] }))).toMatch(/código/i)
  })
})

describe('cambiosDeProductoSchema', () => {
  it('todo es opcional y se puede dar de baja', () => {
    expect(cambiosDeProductoSchema.parse({ activo: false })).toEqual({ activo: false })
    expect(cambiosDeProductoSchema.parse({ costoCentavos: null })).toEqual({ costoCentavos: null })
  })

  it('no acepta un cambio vacío', () => {
    expect(cambiosDeProductoSchema.safeParse({}).success).toBe(false)
  })
})

describe('rubroSchema y proveedorSchema', () => {
  it('piden nombre', () => {
    expect(rubroSchema.parse({ nombre: ' Bebidas ' })).toEqual({ nombre: 'Bebidas' })
    expect(rubroSchema.safeParse({ nombre: '' }).success).toBe(false)
    expect(proveedorSchema.parse({ nombre: 'Distribuidora Sur', telefono: '' })).toEqual({
      nombre: 'Distribuidora Sur',
      telefono: null
    })
  })
})
