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

/** Mientras no haya un redondeo configurable por comercio, los precios calculados se redondean hacia arriba a $10. */
export const REDONDEO_DE_PRECIO: Centavos = 1000

/** Lo que define el precio de un producto. Costo y margen son opcionales: muchos comercios cargan solo el precio. */
export interface DatosDePrecio {
  costoCentavos: Centavos | null
  margenPorcentaje: number | null
  precioCentavos: Centavos
}

/**
 * Aplica un alta (`anterior` null) o una edición a los datos de precio de un producto.
 * - Un precio que viene en los cambios gana siempre: es lo que tipeó la persona.
 * - Si no viene precio y cambia el costo o el margen, el precio se recalcula con `precioDesdeCosto`,
 *   siempre que haya costo y margen (los nuevos o los que ya tenía).
 * - Si no, el precio queda como estaba.
 * Un alta sin precio y sin costo y margen no tiene precio: lanza RangeError.
 */
export function aplicarCambiosDePrecio(
  anterior: DatosDePrecio | null,
  cambios: Partial<DatosDePrecio>,
  redondeo: Centavos = REDONDEO_DE_PRECIO
): DatosDePrecio {
  const costoCentavos = cambios.costoCentavos !== undefined ? cambios.costoCentavos : (anterior?.costoCentavos ?? null)
  const margenPorcentaje =
    cambios.margenPorcentaje !== undefined ? cambios.margenPorcentaje : (anterior?.margenPorcentaje ?? null)
  const cambioElCalculo = cambios.costoCentavos !== undefined || cambios.margenPorcentaje !== undefined

  let precioCentavos = cambios.precioCentavos ?? anterior?.precioCentavos
  if (cambios.precioCentavos === undefined && cambioElCalculo && costoCentavos !== null && margenPorcentaje !== null) {
    precioCentavos = precioDesdeCosto(costoCentavos, margenPorcentaje, redondeo)
  }
  if (precioCentavos === undefined) throw new RangeError('Falta el precio, o el costo y el margen para calcularlo')
  return { costoCentavos, margenPorcentaje, precioCentavos }
}
