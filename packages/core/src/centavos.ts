import { z } from 'zod'

/** Un monto en centavos enteros. Toda la plata del sistema se maneja así, nunca en decimales. */
export type Centavos = number

export const centavosSchema = z.number().int()

/** Convierte un monto en pesos (por ejemplo, lo que tipea el usuario) a centavos, redondeando al centavo. */
export function pesosACentavos(pesos: number): Centavos {
  return Math.round(pesos * 100)
}

const formatoPesos = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})

/** Muestra un monto en centavos como pesos argentinos: 123456 → "$ 1.234,56". */
export function formatearPesos(monto: Centavos): string {
  return formatoPesos.format(monto / 100)
}
