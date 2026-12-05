import { z } from 'zod'

/*
 * Lo que se valida al cargar el catálogo (productos, rubros, proveedores), igual en la caja y en la API.
 * Los mensajes de error son para mostrarle a quien atiende el mostrador.
 */

const nombre = z
  .string({ error: 'Falta el nombre' })
  .trim()
  .min(1, 'Falta el nombre')
  .max(120, 'El nombre es demasiado largo (máximo 120 letras)')

/** Texto opcional: vacío es lo mismo que no tenerlo. */
const textoOpcional = (maximo: number) =>
  z
    .string()
    .trim()
    .max(maximo, `Máximo ${maximo} letras`)
    .nullish()
    .transform((t) => (t ? t : t === undefined ? undefined : null))

const codigo = z
  .string()
  .trim()
  .max(64, 'El código es demasiado largo')
  .regex(/^\S*$/, 'Un código de barras no puede tener espacios')

/** Los códigos sin espacios alrededor, sin vacíos ni repetidos. */
const codigos = z.array(codigo).transform((lista) => [...new Set(lista.filter((c) => c !== ''))])

const centavos = (que: string) =>
  z
    .number({ error: `${que}: tiene que ser un número` })
    .int(`${que}: tiene que ser en centavos enteros`)
    .min(0, `${que}: no puede ser negativo`)

const margen = z
  .number({ error: 'El margen tiene que ser un número' })
  .min(0, 'El margen no puede ser negativo')
  .max(10000, 'El margen es demasiado alto')

const camposDeProducto = {
  nombre,
  codigos,
  rubroId: z.uuid('Rubro inválido').nullable(),
  proveedorId: z.uuid('Proveedor inválido').nullable(),
  costoCentavos: centavos('El costo').nullable(),
  margenPorcentaje: margen.nullable(),
  precioCentavos: centavos('El precio'),
  /** Con esta cantidad o menos, el producto aparece en faltantes. Null: falta recién cuando se acaba. */
  stockMinimo: z
    .number({ error: 'El stock mínimo tiene que ser un número' })
    .int('El stock mínimo tiene que ser un número entero')
    .min(0, 'El stock mínimo no puede ser negativo')
    .max(1_000_000, 'El stock mínimo es demasiado grande')
    .nullable(),
  /** Se muestra como botón en la venta: para lo que no tiene código (pan, cigarrillos sueltos). */
  accesoDirecto: z.boolean()
}

/** El alta de un producto. Lo mínimo es nombre y precio (o costo y margen, de los que sale el precio). */
export const productoNuevoSchema = z
  .object({
    ...camposDeProducto,
    codigos: camposDeProducto.codigos.default([]),
    rubroId: camposDeProducto.rubroId.default(null),
    proveedorId: camposDeProducto.proveedorId.default(null),
    costoCentavos: camposDeProducto.costoCentavos.default(null),
    margenPorcentaje: camposDeProducto.margenPorcentaje.default(null),
    precioCentavos: camposDeProducto.precioCentavos.optional(),
    stockMinimo: camposDeProducto.stockMinimo.default(null),
    accesoDirecto: camposDeProducto.accesoDirecto.default(false)
  })
  .refine((p) => p.precioCentavos !== undefined || (p.costoCentavos !== null && p.margenPorcentaje !== null), {
    message: 'Falta el precio (o el costo y el margen para calcularlo)',
    path: ['precioCentavos']
  })
export type ProductoNuevo = z.infer<typeof productoNuevoSchema>

/** La edición de un producto: solo lo que cambia. `codigos` reemplaza la lista entera; `activo: false` es la baja. */
export const cambiosDeProductoSchema = z
  .object({ ...camposDeProducto, activo: z.boolean() })
  .partial()
  .refine((c) => Object.keys(c).length > 0, { message: 'No hay nada para cambiar' })
export type CambiosDeProducto = z.infer<typeof cambiosDeProductoSchema>

export const rubroSchema = z.object({ nombre })
export type RubroNuevo = z.infer<typeof rubroSchema>

export const cambiosDeRubroSchema = z
  .object({ nombre, activo: z.boolean() })
  .partial()
  .refine((c) => Object.keys(c).length > 0, { message: 'No hay nada para cambiar' })
export type CambiosDeRubro = z.infer<typeof cambiosDeRubroSchema>

const camposDeProveedor = { nombre, telefono: textoOpcional(40), notas: textoOpcional(500) }

export const proveedorSchema = z.object(camposDeProveedor)
export type ProveedorNuevo = z.infer<typeof proveedorSchema>

export const cambiosDeProveedorSchema = z
  .object({ ...camposDeProveedor, activo: z.boolean() })
  .partial()
  .refine((c) => Object.keys(c).length > 0, { message: 'No hay nada para cambiar' })
export type CambiosDeProveedor = z.infer<typeof cambiosDeProveedorSchema>
