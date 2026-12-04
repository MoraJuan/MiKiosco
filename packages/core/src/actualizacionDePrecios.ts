import { z } from 'zod'
import { productoNuevoSchema } from './catalogo'
import { pesosACentavos, textoACentavos, type Centavos } from './centavos'
import { margenDesdePrecio, precioDesdeCosto, type DatosDePrecio } from './precios'

/*
 * Actualización masiva de precios: un aumento por porcentaje (a todo el catálogo, un rubro o un proveedor) o la
 * lista de precios de un proveedor. Todo se calcula primero como vista previa, sobre el catálogo que ya tiene la
 * caja, y recién se aplica cuando el dueño la confirma. Lo que viaja a la API son los precios finales de cada
 * producto: la API no recalcula nada, así lo que se aplica es exactamente lo que se vio.
 */

/** Los redondeos que se pueden elegir al actualizar: el precio nuevo se redondea hacia arriba a ese múltiplo. */
export const REDONDEOS: readonly { centavos: Centavos; nombre: string }[] = [
  { centavos: 1, nombre: 'Sin redondeo' },
  { centavos: 1000, nombre: 'A $10' },
  { centavos: 5000, nombre: 'A $50' },
  { centavos: 10000, nombre: 'A $100' }
]

/** Redondea un precio hacia arriba al múltiplo de `redondeo` (en centavos). */
export function redondearPrecio(precio: Centavos, redondeo: Centavos): Centavos {
  if (!Number.isInteger(redondeo) || redondeo < 1) throw new RangeError('El redondeo tiene que ser un entero de centavos mayor a 0')
  return Math.ceil(precio / redondeo) * redondeo
}

/** Lo que hace falta de un producto para recalcular su precio. */
export interface ProductoAActualizar extends DatosDePrecio {
  id: string
  nombre: string
  codigos: readonly string[]
  rubroId: string | null
  proveedorId: string | null
  activo: boolean
}

/** Un producto cuyo precio (o costo) cambia, con cómo estaba y cómo queda. */
export interface CambioDePrecio {
  productoId: string
  nombre: string
  antes: DatosDePrecio
  despues: DatosDePrecio
}

/** El margen solo se guarda si está en el rango que acepta el catálogo; si no, queda sin margen. */
function margenValido(margen: number | null): number | null {
  return margen !== null && margen >= 0 && margen <= 10000 ? margen : null
}

function mismoPrecio(a: DatosDePrecio, b: DatosDePrecio) {
  return a.costoCentavos === b.costoCentavos && a.margenPorcentaje === b.margenPorcentaje && a.precioCentavos === b.precioCentavos
}

/** `monto` aumentado en `porcentaje` (negativo baja), redondeado al centavo. */
function aumentar(monto: Centavos, porcentaje: number): Centavos {
  return Math.round((monto * (100 + porcentaje)) / 100)
}

export const SOBRE_QUE = ['costo', 'precio'] as const
export type SobreQue = (typeof SOBRE_QUE)[number]

export const aumentoSchema = z.object({
  porcentaje: z
    .number({ error: 'El porcentaje tiene que ser un número' })
    .min(-90, 'No se puede bajar más de 90%')
    .max(1000, 'El porcentaje es demasiado alto')
    .refine((p) => p !== 0, 'El porcentaje no puede ser 0')
    .refine((p) => Math.round(p * 100) === p * 100, 'El porcentaje admite hasta dos decimales'),
  /** Sobre el costo, el precio sale del margen de cada producto; sobre el precio, sube el precio de venta. */
  sobre: z.enum(SOBRE_QUE),
  redondeo: z.number().int().min(1),
  /** Solo los productos de este rubro o de este proveedor (null: todos). */
  rubroId: z.string().nullable().default(null),
  proveedorId: z.string().nullable().default(null)
})
export type Aumento = z.infer<typeof aumentoSchema>

export interface ResultadoDeAumento {
  cambios: CambioDePrecio[]
  /** Productos que entraban en el filtro pero no tienen costo, en un aumento sobre el costo: quedan como están. */
  sinCosto: number
}

/**
 * Calcula un aumento por porcentaje sobre los productos activos que pasan el filtro.
 * - Sobre el costo: sube el costo; el precio sale del costo nuevo y el margen del producto. Un producto con costo
 *   y sin margen sube el precio en el mismo porcentaje. Los que no tienen costo no cambian (se cuentan aparte).
 * - Sobre el precio: sube el precio; el costo queda y el margen se recalcula si hay costo.
 * El precio nuevo se redondea hacia arriba con `redondeo`. Los que quedan igual no aparecen.
 */
