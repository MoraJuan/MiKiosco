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

const ENTERO_CON_MILES = /^\d{1,3}(\.\d{3})+$/

/**
 * Lee un monto en pesos tal como lo tipea alguien en el mostrador y lo devuelve en centavos, sin pasar por
 * decimales de punto flotante. La coma es el separador decimal y el punto el de miles (`1.250,50`), pero un
 * punto seguido de uno o dos dígitos se toma como decimal, porque es lo que escribe el teclado numérico (`12.5`).
 * Devuelve null si el texto no es un monto válido (vacío, negativo o con más de dos decimales).
 */
export function textoACentavos(texto: string): Centavos | null {
  const limpio = texto.replace(/[$\s]/g, '')
  let entero: string
  let decimales = ''
  const coma = limpio.split(',')
  if (coma.length > 2) return null
  if (coma.length === 2) {
    entero = coma[0]!
    decimales = coma[1]!
    if (ENTERO_CON_MILES.test(entero)) entero = entero.replace(/\./g, '')
  } else if (ENTERO_CON_MILES.test(limpio)) {
    entero = limpio.replace(/\./g, '')
  } else {
    const punto = limpio.split('.')
    if (punto.length > 2) return null
    entero = punto[0]!
    decimales = punto[1] ?? ''
    if (punto.length === 2 && decimales === '') return null
  }
  if (!/^\d+$/.test(entero) || !/^\d{0,2}$/.test(decimales)) return null
  return Number(entero) * 100 + Number(decimales.padEnd(2, '0'))
}

/** Escribe un monto como se tipea en un campo: `125050` → `"1250,50"`, `125000` → `"1250"`. Lo inverso de `textoACentavos`. */
export function centavosATexto(monto: Centavos): string {
  const pesos = Math.trunc(monto / 100)
  const resto = Math.abs(monto % 100)
  return resto === 0 ? String(pesos) : `${pesos},${String(resto).padStart(2, '0')}`
}
