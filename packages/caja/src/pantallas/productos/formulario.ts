import {
  centavosATexto,
  precioDesdeCosto,
  productoNuevoSchema,
  REDONDEO_DE_PRECIO,
  textoACentavos,
  type Centavos,
  type ProductoNuevo
} from '@kiosco/core'

/** Lo que hay tipeado en el formulario de un producto: todo texto, como lo escribe la persona. */
export interface FormularioProducto {
  /** El código principal: el que se escanea primero. */
  codigo: string
  otrosCodigos: string[]
  nombre: string
  precio: string
  costo: string
  margen: string
  /** Vacío es sin rubro. */
  rubroId: string
  proveedorId: string
  /** Vacío es sin mínimo. */
  stockMinimo: string
  accesoDirecto: boolean
}

export type CampoDelFormulario = keyof FormularioProducto

export const formularioVacio: FormularioProducto = {
  codigo: '',
  otrosCodigos: [],
  nombre: '',
  precio: '',
  costo: '',
  margen: '',
  rubroId: '',
  proveedorId: '',
  stockMinimo: '',
  accesoDirecto: false
}

export type LecturaDelFormulario =
  | { ok: true; datos: ProductoNuevo & { precioCentavos: Centavos } }
  | { ok: false; errores: Partial<Record<CampoDelFormulario, string>> }

/** El margen se tipea como un monto: `35`, `35,5`. Vacío es sin margen; null si no se entiende. */
function textoAMargen(texto: string): number | null | undefined {
  if (texto.trim() === '') return undefined
  const centesimos = textoACentavos(texto)
  return centesimos === null ? null : centesimos / 100
}

function margenATexto(margen: number): string {
  return String(margen).replace('.', ',')
}

/** El precio que sale del costo y el margen tipeados, como texto para el campo. Null si falta alguno. */
export function precioCalculado(costo: string, margen: string): string | null {
  const costoCentavos = textoACentavos(costo)
  const margenPorcentaje = textoAMargen(margen)
  if (costoCentavos === null || margenPorcentaje == null) return null
  return centavosATexto(precioDesdeCosto(costoCentavos, margenPorcentaje, REDONDEO_DE_PRECIO))
}

const AYUDA_MONTO = 'Escribí el precio en pesos, por ejemplo 1250 o 1250,50'

/** Convierte lo tipeado en lo que espera la API, o dice qué campo está mal. Valida con el mismo esquema que la API. */
export function leerFormulario(f: FormularioProducto): LecturaDelFormulario {
  const errores: Partial<Record<CampoDelFormulario, string>> = {}
  const montoOpcional = (campo: 'precio' | 'costo', mensaje: string) => {
    if (f[campo].trim() === '') return null
    const centavos = textoACentavos(f[campo])
    if (centavos === null) errores[campo] = mensaje
    return centavos
  }
  const precioCentavos = montoOpcional('precio', AYUDA_MONTO)
  const costoCentavos = montoOpcional('costo', 'Escribí el costo en pesos, por ejemplo 900 o 914,50')
  const margen = textoAMargen(f.margen)
  if (margen === null) errores.margen = 'Escribí el margen en porcentaje, por ejemplo 35'
  const minimo = f.stockMinimo.trim()
  if (minimo !== '' && !/^\d+$/.test(minimo)) errores.stockMinimo = 'Escribí cuántas unidades, por ejemplo 6'
  if (Object.keys(errores).length > 0) return { ok: false, errores }

  const resultado = productoNuevoSchema.safeParse({
    codigos: [f.codigo, ...f.otrosCodigos],
    nombre: f.nombre,
    precioCentavos: precioCentavos ?? undefined,
    costoCentavos,
    margenPorcentaje: margen ?? null,
    rubroId: f.rubroId || null,
    proveedorId: f.proveedorId || null,
    stockMinimo: minimo === '' ? null : Number(minimo),
    accesoDirecto: f.accesoDirecto
  })
  if (!resultado.success) {
    for (const problema of resultado.error.issues) {
      const campo = campoDelProblema(problema.path[0])
      errores[campo] ??= problema.message
    }
    return { ok: false, errores }
  }
  const { data } = resultado
  // El precio siempre viaja: si no se tipeó, es el que sale del costo y el margen (el mismo cálculo que la API).
  const precio = data.precioCentavos ?? precioDesdeCosto(data.costoCentavos!, data.margenPorcentaje!, REDONDEO_DE_PRECIO)
  return { ok: true, datos: { ...data, precioCentavos: precio } }
}

function campoDelProblema(clave: PropertyKey | undefined): CampoDelFormulario {
  switch (clave) {
    case 'codigos':
      return 'codigo'
    case 'precioCentavos':
      return 'precio'
    case 'costoCentavos':
      return 'costo'
    case 'margenPorcentaje':
      return 'margen'
    case 'nombre':
    case 'rubroId':
    case 'proveedorId':
    case 'stockMinimo':
    case 'accesoDirecto':
      return clave
    default:
      return 'nombre'
  }
}

/** Lo que el formulario necesita de un producto ya cargado para editarlo. */
export interface ProductoEditable {
  codigos: readonly string[]
  nombre: string
  precioCentavos: Centavos
  costoCentavos: Centavos | null
  margenPorcentaje: number | null
  rubroId: string | null
  proveedorId: string | null
  stockMinimo: number | null
  accesoDirecto: boolean
}

export function formularioDesdeProducto(p: ProductoEditable): FormularioProducto {
  const [codigo = '', ...otrosCodigos] = p.codigos
  return {
    codigo,
    otrosCodigos,
    nombre: p.nombre,
    precio: centavosATexto(p.precioCentavos),
    costo: p.costoCentavos === null ? '' : centavosATexto(p.costoCentavos),
    margen: p.margenPorcentaje === null ? '' : margenATexto(p.margenPorcentaje),
    rubroId: p.rubroId ?? '',
    proveedorId: p.proveedorId ?? '',
    stockMinimo: p.stockMinimo === null ? '' : String(p.stockMinimo),
    accesoDirecto: p.accesoDirecto
  }
}
