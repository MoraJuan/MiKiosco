import type { Centavos } from './centavos'

/**
 * Precio de venta a partir del costo y el margen (en porcentaje sobre el costo),
 * redondeado hacia arriba al múltiplo de `redondeo` (en centavos). Con redondeo 1000,
 * un precio de $1.234,56 queda en $1.240.
 */
export function precioDesdeCosto(costo: Centavos, margenPorcentaje: number, redondeo: Centavos = 1): Centavos {
  if (!Number.isInteger(costo) || costo < 0) throw new RangeError('El costo tiene que ser un entero de centavos no negativo')
  if (!Number.isInteger(redondeo) || redondeo < 1) throw new RangeError('El redondeo tiene que ser un entero de centavos mayor a 0')
  const sinRedondear = Math.round((costo * (100 + margenPorcentaje)) / 100)
  return Math.ceil(sinRedondear / redondeo) * redondeo
}

/** Margen en porcentaje sobre el costo, con dos decimales. Sin costo no hay margen que calcular. */
export function margenDesdePrecio(costo: Centavos, precio: Centavos): number | null {
  if (costo <= 0) return null
  return Math.round(((precio - costo) / costo) * 10000) / 100
}
