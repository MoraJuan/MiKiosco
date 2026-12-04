import { cambiosDeUsuarioSchema, credencialesSchema, usuarioNuevoSchema, type Rol, type UsuarioDeSesion } from '@kiosco/core'
import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm'
import { Hono, type MiddlewareHandler } from 'hono'
import { z } from 'zod'
import { exigir, exigirSesion, hashDeToken, tokenNuevo, type VariablesDeCaja } from './cajas'
import { sesiones, usuarios } from './db/esquema'
import type { BaseDeDatos } from './db/tipos'
import { validar } from './validar'

/*
 * Quién usa la caja. Se entra en una caja ya autorizada (su token) con usuario y contraseña; la API devuelve un
 * token de sesión que la caja guarda y manda en `X-Sesion`. La sesión no vence sola: así quien ya entró sigue
 * vendiendo sin red. Se cierra al salir, o en todas las cajas cuando el dueño da de baja al usuario.
 */

type Middleware = MiddlewareHandler<{ Variables: VariablesDeCaja }>

/** Lo que se muestra de un usuario en la lista del dueño. Nunca el hash. */
const columnasDeUsuario = {
  id: usuarios.id,
  nombre: usuarios.nombre,
  usuario: usuarios.usuario,
  rol: usuarios.rol,
  activo: usuarios.activo
}

export function rutasDeUsuarios(db: BaseDeDatos, cajaAutenticada: Middleware) {
  /** Cierra las sesiones abiertas de un usuario, menos la que se indique (la de quien hace el cambio). */
  async function cerrarSesionesDe(usuarioId: string, salvo?: string) {
    await db
      .update(sesiones)
      .set({ cerradaEn: sql`now()` })
      .where(and(eq(sesiones.usuarioId, usuarioId), isNull(sesiones.cerradaEn), salvo ? ne(sesiones.id, salvo) : undefined))
  }

  return (
    new Hono<{ Variables: VariablesDeCaja }>()
      /** Entrar en esta caja. Responde el token de la sesión (la única vez que se ve) y quién entró. */
      .post('/sesion', cajaAutenticada, validar('json', credencialesSchema), async (c) => {
        const { cajaId, comercioId } = c.get('caja')
        const { usuario, contrasena } = c.req.valid('json')
        const [fila] = await db
          .select({ ...columnasDeUsuario, contrasenaHash: usuarios.contrasenaHash })
          .from(usuarios)
          .where(and(eq(usuarios.comercioId, comercioId), eq(usuarios.usuario, usuario)))
        // Sin usuario se verifica igual contra un hash cualquiera: tarda lo mismo y no deja adivinar qué usuarios existen.
        const correcta = await verificarContrasena(contrasena, fila?.contrasenaHash ?? HASH_DE_RELLENO)
        if (!fila || !correcta || !fila.activo) return c.json({ error: 'Usuario o contraseña incorrectos.' }, 401)

        const token = tokenNuevo()
        await db.insert(sesiones).values({ comercioId, cajaId, usuarioId: fila.id, tokenHash: await hashDeToken(token) })
        const deSesion: UsuarioDeSesion = { id: fila.id, nombre: fila.nombre, usuario: fila.usuario, rol: fila.rol }
        return c.json({ token, usuario: deSesion }, 201)
      })

      /** Quién está en la caja. La caja lo usa para enterarse si su sesión sigue abierta. */
      .get('/sesion', cajaAutenticada, exigirSesion, async (c) => {
        const { sesionId: _, ...usuario } = c.get('usuario')!
        return c.json({ usuario }, 200)
      })

      /** Salir: cierra la sesión de esta caja. */
      .delete('/sesion', cajaAutenticada, exigirSesion, async (c) => {
        await db.update(sesiones).set({ cerradaEn: sql`now()` }).where(eq(sesiones.id, c.get('usuario')!.sesionId))
        return c.json({ ok: true }, 200)
      })

      .get('/usuarios', cajaAutenticada, exigir('administrarUsuarios'), async (c) => {
        const lista = await db
          .select(columnasDeUsuario)
          .from(usuarios)
          .where(eq(usuarios.comercioId, c.get('caja').comercioId))
          .orderBy(asc(usuarios.nombre))
        return c.json({ usuarios: lista }, 200)
      })

      .post('/usuarios', cajaAutenticada, exigir('administrarUsuarios'), validar('json', usuarioNuevoSchema), async (c) => {
        const { comercioId } = c.get('caja')
        const { contrasena, ...datos } = c.req.valid('json')
        const [repetido] = await db
          .select({ id: usuarios.id })
          .from(usuarios)
          .where(and(eq(usuarios.comercioId, comercioId), eq(usuarios.usuario, datos.usuario)))
        if (repetido) return c.json({ error: `Ya hay alguien con el usuario «${datos.usuario}».` }, 409)
        const [nuevo] = await db
          .insert(usuarios)
          .values({ ...datos, comercioId, contrasenaHash: await hashDeContrasena(contrasena) })
          .returning(columnasDeUsuario)
        return c.json(nuevo!, 201)
      })

      /**
       * Editar un usuario: nombre, contraseña, rol o la baja (`activo: false`). La baja, el cambio de rol y el de
       * contraseña cierran sus sesiones abiertas. El dueño no puede darse de baja ni sacarse el rol a sí mismo:
       * el comercio se quedaría sin nadie que administre.
       */
      .patch('/usuarios/:id', cajaAutenticada, exigir('administrarUsuarios'), validar('json', cambiosDeUsuarioSchema), async (c) => {
        const { comercioId } = c.get('caja')
        const yo = c.get('usuario')!
        const id = c.req.param('id')
        const { contrasena, ...cambios } = c.req.valid('json')
        if (!z.uuid().safeParse(id).success) return c.json({ error: 'Usuario no encontrado' }, 404)
        if (id === yo.id && (cambios.activo === false || (cambios.rol && cambios.rol !== yo.rol))) {
          return c.json({ error: 'No podés darte de baja ni cambiarte el rol a vos mismo.' }, 400)
        }

        const [usuario] = await db
          .update(usuarios)
          .set({ ...cambios, ...(contrasena ? { contrasenaHash: await hashDeContrasena(contrasena) } : {}) })
          .where(and(eq(usuarios.comercioId, comercioId), eq(usuarios.id, id)))
          .returning(columnasDeUsuario)
        if (!usuario) return c.json({ error: 'Usuario no encontrado' }, 404)
        if (cambios.activo === false || cambios.rol || contrasena) await cerrarSesionesDe(id, yo.sesionId)
        return c.json(usuario, 200)
      })
  )
}

