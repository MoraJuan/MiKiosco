import { eq, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { autenticarCaja } from './cajas'
import { rutasDelCatalogo } from './catalogo'
import { rutasDeCuentas } from './cuentas'
import { comercios } from './db/esquema'
import type { BaseDeDatos } from './db/tipos'
import { rutasDePrecios } from './precios'
import { rutasDeStock } from './stock'
import { rutasDeTurnos } from './turnos'
import { rutasDeUsuarios } from './usuarios'
import { rutasDeVentas } from './ventas'

export type EstadoBase = 'ok' | 'error'

/** Lo que la API necesita del mundo de afuera. En producción lo arma `index.ts`; en los tests, cada test. */
export interface Dependencias {
  db: BaseDeDatos
}

/**
 * Las rutas de la API. Este archivo no importa nada de Node ni del driver de la base,
 * así la caja puede importar `AppType` y usar el cliente tipado de Hono (`hc`).
 */
export function crearApp({ db }: Dependencias) {
  const cajaAutenticada = autenticarCaja(db)

  return new Hono()
    .basePath('/api')
    .get('/salud', async (c) => {
      return c.json({ ok: true, base: await estadoDeLaBase(db) })
    })
    .get('/comercio', cajaAutenticada, async (c) => {
      const [comercio] = await db
        .select({ id: comercios.id, nombre: comercios.nombre })
        .from(comercios)
        .where(eq(comercios.id, c.get('caja').comercioId))
      if (!comercio) return c.json({ error: 'Comercio no encontrado' }, 404)
      return c.json(comercio, 200)
    })
    .route('/', rutasDeUsuarios(db, cajaAutenticada))
    .route('/', rutasDelCatalogo(db, cajaAutenticada))
    .route('/', rutasDePrecios(db, cajaAutenticada))
    .route('/', rutasDeVentas(db, cajaAutenticada))
    .route('/', rutasDeStock(db, cajaAutenticada))
    .route('/', rutasDeTurnos(db, cajaAutenticada))
    .route('/', rutasDeCuentas(db, cajaAutenticada))
}

async function estadoDeLaBase(db: BaseDeDatos): Promise<EstadoBase> {
  try {
    await db.execute(sql`select 1`)
    return 'ok'
  } catch {
    return 'error'
  }
}

export type AppType = ReturnType<typeof crearApp>
