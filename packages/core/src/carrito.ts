import type { Centavos } from './centavos'

/** Lo que hace falta de un producto para venderlo. */
export interface ProductoVendible {
  id: string
  nombre: string
  precioCentavos: Centavos
}

/** Un renglón del carrito: el precio queda congelado al agregarlo. */
export interface ItemDelCarrito {
  readonly productoId: string
  readonly descripcion: string
  readonly cantidad: number
  readonly precioUnitarioCentavos: Centavos
  readonly subtotalCentavos: Centavos
}

/** La venta en curso, antes de cobrarla. Nunca se modifica: cada operación devuelve un carrito nuevo. */
export interface Carrito {
  readonly items: readonly ItemDelCarrito[]
}

export const carritoVacio: Carrito = { items: [] }

function item(producto: ProductoVendible, cantidad: number): ItemDelCarrito {
  return {
    productoId: producto.id,
    descripcion: producto.nombre,
    cantidad,
    precioUnitarioCentavos: producto.precioCentavos,
    subtotalCentavos: producto.precioCentavos * cantidad
  }
}

/**
 * Agrega `cantidad` unidades de un producto (lo que pasa al escanearlo). Si ya está en el carrito suma en su
 * renglón, con el precio con que entró la primera vez; si no, lo agrega al final.
 */
export function agregarAlCarrito(carrito: Carrito, producto: ProductoVendible, cantidad = 1): Carrito {
  validarCantidad(cantidad)
  const indice = carrito.items.findIndex((i) => i.productoId === producto.id)
  if (indice === -1) return { items: [...carrito.items, item(producto, cantidad)] }
  const actual = carrito.items[indice]!
  return reemplazar(carrito, indice, conCantidad(actual, actual.cantidad + cantidad))
}

/** Cambia la cantidad del renglón `indice`. Cero lo quita. Un renglón que no existe deja el carrito igual. */
export function cambiarCantidad(carrito: Carrito, indice: number, cantidad: number): Carrito {
  if (cantidad === 0) return quitarDelCarrito(carrito, indice)
  validarCantidad(cantidad)
  const actual = carrito.items[indice]
  if (!actual) return carrito
  return reemplazar(carrito, indice, conCantidad(actual, cantidad))
}

/** Quita el renglón `indice` con todas sus unidades. */
export function quitarDelCarrito(carrito: Carrito, indice: number): Carrito {
  if (!carrito.items[indice]) return carrito
  return { items: carrito.items.filter((_, n) => n !== indice) }
}

function conCantidad(item: ItemDelCarrito, cantidad: number): ItemDelCarrito {
  return { ...item, cantidad, subtotalCentavos: item.precioUnitarioCentavos * cantidad }
}

function reemplazar(carrito: Carrito, indice: number, nuevo: ItemDelCarrito): Carrito {
  return { items: carrito.items.map((i, n) => (n === indice ? nuevo : i)) }
}

function validarCantidad(cantidad: number) {
  if (!Number.isInteger(cantidad) || cantidad < 1) throw new RangeError(`Cantidad inválida: ${cantidad}`)
}

export function totalDelCarrito(carrito: Carrito): Centavos {
  return carrito.items.reduce((total, i) => total + i.subtotalCentavos, 0)
}
