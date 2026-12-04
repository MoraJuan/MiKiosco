import { describe, expect, it } from 'vitest'
import {
  actualizacionDePreciosSchema,
  armarActualizacion,
  aumentoSchema,
  calcularAumento,
  compararLista,
  leerCsv,
  leerLista,
  redondearPrecio,
  type ProductoAActualizar
} from '../src'

const producto = (datos: Partial<ProductoAActualizar> & { id: string }): ProductoAActualizar => ({
  nombre: datos.id,
  codigos: [],
  rubroId: null,
  proveedorId: null,
  activo: true,
  costoCentavos: null,
  margenPorcentaje: null,
  precioCentavos: 100000,
  ...datos
})

const aumento = (datos: Partial<Parameters<typeof aumentoSchema.parse>[0]>) =>
  aumentoSchema.parse({ porcentaje: 10, sobre: 'precio', redondeo: 1, ...datos })

describe('redondearPrecio', () => {
  it('redondea hacia arriba al múltiplo', () => {
    expect(redondearPrecio(123456, 1000)).toBe(124000)
    expect(redondearPrecio(124000, 1000)).toBe(124000)
    expect(redondearPrecio(120001, 5000)).toBe(125000)
    expect(redondearPrecio(123456, 1)).toBe(123456)
  })
})

describe('calcularAumento', () => {
  it('sobre el precio: sube el precio y recalcula el margen si hay costo', () => {
    const { cambios } = calcularAumento(
      [
        producto({ id: 'a', precioCentavos: 100000 }),
        producto({ id: 'b', costoCentavos: 80000, margenPorcentaje: 25, precioCentavos: 100000 })
      ],
      aumento({ porcentaje: 10 })
    )
    expect(cambios).toEqual([
      {
        productoId: 'a',
        nombre: 'a',
        antes: { costoCentavos: null, margenPorcentaje: null, precioCentavos: 100000 },
        despues: { costoCentavos: null, margenPorcentaje: null, precioCentavos: 110000 }
      },
      {
        productoId: 'b',
        nombre: 'b',
        antes: { costoCentavos: 80000, margenPorcentaje: 25, precioCentavos: 100000 },
        despues: { costoCentavos: 80000, margenPorcentaje: 37.5, precioCentavos: 110000 }
      }
    ])
  })

  it('sobre el costo: el precio sale del costo nuevo y el margen, con el redondeo elegido', () => {
    const { cambios, sinCosto } = calcularAumento(
      [
        producto({ id: 'con-margen', costoCentavos: 100000, margenPorcentaje: 30, precioCentavos: 130000 }),
        producto({ id: 'sin-margen', costoCentavos: 100000, precioCentavos: 150000 }),
        producto({ id: 'sin-costo', precioCentavos: 50000 })
      ],
      aumento({ porcentaje: 8, sobre: 'costo', redondeo: 5000 })
    )
    expect(cambios.map((c) => [c.productoId, c.despues])).toEqual([
      // 1080 * 1,3 = 1404 → 1450
      ['con-margen', { costoCentavos: 108000, margenPorcentaje: 30, precioCentavos: 145000 }],
      // sin margen, el precio sube igual que el costo: 1500 * 1,08 = 1620 → 1650
      ['sin-margen', { costoCentavos: 108000, margenPorcentaje: null, precioCentavos: 165000 }]
    ])
    expect(sinCosto).toBe(1)
  })

  it('filtra por rubro o proveedor y deja afuera los dados de baja', () => {
    const productos = [
      producto({ id: 'bebida', rubroId: 'bebidas', proveedorId: 'coca' }),
      producto({ id: 'golosina', rubroId: 'golosinas', proveedorId: 'arcor' }),
      producto({ id: 'baja', rubroId: 'bebidas', activo: false })
    ]
    expect(calcularAumento(productos, aumento({ rubroId: 'bebidas' })).cambios.map((c) => c.productoId)).toEqual(['bebida'])
    expect(calcularAumento(productos, aumento({ proveedorId: 'arcor' })).cambios.map((c) => c.productoId)).toEqual(['golosina'])
    expect(calcularAumento(productos, aumento({})).cambios).toHaveLength(2)
  })

  it('una baja de precio deja un margen negativo sin margen', () => {
    const { cambios } = calcularAumento(
      [producto({ id: 'a', costoCentavos: 100000, margenPorcentaje: 10, precioCentavos: 110000 })],
      aumento({ porcentaje: -20 })
    )
    expect(cambios[0]!.despues).toEqual({ costoCentavos: 100000, margenPorcentaje: null, precioCentavos: 88000 })
  })

  it('no lista lo que queda igual', () => {
    // 10% de 1 centavo redondea a 1 centavo.
    expect(calcularAumento([producto({ id: 'a', precioCentavos: 1 })], aumento({})).cambios).toEqual([])
  })

  it('valida el porcentaje', () => {
    expect(aumentoSchema.safeParse({ porcentaje: 0, sobre: 'costo', redondeo: 1 }).success).toBe(false)
    expect(aumentoSchema.safeParse({ porcentaje: -95, sobre: 'costo', redondeo: 1 }).success).toBe(false)
    expect(aumentoSchema.safeParse({ porcentaje: 7.125, sobre: 'costo', redondeo: 1 }).success).toBe(false)
    expect(aumentoSchema.safeParse({ porcentaje: 7.25, sobre: 'costo', redondeo: 1 }).success).toBe(true)
  })
})

