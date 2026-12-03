/** Lo que significa una línea tipeada o escaneada en el campo de la venta, al apretar Enter. */
export type Entrada =
  /** Campo vacío: pasar a cobrar. */
  | { tipo: 'cobrar' }
  /** Un código de barras o un nombre, con las unidades a agregar (`3*código`). */
  | { tipo: 'producto'; texto: string; cantidad: number }
  /** `4*` solo: cambiar la cantidad del renglón elegido. */
  | { tipo: 'cantidad'; cantidad: number }
  | { tipo: 'invalida'; error: string }

const MAXIMO = 999
const CON_CANTIDAD = /^(\d+)\s*\*\s*(.*)$/

export function leerEntrada(linea: string): Entrada {
  const texto = linea.trim()
  if (texto === '') return { tipo: 'cobrar' }
  const conCantidad = CON_CANTIDAD.exec(texto)
  if (!conCantidad) return { tipo: 'producto', texto, cantidad: 1 }
  const cantidad = Number(conCantidad[1])
  if (cantidad < 1 || cantidad > MAXIMO) {
    return { tipo: 'invalida', error: `La cantidad va de 1 a ${MAXIMO}.` }
  }
  const resto = conCantidad[2]!.trim()
  return resto === '' ? { tipo: 'cantidad', cantidad } : { tipo: 'producto', texto: resto, cantidad }
}
