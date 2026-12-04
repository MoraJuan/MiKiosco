import { z } from 'zod'

/*
 * Usuarios de un comercio y lo que puede hacer cada rol. El dueño hace todo; el empleado vende, carga
 * productos y abre o cierra la caja, pero no ve costos ni márgenes, no anula ventas y no retira efectivo.
 * La API chequea los permisos y la caja los usa para ocultar lo que el rol no puede hacer.
 */

export const ROLES = ['dueno', 'empleado'] as const
export type Rol = (typeof ROLES)[number]

export const NOMBRE_DE_ROL: Record<Rol, string> = { dueno: 'Dueño', empleado: 'Empleado' }

export type Permiso =
  /** Ver y cargar el costo y el margen de los productos. */
  | 'verCostos'
  /** Anular una venta ya cobrada. */
  | 'anularVentas'
  /** Sacar efectivo de la caja. Los ingresos los puede registrar cualquiera. */
  | 'retirarEfectivo'
  /** Dar de alta y de baja empleados. */
  | 'administrarUsuarios'
  /** Ver las ventas y los turnos del comercio desde la API (reportes). */
  | 'verReportes'
  /** Actualizar precios en masa: aumento por porcentaje y listas de proveedores. */
  | 'actualizarPrecios'

const PERMISOS: Record<Rol, readonly Permiso[]> = {
  dueno: ['verCostos', 'anularVentas', 'retirarEfectivo', 'administrarUsuarios', 'verReportes', 'actualizarPrecios'],
  empleado: []
}

/** Si el rol tiene el permiso. Sin rol (nadie con sesión) no hay permisos. */
export function puede(rol: Rol | null | undefined, permiso: Permiso): boolean {
  return rol ? PERMISOS[rol].includes(permiso) : false
}

/** El nombre con el que se entra: minúsculas, números, punto, guion o guion bajo. Se compara sin mayúsculas. */
const nombreDeUsuario = z
  .string({ error: 'Falta el usuario' })
  .trim()
  .toLowerCase()
  .min(1, 'Falta el usuario')
  .max(40, 'El usuario es demasiado largo (máximo 40 letras)')
  .regex(/^[a-z0-9._-]+$/, 'El usuario solo puede tener letras sin acento, números, punto o guion')

const contrasenaNueva = z
  .string({ error: 'Falta la contraseña' })
  .min(6, 'La contraseña tiene que tener al menos 6 letras o números')
  .max(200, 'La contraseña es demasiado larga')

/** Lo que se tipea para entrar. La contraseña no se valida acá más que para que exista: el control es la API. */
export const credencialesSchema = z.object({
  usuario: z.string({ error: 'Falta el usuario' }).trim().toLowerCase().min(1, 'Falta el usuario').max(40),
  contrasena: z.string({ error: 'Falta la contraseña' }).min(1, 'Falta la contraseña').max(200)
})
export type Credenciales = z.infer<typeof credencialesSchema>

const nombre = z
  .string({ error: 'Falta el nombre' })
  .trim()
  .min(1, 'Falta el nombre')
  .max(80, 'El nombre es demasiado largo (máximo 80 letras)')

const rol = z.enum(ROLES, { error: 'Rol inválido' })

export const usuarioNuevoSchema = z.object({
  nombre,
  usuario: nombreDeUsuario,
  contrasena: contrasenaNueva,
  rol: rol.default('empleado')
})
export type UsuarioNuevo = z.infer<typeof usuarioNuevoSchema>

/** La edición de un usuario: solo lo que cambia. `activo: false` es la baja; cierra sus sesiones. */
export const cambiosDeUsuarioSchema = z
  .object({ nombre, contrasena: contrasenaNueva, rol, activo: z.boolean() })
  .partial()
  .refine((c) => Object.keys(c).length > 0, { message: 'No hay nada para cambiar' })
export type CambiosDeUsuario = z.infer<typeof cambiosDeUsuarioSchema>

/** Quién está usando la caja, tal como lo devuelve la API al entrar. */
export interface UsuarioDeSesion {
  id: string
  nombre: string
  usuario: string
  rol: Rol
}
