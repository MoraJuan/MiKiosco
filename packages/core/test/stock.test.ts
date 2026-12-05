import { describe, expect, it } from 'vitest'
import {
  calcularStock,
  cargaDeMercaderiaSchema,
  descontarVentasSinSubir,
  falta,
  faltantes,
  productoNuevoSchema,
  type ProductoConStock
} from '../src'

const h = (hora: number) => new Date(Date.UTC(2026, 11, 4, hora)).toISOString()

describe('calcularStock', () => {
  it('sin conteos ni ingresos no lleva stock', () => {
    expect(calcularStock([], [{ cantidad: 3, fecha: h(10) }])).toBeNull()
  })

  it('sin conteo arranca en 0 con el primer ingreso y no cuenta lo vendido antes', () => {
    const stock = calcularStock(
      [
        { tipo: 'ingreso', cantidad: 10, fecha: h(10) },
        { tipo: 'ingreso', cantidad: 5, fecha: h(12) }
      ],
      [
        { cantidad: 4, fecha: h(9) },
        { cantidad: 2, fecha: h(11) }
      ]
    )
    expect(stock).toBe(13)
  })

  it('el último conteo pisa lo anterior; después suman ingresos y restan ventas', () => {
    const stock = calcularStock(
      [
        { tipo: 'ingreso', cantidad: 50, fecha: h(8) },
        { tipo: 'conteo', cantidad: 20, fecha: h(9) },
        { tipo: 'conteo', cantidad: 12, fecha: h(10) },
        { tipo: 'ingreso', cantidad: 6, fecha: h(11) }
      ],
      [
        { cantidad: 3, fecha: h(9) },
        { cantidad: 2, fecha: h(12) }
      ]
    )
    expect(stock).toBe(16)
  })

  it('una anulación devuelve lo vendido', () => {
    const movimientos = [{ tipo: 'conteo' as const, cantidad: 10, fecha: h(8) }]
    expect(
      calcularStock(movimientos, [
        { cantidad: 3, fecha: h(9) },
        { cantidad: -3, fecha: h(10) }
      ])
    ).toBe(10)
  })

  it('no importa el orden en que llegan las ventas de dos cajas', () => {
    const movimientos = [{ tipo: 'conteo' as const, cantidad: 10, fecha: h(8) }]
    const cajaA = [{ cantidad: 2, fecha: h(9) }]
    const cajaB = [{ cantidad: 5, fecha: h(10) }]
    expect(calcularStock(movimientos, [...cajaA, ...cajaB])).toBe(3)
    expect(calcularStock(movimientos, [...cajaB, ...cajaA])).toBe(3)
  })
})

const producto = (datos: Partial<ProductoConStock>): ProductoConStock => ({
  id: 'p',
  nombre: 'Producto',
  activo: true,
  stock: 10,
  stockMinimo: null,
  ...datos
})

describe('faltantes', () => {
  it('falta con el mínimo o menos, o sin mínimo cuando se acabó', () => {
    expect(falta(producto({ stock: 5, stockMinimo: 5 }))).toBe(true)
    expect(falta(producto({ stock: 6, stockMinimo: 5 }))).toBe(false)
    expect(falta(producto({ stock: 0 }))).toBe(true)
    expect(falta(producto({ stock: -2 }))).toBe(true)
    expect(falta(producto({ stock: 1 }))).toBe(false)
  })

  it('no faltan los que no llevan stock ni los dados de baja', () => {
    expect(falta(producto({ stock: null, stockMinimo: 5 }))).toBe(false)
    expect(falta(producto({ stock: 0, activo: false }))).toBe(false)
  })

  it('ordena por cuánto falta y después por nombre', () => {
    const lista = faltantes([
      producto({ id: 'a', nombre: 'Yerba', stock: 4, stockMinimo: 5 }),
      producto({ id: 'b', nombre: 'Azúcar', stock: 0, stockMinimo: 10 }),
      producto({ id: 'c', nombre: 'Café', stock: 4, stockMinimo: 5 }),
      producto({ id: 'd', nombre: 'Sobra', stock: 40, stockMinimo: 5 })
    ])
    expect(lista.map((p) => p.id)).toEqual(['b', 'c', 'a'])
  })
})

describe('descontarVentasSinSubir', () => {
  it('resta lo vendido y no subido, solo a los que llevan stock', () => {
    const productos = [
      { id: 'a', stock: 10 },
      { id: 'b', stock: null },
      { id: 'c', stock: 3 }
    ]
    const resultado = descontarVentasSinSubir(productos, [
      { productoId: 'a', cantidad: 2 },
      { productoId: 'a', cantidad: 1 },
      { productoId: 'b', cantidad: 1 },
      { productoId: null, cantidad: 1 },
      { productoId: 'c', cantidad: -1 }
    ])
    expect(resultado).toEqual([
      { id: 'a', stock: 7 },
      { id: 'b', stock: null },
      { id: 'c', stock: 4 }
    ])
  })
})

describe('cargaDeMercaderiaSchema', () => {
  const id = '0193a5b0-0000-7000-8000-000000000001'
  const productoId = '0193a5b0-0000-7000-8000-0000000000aa'
  const carga = (datos: object) => cargaDeMercaderiaSchema.safeParse({ tipo: 'ingreso', fecha: h(10), ...datos })

  it('acepta un ingreso con costo y un conteo en cero', () => {
    expect(carga({ renglones: [{ id, productoId, cantidad: 12, costoCentavos: 90000 }] }).success).toBe(true)
    expect(carga({ tipo: 'conteo', renglones: [{ id, productoId, cantidad: 0 }] }).success).toBe(true)
  })

  it('rechaza ingresos en cero, costos en un conteo, repetidos y vacíos', () => {
    expect(carga({ renglones: [{ id, productoId, cantidad: 0 }] }).success).toBe(false)
    expect(carga({ tipo: 'conteo', renglones: [{ id, productoId, cantidad: 3, costoCentavos: 100 }] }).success).toBe(false)
    expect(
      carga({
        renglones: [
          { id, productoId, cantidad: 1 },
          { id: '0193a5b0-0000-7000-8000-000000000002', productoId, cantidad: 1 }
        ]
      }).success
    ).toBe(false)
    expect(carga({ renglones: [] }).success).toBe(false)
    expect(carga({ renglones: [{ id, productoId, cantidad: 1.5 }] }).success).toBe(false)
  })
})

describe('stock mínimo del producto', () => {
  it('es opcional y entero no negativo', () => {
    expect(productoNuevoSchema.parse({ nombre: 'Yerba', precioCentavos: 100 }).stockMinimo).toBeNull()
    expect(productoNuevoSchema.parse({ nombre: 'Yerba', precioCentavos: 100, stockMinimo: 6 }).stockMinimo).toBe(6)
    expect(productoNuevoSchema.safeParse({ nombre: 'Yerba', precioCentavos: 100, stockMinimo: -1 }).success).toBe(false)
  })
})
