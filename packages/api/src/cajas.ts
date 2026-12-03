import { and, eq } from 'drizzle-orm'
import { createMiddleware } from 'hono/factory'
import type { BaseDeDatos } from './db/tipos'
import { cajas } from './db/esquema'

/** La caja que hizo el pedido. `comercioId` sale del token, nunca de lo que mande el cliente. */
export interface CajaAutenticada {
  cajaId: string
  comercioId: string
}

/** Lo que el middleware deja en el contexto de Hono: `c.get('caja')`. */
export type VariablesDeCaja = { caja: CajaAutenticada }

/**
 * Exige `Authorization: Bearer <token>` de una caja activa y deja la caja en `c.get('caja')`.
 * Sin token, con un token que no existe o de una caja desactivada responde 401.
 */
export function autenticarCaja(db: BaseDeDatos) {
  return createMiddleware<{ Variables: VariablesDeCaja }>(async (c, next) => {
    const token = c.req.header('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
    const caja = token ? await cajaDelToken(db, token) : null
    if (!caja) return c.json({ error: 'Caja no autorizada' }, 401)
    c.set('caja', caja)
    await next()
  })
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

function tokenNuevo(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}