export function calcularAumento(productos: readonly ProductoAActualizar[], aumento: Aumento): ResultadoDeAumento {
  const { porcentaje, sobre, redondeo, rubroId, proveedorId } = aumento
  const cambios: CambioDePrecio[] = []
  let sinCosto = 0
  for (const p of productos) {
    if (!p.activo) continue
    if (rubroId !== null && p.rubroId !== rubroId) continue
    if (proveedorId !== null && p.proveedorId !== proveedorId) continue
    const antes: DatosDePrecio = { costoCentavos: p.costoCentavos, margenPorcentaje: p.margenPorcentaje, precioCentavos: p.precioCentavos }
    let despues: DatosDePrecio
    if (sobre === 'costo') {
      if (p.costoCentavos === null) {
        sinCosto++
        continue
      }
      const costoCentavos = aumentar(p.costoCentavos, porcentaje)
      despues =
        p.margenPorcentaje !== null
          ? { costoCentavos, margenPorcentaje: p.margenPorcentaje, precioCentavos: precioDesdeCosto(costoCentavos, p.margenPorcentaje, redondeo) }
          : { costoCentavos, margenPorcentaje: null, precioCentavos: redondearPrecio(aumentar(p.precioCentavos, porcentaje), redondeo) }
    } else {
      const precioCentavos = redondearPrecio(aumentar(p.precioCentavos, porcentaje), redondeo)
      const margen = p.costoCentavos !== null ? margenValido(margenDesdePrecio(p.costoCentavos, precioCentavos)) : p.margenPorcentaje
      despues = { costoCentavos: p.costoCentavos, margenPorcentaje: margen, precioCentavos }
    }
    if (!mismoPrecio(antes, despues)) cambios.push({ productoId: p.id, nombre: p.nombre, antes, despues })
  }
  return { cambios, sinCosto }
}

/* ---------- Lista de precios de un proveedor ---------- */

/** Una celda de la planilla tal como la lee la caja: Excel da números y textos; un CSV, solo textos. */
export type Celda = string | number | boolean | Date | null

/** Qué columna de la planilla es cada dato, contando desde 0. El nombre es opcional: solo hace falta para dar de alta. */
export interface ColumnasDeLista {
  codigo: number
  costo: number
  nombre: number | null
}

/** Un renglón de la lista que se pudo leer. `fila` cuenta desde 1, como la muestra Excel. */
export interface RenglonDeLista {
  fila: number
  codigo: string
  nombre: string
  costoCentavos: Centavos
}

export interface ProblemaDeLista {
  fila: number
  motivo: string
}

function textoDeCelda(celda: Celda | undefined): string {
  if (celda === null || celda === undefined) return ''
  if (typeof celda === 'number') return Number.isInteger(celda) ? BigInt(celda).toString() : String(celda)
  if (celda instanceof Date) return ''
  return String(celda).trim()
}

/** Un costo de la planilla en centavos: un número de Excel (en pesos) o un texto como `1.250,50` o `$ 980`. */
function costoDeCelda(celda: Celda | undefined): Centavos | null {
  if (typeof celda === 'number') return Number.isFinite(celda) && celda >= 0 ? pesosACentavos(celda) : null
  if (typeof celda !== 'string') return null
  return textoACentavos(celda)
}

/**
 * Lee las filas de una planilla con las columnas elegidas. Una fila sin código y sin costo se saltea (separadores,
 * filas vacías). Las filas de arriba cuyo costo no es número, antes de la primera con datos, son títulos (el nombre
 * de la lista, los encabezados de columna). Después, un código sin costo legible, o repetido, es un problema que se
 * muestra; la fila no se usa.
 */
export function leerLista(filas: readonly (readonly Celda[])[], columnas: ColumnasDeLista) {
  const renglones: RenglonDeLista[] = []
  const problemas: ProblemaDeLista[] = []
  const vistos = new Map<string, number>()
  let hayDatos = false
  filas.forEach((celdas, i) => {
    const fila = i + 1
    const codigo = textoDeCelda(celdas[columnas.codigo]).replace(/\s/g, '')
    const textoCosto = textoDeCelda(celdas[columnas.costo])
    if (codigo === '' && textoCosto === '') return
    const costoCentavos = costoDeCelda(celdas[columnas.costo])
    if (costoCentavos === null) {
      if (!hayDatos) return // títulos
      problemas.push({ fila, motivo: textoCosto === '' ? 'Sin costo' : `El costo «${textoCosto}» no es un número` })
      return
    }
    hayDatos = true
    if (codigo === '') return problemas.push({ fila, motivo: 'Sin código' })
    const anterior = vistos.get(codigo)
    if (anterior !== undefined) return problemas.push({ fila, motivo: `El código ${codigo} ya está en la fila ${anterior}` })
    vistos.set(codigo, fila)
    const nombre = columnas.nombre === null ? '' : textoDeCelda(celdas[columnas.nombre]).slice(0, 120)
    renglones.push({ fila, codigo, nombre, costoCentavos })
  })
  return { renglones, problemas }
}

