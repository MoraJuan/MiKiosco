import { leerCsv, type Celda } from '@kiosco/core'

/** El archivo no se pudo leer como planilla; el mensaje es para mostrar. */
export class ErrorDePlanilla extends Error {}

/**
 * Lee la primera hoja de un Excel (.xlsx) o un CSV como filas de celdas. La librería de Excel se carga recién
 * acá, así no pesa en el arranque de la caja.
 */
export async function leerPlanilla(archivo: File): Promise<Celda[][]> {
  const nombre = archivo.name.toLowerCase()
  if (nombre.endsWith('.csv') || nombre.endsWith('.txt')) return leerCsv(await archivo.text())
  if (nombre.endsWith('.xls')) {
    throw new ErrorDePlanilla('Ese es un Excel viejo (.xls). Abrilo en Excel y guardalo como .xlsx o .csv.')
  }
  if (!nombre.endsWith('.xlsx')) throw new ErrorDePlanilla('Elegí un archivo de Excel (.xlsx) o un CSV.')
  try {
    const { readSheet } = await import('read-excel-file/browser')
    return await readSheet(archivo)
  } catch {
    throw new ErrorDePlanilla('No se pudo leer el Excel. Probá guardarlo de nuevo como .xlsx o como .csv.')
  }
}

/** El nombre de una columna como en Excel: 0 → A, 25 → Z, 26 → AA. */
export function letraDeColumna(indice: number): string {
  let letra = ''
  for (let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) letra = String.fromCharCode(65 + ((n - 1) % 26)) + letra
  return letra
}

const PISTAS = {
  codigo: /c[oó]d|ean|barra/i,
  nombre: /desc|nombre|producto|art[ií]culo|detalle/i,
  costo: /costo|precio|p\.?\s*unit|importe|neto/i
}

type Columnas = { codigo: number | null; nombre: number | null; costo: number | null }

function columnasDeFila(fila: readonly Celda[]): Columnas {
  const columnas: Columnas = { codigo: null, nombre: null, costo: null }
  fila.forEach((celda, i) => {
    if (typeof celda !== 'string') return
    for (const clave of ['codigo', 'nombre', 'costo'] as const) {
      if (columnas[clave] === null && PISTAS[clave].test(celda) && !Object.values(columnas).includes(i)) {
        columnas[clave] = i
        return
      }
    }
  })
  return columnas
}

/**
 * Adivina qué columna es cada dato. Busca, entre las primeras filas, la de títulos: la que más títulos reconoce
 * (así un "Lista de precios octubre" de arriba no se toma por la columna del costo).
 */
export function adivinarColumnas(filas: readonly (readonly Celda[])[]): Columnas {
  const reconocidas = (c: Columnas) => Object.values(c).filter((v) => v !== null).length
  return filas
    .slice(0, 10)
    .map(columnasDeFila)
    .reduce((mejor, c) => (reconocidas(c) > reconocidas(mejor) ? c : mejor), { codigo: null, nombre: null, costo: null })
}
