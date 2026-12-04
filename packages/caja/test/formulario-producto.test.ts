import { describe, expect, it } from 'vitest'
import {
  formularioDesdeProducto,
  formularioVacio,
  leerFormulario,
  precioCalculado
} from '../src/pantallas/productos/formulario'

describe('leerFormulario', () => {
  it('el alta rápida arma código, nombre y precio en centavos', () => {
    const r = leerFormulario({ ...formularioVacio, codigo: '7790895000997', nombre: 'Coca-Cola 500 ml', precio: '1.500' })
    expect(r).toEqual({
      ok: true,
      datos: {
        codigos: ['7790895000997'],
        nombre: 'Coca-Cola 500 ml',
        precioCentavos: 150000,
        costoCentavos: null,
        margenPorcentaje: null,
        rubroId: null,
        proveedorId: null,
        stockMinimo: null,
        accesoDirecto: false
      }
    })
  })

  it('suma los otros códigos y los opcionales', () => {
    const r = leerFormulario({
      ...formularioVacio,
      codigo: '779',
      otrosCodigos: ['780'],
      nombre: 'Alfajor',
      precio: '1240',
      costo: '914,50',
      margen: '35',
      rubroId: '0193a0c4-0000-7000-8000-000000000001',
      accesoDirecto: true
    })
    expect(r.ok && r.datos).toMatchObject({
      codigos: ['779', '780'],
      costoCentavos: 91450,
      margenPorcentaje: 35,
      precioCentavos: 124000,
      rubroId: '0193a0c4-0000-7000-8000-000000000001',
      accesoDirecto: true
    })
  })

  it('marca el campo que está mal, con un mensaje para mostrar', () => {
    expect(leerFormulario({ ...formularioVacio, nombre: 'Coca', precio: 'mil' })).toEqual({
      ok: false,
      errores: { precio: 'Escribí el precio en pesos, por ejemplo 1250 o 1250,50' }
    })
    const sinNombre = leerFormulario({ ...formularioVacio, precio: '100' })
    expect(sinNombre.ok === false && sinNombre.errores.nombre).toBe('Falta el nombre')
    const sinPrecio = leerFormulario({ ...formularioVacio, nombre: 'Coca' })
    expect(sinPrecio.ok === false && sinPrecio.errores.precio).toMatch(/precio/i)
    const minimoRaro = leerFormulario({ ...formularioVacio, nombre: 'Coca', precio: '100', stockMinimo: '2,5' })
    expect(minimoRaro.ok === false && minimoRaro.errores.stockMinimo).toMatch(/unidades/)
  })

  it('el stock mínimo va como número entero; vacío es sin mínimo', () => {
    const r = leerFormulario({ ...formularioVacio, nombre: 'Coca', precio: '100', stockMinimo: ' 6 ' })
    expect(r.ok && r.datos.stockMinimo).toBe(6)
  })
})

describe('precioCalculado', () => {
  it('sale del costo y el margen, redondeado a $10', () => {
    expect(precioCalculado('914,50', '35')).toBe('1240')
  })

  it('sin costo o sin margen no hay precio calculado', () => {
    expect(precioCalculado('', '35')).toBeNull()
    expect(precioCalculado('100', 'x')).toBeNull()
  })
})

describe('formularioDesdeProducto', () => {
  it('pone el primer código como principal y los montos como se tipean', () => {
    expect(
      formularioDesdeProducto({
        codigos: ['779', '780'],
        nombre: 'Alfajor',
        precioCentavos: 124000,
        costoCentavos: 91450,
        margenPorcentaje: 35,
        rubroId: null,
        proveedorId: 'p1',
        stockMinimo: 4,
        accesoDirecto: false
      })
    ).toEqual({
      codigo: '779',
      otrosCodigos: ['780'],
      nombre: 'Alfajor',
      precio: '1240',
      costo: '914,50',
      margen: '35',
      rubroId: '',
      proveedorId: 'p1',
      stockMinimo: '4',
      accesoDirecto: false
    })
  })
})
