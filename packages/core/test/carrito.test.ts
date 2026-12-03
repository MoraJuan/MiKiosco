import { describe, expect, it } from 'vitest'
import { agregarAlCarrito, cambiarCantidad, carritoVacio, quitarDelCarrito, totalDelCarrito } from '../src/carrito'

const coca = { id: 'coca', nombre: 'Coca-Cola 500 ml', precioCentavos: 150000 }
const alfajor = { id: 'alfajor', nombre: 'Alfajor triple', precioCentavos: 80050 }

describe('carrito', () => {
  it('escanear un producto lo agrega con una unidad y suma su precio al total', () => {
    const carrito = agregarAlCarrito(carritoVacio, coca)
    expect(carrito.items).toEqual([
      { productoId: 'coca', descripcion: 'Coca-Cola 500 ml', cantidad: 1, precioUnitarioCentavos: 150000, subtotalCentavos: 150000 }
    ])
    expect(totalDelCarrito(carrito)).toBe(150000)
  })

  it('escanear de nuevo un producto que ya está suma una unidad en su renglón, sin agregar otro', () => {
    let carrito = agregarAlCarrito(carritoVacio, coca)
    carrito = agregarAlCarrito(carrito, alfajor)
    carrito = agregarAlCarrito(carrito, coca)
    expect(carrito.items.map((i) => [i.productoId, i.cantidad, i.subtotalCentavos])).toEqual([
      ['coca', 2, 300000],
      ['alfajor', 1, 80050]
    ])
    expect(totalDelCarrito(carrito)).toBe(380050)
  })

  it('se pueden agregar varias unidades de una vez (3 * código)', () => {
    const carrito = agregarAlCarrito(agregarAlCarrito(carritoVacio, alfajor, 3), alfajor, 2)
    expect(carrito.items).toHaveLength(1)
    expect(carrito.items[0]!.cantidad).toBe(5)
    expect(totalDelCarrito(carrito)).toBe(400250)
  })

  it('cambiar la cantidad de un renglón recalcula su subtotal y el total', () => {
    let carrito = agregarAlCarrito(agregarAlCarrito(carritoVacio, coca), alfajor)
    carrito = cambiarCantidad(carrito, 1, 4)
    expect(carrito.items[1]).toMatchObject({ productoId: 'alfajor', cantidad: 4, subtotalCentavos: 320200 })
    expect(totalDelCarrito(carrito)).toBe(470200)
  })

  it('poner la cantidad en cero quita el renglón', () => {
    const carrito = cambiarCantidad(agregarAlCarrito(agregarAlCarrito(carritoVacio, coca), alfajor), 0, 0)
    expect(carrito.items.map((i) => i.productoId)).toEqual(['alfajor'])
  })

  it('una cantidad que no es un entero positivo no se acepta', () => {
    const carrito = agregarAlCarrito(carritoVacio, coca)
    expect(() => cambiarCantidad(carrito, 0, 1.5)).toThrow(RangeError)
    expect(() => cambiarCantidad(carrito, 0, -2)).toThrow(RangeError)
    expect(() => agregarAlCarrito(carrito, coca, 0)).toThrow(RangeError)
  })

  it('quitar un renglón saca todas sus unidades', () => {
    let carrito = agregarAlCarrito(carritoVacio, coca, 3)
    carrito = agregarAlCarrito(carrito, alfajor)
    carrito = quitarDelCarrito(carrito, 0)
    expect(carrito.items.map((i) => i.productoId)).toEqual(['alfajor'])
    expect(totalDelCarrito(carrito)).toBe(80050)
  })

  it('un renglón que no existe deja el carrito como estaba', () => {
    const carrito = agregarAlCarrito(carritoVacio, coca)
    expect(quitarDelCarrito(carrito, 5)).toEqual(carrito)
    expect(cambiarCantidad(carrito, 5, 2)).toEqual(carrito)
  })

  it('agregar no modifica el carrito anterior', () => {
    const antes = agregarAlCarrito(carritoVacio, coca)
    agregarAlCarrito(antes, coca)
    expect(antes.items[0]!.cantidad).toBe(1)
    expect(carritoVacio.items).toEqual([])
  })
})