describe('leerCsv', () => {
  it('detecta el punto y coma de Excel en castellano y respeta las comillas', () => {
    expect(leerCsv('﻿Código;Descripción;Costo\r\n779;"Coca; 500 ""ml""";1.250,50\r\n\r\n')).toEqual([
      ['Código', 'Descripción', 'Costo'],
      ['779', 'Coca; 500 "ml"', '1.250,50'],
      ['']
    ])
  })

  it('también lee comas y tabuladores', () => {
    expect(leerCsv('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2']
    ])
    expect(leerCsv('a\tb\n1\t2\n')).toEqual([
      ['a', 'b'],
      ['1', '2']
    ])
  })
})

describe('leerLista', () => {
  const columnas = { codigo: 0, nombre: 1, costo: 2 }

  it('lee números de Excel y textos, y saltea los títulos y las filas vacías', () => {
    const { renglones, problemas } = leerLista(
      [
        ['Lista de precios octubre'],
        ['Código', 'Producto', 'Costo'],
        [7790895000997, 'Coca-Cola 500', 980.5],
        [null, null, null],
        ['779 111', ' Pepsi ', '$ 1.250,50']
      ],
      columnas
    )
    expect(problemas).toEqual([])
    expect(renglones).toEqual([
      { fila: 3, codigo: '7790895000997', nombre: 'Coca-Cola 500', costoCentavos: 98050 },
      { fila: 5, codigo: '779111', nombre: 'Pepsi', costoCentavos: 125050 }
    ])
  })

  it('anota los costos ilegibles, los renglones sin código y los códigos repetidos', () => {
    const { renglones, problemas } = leerLista(
      [
        ['1', 'A', '100'],
        ['2', 'B', 'consultar'],
        ['', 'C', '300'],
        ['1', 'A otra vez', '400'],
        ['5', 'E', '']
      ],
      columnas
    )
    expect(renglones.map((r) => r.codigo)).toEqual(['1'])
    expect(problemas).toEqual([
      { fila: 2, motivo: 'El costo «consultar» no es un número' },
      { fila: 3, motivo: 'Sin código' },
      { fila: 4, motivo: 'El código 1 ya está en la fila 1' },
      { fila: 5, motivo: 'Sin costo' }
    ])
  })
})

