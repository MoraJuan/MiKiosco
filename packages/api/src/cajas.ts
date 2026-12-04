import { puede, type Permiso, type UsuarioDeSesion } from '@kiosco/core'
import { and, eq, isNull } from 'drizzle-orm'
import { createMiddleware } from 'hono/factory'
import type { BaseDeDatos } from './db/tipos'
import { cajas, sesiones, usuarios } from './db/esquema'

/** La caja que hizo el pedido. `comercioId` sale del token, nunca de lo que mande el cliente. */
export interface CajaAutenticada {
  cajaId: string
  comercioId: string
}

/** Quien entró en la caja, con el id de su sesión. */
export type UsuarioAutenticado = UsuarioDeSesion & { sesionId: string }

/**
 * Lo que el middleware deja en el contexto de Hono: `c.get('caja')` y `c.get('usuario')`, que es null si nadie
 * entró. La caja sola alcanza para subir ventas y turnos: se suben aunque quien vendió ya haya salido.
 */
export type VariablesDeCaja = { caja: CajaAutenticada; usuario: UsuarioAutenticado | null }

/** El header con el token de la sesión de quien atiende. El de la caja va en `Authorization`. */
export const HEADER_DE_SESION = 'X-Sesion'

/**
 * Exige `Authorization: Bearer <token>` de una caja activa y deja la caja en `c.get('caja')`.
 * Sin token, con un token que no existe o de una caja desactivada responde 401 con `codigo: 'caja'`.
 * Si viene `X-Sesion`, deja en `c.get('usuario')` a quien entró; una sesión cerrada, de otra caja o de un usuario
 * dado de baja responde 401 con `codigo: 'sesion'`, para que la caja vuelva a pedir que entre alguien.
 */
export function autenticarCaja(db: BaseDeDatos) {
  return createMiddleware<{ Variables: VariablesDeCaja }>(async (c, next) => {
    const token = c.req.header('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
    const caja = token ? await cajaDelToken(db, token) : null
    if (!caja) return c.json({ error: 'Caja no autorizada', codigo: 'caja' }, 401)
    c.set('caja', caja)

    const tokenDeSesion = c.req.header(HEADER_DE_SESION)?.trim()
    const usuario = tokenDeSesion ? await usuarioDeLaSesion(db, caja, tokenDeSesion) : null
    if (tokenDeSesion && !usuario) return c.json({ error: 'La sesión se cerró. Volvé a entrar.', codigo: 'sesion' }, 401)
    c.set('usuario', usuario)
    await next()
  })
}

/**
 * Exige que haya entrado alguien con el permiso. Va después de `autenticarCaja`. Sin sesión o sin el permiso
 * responde 403: la caja ya oculta lo que el rol no puede hacer, así que esto solo frena a quien lo saltee.
 */
export function exigir(permiso: Permiso) {
  return createMiddleware<{ Variables: VariablesDeCaja }>(async (c, next) => {
    const usuario = c.get('usuario')
    if (!usuario) return c.json({ error: 'Entrá con tu usuario para hacer esto.' }, 403)
    if (!puede(usuario.rol, permiso)) return c.json({ error: 'Tu usuario no tiene permiso para hacer esto.' }, 403)
    await next()
  })
}

/** Exige que haya entrado alguien, con cualquier rol. */
export const exigirSesion = createMiddleware<{ Variables: VariablesDeCaja }>(async (c, next) => {
  if (!c.get('usuario')) return c.json({ error: 'Entrá con tu usuario para hacer esto.' }, 403)
  await next()
})

async function usuarioDeLaSesion(db: BaseDeDatos, caja: CajaAutenticada, token: string): Promise<UsuarioAutenticado | null> {
  const [fila] = await db
    .select({ sesionId: sesiones.id, id: usuarios.id, nombre: usuarios.nombre, usuario: usuarios.usuario, rol: usuarios.rol })
    .from(sesiones)
    .innerJoin(usuarios, eq(usuarios.id, sesiones.usuarioId))
    .where(
      and(
        eq(sesiones.tokenHash, await hashDeToken(token)),
        eq(sesiones.cajaId, caja.cajaId),
        eq(sesiones.comercioId, caja.comercioId),
        isNull(sesiones.cerradaEn),
        eq(usuarios.activo, true)
      )
    )
    .limit(1)
  return fila ?? null
}

/** Da de alta una caja del comercio. Devuelve el token en claro: es la única vez que se ve, en la base queda su hash. */
export async function registrarCaja(
  db: BaseDeDatos,
  datos: { comercioId: string; nombre: string; token?: string }
): Promise<CajaAutenticada & { token: string }> {
  const token = datos.token ?? tokenNuevo()
  const [caja] = await db
    .insert(cajas)
    .values({ comercioId: datos.comercioId, nombre: datos.nombre, tokenHash: await hashDeToken(token) })
    .returning({ cajaId: cajas.id, comercioId: cajas.comercioId })
  if (!caja) throw new Error('No se pudo registrar la caja')
  return { ...caja, token }
}

async function cajaDelToken(db: BaseDeDatos, token: string): Promise<CajaAutenticada | null> {
  const [caja] = await db
    .select({ cajaId: cajas.id, comercioId: cajas.comercioId })
    .from(cajas)
    .where(and(eq(cajas.tokenHash, await hashDeToken(token)), eq(cajas.activa, true)))
    .limit(1)
  return caja ?? null
}

/** SHA-256 en hex. El token ya es aleatorio y largo, así que no hace falta un hash lento como bcrypt. */
export async function hashDeToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export function tokenNuevo(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}