/**
 * Da de alta un usuario desde un script (la semilla, el alta de un comercio nuevo). Si ya existe, no hace nada.
 * `iteraciones` es solo para los tests, que crean usuarios en cada caso y no necesitan un hash lento.
 */
export async function registrarUsuario(
  db: BaseDeDatos,
  datos: { comercioId: string; nombre: string; usuario: string; contrasena: string; rol: Rol; id?: string },
  iteraciones?: number
) {
  const { contrasena, ...resto } = datos
  const [usuario] = await db
    .insert(usuarios)
    .values({ ...resto, contrasenaHash: await hashDeContrasena(contrasena, iteraciones) })
    .onConflictDoNothing()
    .returning(columnasDeUsuario)
  return usuario ?? null
}

/*
 * Contraseñas: PBKDF2-SHA256 con sal aleatoria, con WebCrypto (anda igual en Node y en los tests, sin dependencias).
 * Se guarda `pbkdf2$<iteraciones>$<sal>$<hash>`, así se pueden subir las iteraciones sin invalidar las viejas.
 */
const ITERACIONES = 210_000

export async function hashDeContrasena(contrasena: string, iteraciones = ITERACIONES): Promise<string> {
  const sal = crypto.getRandomValues(new Uint8Array(16))
  return `pbkdf2$${iteraciones}$${aHex(sal)}$${aHex(await derivar(contrasena, sal, iteraciones))}`
}

export async function verificarContrasena(contrasena: string, guardado: string): Promise<boolean> {
  const [tipo, iteraciones, sal, hash] = guardado.split('$')
  if (tipo !== 'pbkdf2' || !iteraciones || !sal || !hash) return false
  const calculado = await derivar(contrasena, deHex(sal), Number(iteraciones))
  // Comparación de tiempo constante.
  const esperado = deHex(hash)
  if (esperado.length !== calculado.length) return false
  let diferencia = 0
  for (let i = 0; i < esperado.length; i++) diferencia |= esperado[i]! ^ calculado[i]!
  return diferencia === 0
}

const HASH_DE_RELLENO = `pbkdf2$${ITERACIONES}$${'0'.repeat(32)}$${'0'.repeat(64)}`

async function derivar(contrasena: string, sal: Uint8Array<ArrayBuffer>, iteraciones: number): Promise<Uint8Array> {
  const clave = await crypto.subtle.importKey('raw', new TextEncoder().encode(contrasena), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteraciones }, clave, 256)
  return new Uint8Array(bits)
}

function aHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function deHex(hex: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return bytes
}