export interface OpcionesDeLista {
  redondeo: Centavos
  /** El margen con el que se calcula el precio de los productos nuevos y de los que no tienen margen ni costo. */
  margenPorDefecto: number | null
  /** El proveedor de la lista: los productos nuevos quedan con él. */
  proveedorId: string | null
}

/** Un producto de la lista que no está en el catálogo, listo para darlo de alta. */
export interface NuevoDeLista {
  fila: number
  codigo: string
  nombre: string
  costoCentavos: Centavos
  margenPorcentaje: number | null
  /** null si no se puede calcular (falta el margen por defecto). */
  precioCentavos: Centavos | null
}

export interface ComparacionDeLista {
  cambios: CambioDePrecio[]
  nuevos: NuevoDeLista[]
  /** Productos de la lista que ya tenían ese costo y ese precio. */
  sinCambios: number
  problemas: ProblemaDeLista[]
}

/**
 * Compara la lista del proveedor con el catálogo, buscando cada renglón por código de barras.
 * El costo pasa a ser el de la lista. El precio:
 * - con margen, sale del costo nuevo y el margen;
 * - sin margen pero con costo anterior, sube en la misma proporción que el costo;
 * - sin margen ni costo, sale del margen por defecto si hay; si no, queda igual (y se anota el margen que resulta).
 * Los que no están en el catálogo quedan como nuevos; un código de un producto dado de baja es un problema.
 */
export function compararLista(
  renglones: readonly RenglonDeLista[],
  productos: readonly ProductoAActualizar[],
  opciones: OpcionesDeLista
): ComparacionDeLista {
  const { redondeo, margenPorDefecto } = opciones
  const porCodigo = new Map<string, ProductoAActualizar>()
  for (const p of productos) for (const c of p.codigos) porCodigo.set(c, p)

  const cambios: CambioDePrecio[] = []
  const nuevos: NuevoDeLista[] = []
  const problemas: ProblemaDeLista[] = []
  const tocados = new Map<string, number>()
  let sinCambios = 0

  for (const r of renglones) {
    const p = porCodigo.get(r.codigo)
    if (!p) {
      const precioCentavos = margenPorDefecto === null ? null : precioDesdeCosto(r.costoCentavos, margenPorDefecto, redondeo)
      nuevos.push({ ...r, margenPorcentaje: margenPorDefecto, precioCentavos })
      continue
    }
    if (!p.activo) {
      problemas.push({ fila: r.fila, motivo: `«${p.nombre}» está dado de baja` })
      continue
    }
    const otraFila = tocados.get(p.id)
    if (otraFila !== undefined) {
      problemas.push({ fila: r.fila, motivo: `«${p.nombre}» ya está en la fila ${otraFila} con otro código` })
      continue
    }
    tocados.set(p.id, r.fila)

    const antes: DatosDePrecio = { costoCentavos: p.costoCentavos, margenPorcentaje: p.margenPorcentaje, precioCentavos: p.precioCentavos }
    const costoCentavos = r.costoCentavos
    let despues: DatosDePrecio
    if (p.margenPorcentaje !== null) {
      despues = { costoCentavos, margenPorcentaje: p.margenPorcentaje, precioCentavos: precioDesdeCosto(costoCentavos, p.margenPorcentaje, redondeo) }
    } else if (p.costoCentavos !== null && p.costoCentavos > 0) {
      const precioCentavos =
        costoCentavos === p.costoCentavos
          ? p.precioCentavos
          : redondearPrecio(Math.round((p.precioCentavos * costoCentavos) / p.costoCentavos), redondeo)
      despues = { costoCentavos, margenPorcentaje: null, precioCentavos }
    } else if (margenPorDefecto !== null) {
      despues = { costoCentavos, margenPorcentaje: margenPorDefecto, precioCentavos: precioDesdeCosto(costoCentavos, margenPorDefecto, redondeo) }
    } else {
      despues = { costoCentavos, margenPorcentaje: margenValido(margenDesdePrecio(costoCentavos, p.precioCentavos)), precioCentavos: p.precioCentavos }
    }
    if (mismoPrecio(antes, despues)) sinCambios++
    else cambios.push({ productoId: p.id, nombre: p.nombre, antes, despues })
  }
  return { cambios, nuevos, sinCambios, problemas }
}