describe('compararLista', () => {
  const renglon = (codigo: string, costoCentavos: number, nombre = '') => ({ fila: 1, codigo, nombre, costoCentavos })
  const opciones = { redondeo: 1000, margenPorDefecto: null, proveedorId: null }

  it('con margen, el precio sale del costo de la lista', () => {
    const { cambios } = compararLista(
      [renglon('779', 110000)],
      [producto({ id: 'coca', codigos: ['779'], costoCentavos: 100000, margenPorcentaje: 40, precioCentavos: 140000 })],
      opciones
    )
    expect(cambios[0]!.despues).toEqual({ costoCentavos: 110000, margenPorcentaje: 40, precioCentavos: 154000 })
  })

  it('sin margen y con costo, el precio sube en la misma proporción que el costo', () => {
    const { cambios } = compararLista(
      [renglon('779', 120000)],
      [producto({ id: 'coca', codigos: ['779'], costoCentavos: 100000, precioCentavos: 150000 })],
      opciones
    )
    expect(cambios[0]!.despues).toEqual({ costoCentavos: 120000, margenPorcentaje: null, precioCentavos: 180000 })
  })

  it('sin margen ni costo usa el margen por defecto; si no hay, deja el precio y anota el margen que resulta', () => {
    const productos = [producto({ id: 'coca', codigos: ['779'], precioCentavos: 150000 })]
    expect(compararLista([renglon('779', 100000)], productos, { ...opciones, margenPorDefecto: 35 }).cambios[0]!.despues).toEqual({
      costoCentavos: 100000,
      margenPorcentaje: 35,
      precioCentavos: 135000
    })
    expect(compararLista([renglon('779', 100000)], productos, opciones).cambios[0]!.despues).toEqual({
      costoCentavos: 100000,
      margenPorcentaje: 50,
      precioCentavos: 150000
    })
  })

  it('separa nuevos, sin cambios y problemas', () => {
    const resultado = compararLista(
      [renglon('1', 100000), renglon('2', 50000, 'Nuevo'), renglon('3', 1000), renglon('4', 1000), renglon('5', 2000)],
      [
        producto({ id: 'igual', codigos: ['1'], costoCentavos: 100000, margenPorcentaje: 50, precioCentavos: 150000 }),
        producto({ id: 'baja', codigos: ['3'], activo: false }),
        producto({ id: 'dos-codigos', nombre: 'Dos códigos', codigos: ['4', '5'], costoCentavos: 900, precioCentavos: 1000 })
      ],
      { ...opciones, margenPorDefecto: 30 }
    )
    expect(resultado.sinCambios).toBe(1)
    expect(resultado.nuevos).toEqual([
      { fila: 1, codigo: '2', nombre: 'Nuevo', costoCentavos: 50000, margenPorcentaje: 30, precioCentavos: 65000 }
    ])
    expect(resultado.cambios.map((c) => c.productoId)).toEqual(['dos-codigos'])
    expect(resultado.problemas).toEqual([
      { fila: 1, motivo: '«baja» está dado de baja' },
      { fila: 1, motivo: '«Dos códigos» ya está en la fila 1 con otro código' }
    ])
  })
})

describe('armarActualizacion', () => {
  it('manda los precios finales y solo los nuevos que tienen nombre y precio', () => {
    const actualizacion = armarActualizacion(
      'Lista Coca',
      [
        {
          productoId: '0190a0b0-0000-7000-8000-000000000001',
          nombre: 'Coca',
          antes: { costoCentavos: 1, margenPorcentaje: null, precioCentavos: 2 },
          despues: { costoCentavos: 3, margenPorcentaje: null, precioCentavos: 4 }
        }
      ],
      [
        { fila: 2, codigo: '9', nombre: 'Fanta', costoCentavos: 100, margenPorcentaje: 30, precioCentavos: 1000 },
        { fila: 3, codigo: '8', nombre: '', costoCentavos: 100, margenPorcentaje: 30, precioCentavos: 1000 },
        { fila: 4, codigo: '7', nombre: 'Sprite', costoCentavos: 100, margenPorcentaje: null, precioCentavos: null }
      ],
      null
    )
    expect(actualizacion).toEqual({
      descripcion: 'Lista Coca',
      cambios: [{ productoId: '0190a0b0-0000-7000-8000-000000000001', costoCentavos: 3, margenPorcentaje: null, precioCentavos: 4 }],
      nuevos: [{ nombre: 'Fanta', codigos: ['9'], proveedorId: null, costoCentavos: 100, margenPorcentaje: 30, precioCentavos: 1000 }]
    })
    expect(actualizacionDePreciosSchema.safeParse(actualizacion).success).toBe(true)
  })

  it('el esquema rechaza una actualización vacía o con un producto repetido', () => {
    expect(actualizacionDePreciosSchema.safeParse({ descripcion: 'x', cambios: [] }).success).toBe(false)
    const cambio = { productoId: '0190a0b0-0000-7000-8000-000000000001', costoCentavos: null, margenPorcentaje: null, precioCentavos: 1 }
    expect(actualizacionDePreciosSchema.safeParse({ descripcion: 'x', cambios: [cambio, cambio] }).success).toBe(false)
  })
})