/* ---------- CSV ---------- */

/**
 * Lee un CSV como filas de textos. Detecta el separador (`;`, `,` o tabulador) en la primera línea con datos y
 * respeta las comillas (`"Coca, 500 ml"`, `""` es una comilla). Excel en castellano guarda los CSV con `;`.
 */
export function leerCsv(texto: string): string[][] {
  const sinBom = texto.replace(/^﻿/, '')
  const primera = sinBom.split(/\r?\n/).find((l) => l.trim() !== '') ?? ''
  const candidatos = [';', '\t', ','] as const
  const separador = candidatos.reduce((mejor, s) => (primera.split(s).length > primera.split(mejor).length ? s : mejor), ';')

  const filas: string[][] = []
  let fila: string[] = []
  let celda = ''
  let entreComillas = false
  for (let i = 0; i < sinBom.length; i++) {
    const c = sinBom[i]!
    if (entreComillas) {
      if (c === '"' && sinBom[i + 1] === '"') {
        celda += '"'
        i++
      } else if (c === '"') entreComillas = false
      else celda += c
    } else if (c === '"' && celda === '') entreComillas = true
    else if (c === separador) {
      fila.push(celda)
      celda = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && sinBom[i + 1] === '\n') i++
      fila.push(celda)
      filas.push(fila)
      fila = []
      celda = ''
    } else celda += c
  }
  if (celda !== '' || fila.length > 0) {
    fila.push(celda)
    filas.push(fila)
  }
  return filas
}

/* ---------- Lo que se manda a la API ---------- */

const centavos = z.number().int().min(0)
const margen = z.number().min(0).max(10000).nullable()

/** Los precios finales de un producto que ya existe. */
const precioFinalSchema = z.object({
  productoId: z.uuid(),
  costoCentavos: centavos.nullable(),
  margenPorcentaje: margen,
  precioCentavos: centavos
})

/** Lo máximo que se aplica de una vez. Una lista de proveedor grande tiene unos miles de productos. */
export const MAXIMO_POR_ACTUALIZACION = 5000

/**
 * Una actualización masiva tal como se aplica: los precios finales de cada producto que cambia y los productos
 * nuevos a dar de alta (de una lista de proveedor). La descripción queda en el historial ("Aumento 8% sobre costo").
 */
export const actualizacionDePreciosSchema = z
  .object({
    descripcion: z.string().trim().min(1, 'Falta la descripción').max(200),
    cambios: z.array(precioFinalSchema).max(MAXIMO_POR_ACTUALIZACION, `Máximo ${MAXIMO_POR_ACTUALIZACION} productos por vez`),
    nuevos: z
      .array(productoNuevoSchema)
      .max(MAXIMO_POR_ACTUALIZACION, `Máximo ${MAXIMO_POR_ACTUALIZACION} productos por vez`)
      .default([])
  })
  .refine((a) => a.cambios.length + a.nuevos.length > 0, { message: 'No hay precios para cambiar' })
  .refine((a) => new Set(a.cambios.map((c) => c.productoId)).size === a.cambios.length, {
    message: 'Hay un producto repetido'
  })
export type ActualizacionDePrecios = z.input<typeof actualizacionDePreciosSchema>

/** Arma lo que se manda a la API a partir de la vista previa. */
export function armarActualizacion(
  descripcion: string,
  cambios: readonly CambioDePrecio[],
  nuevos: readonly NuevoDeLista[] = [],
  proveedorId: string | null = null
): ActualizacionDePrecios {
  return {
    descripcion,
    cambios: cambios.map((c) => ({ productoId: c.productoId, ...c.despues })),
    nuevos: nuevos.flatMap((n) =>
      n.precioCentavos === null || n.nombre === ''
        ? []
        : [
            {
              nombre: n.nombre,
              codigos: [n.codigo],
              proveedorId,
              costoCentavos: n.costoCentavos,
              margenPorcentaje: n.margenPorcentaje,
              precioCentavos: n.precioCentavos
            }
          ]
    )
  }
}
