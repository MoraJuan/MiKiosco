import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite'
import { migrate as migrarPglite } from 'drizzle-orm/pglite/migrator'
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js'
import { migrate as migrarPostgres } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'
import { tomarCandado } from './candado'
import * as esquema from './esquema'
import type { BaseDeDatos } from './tipos'

export type { BaseDeDatos } from './tipos'

/** Dónde está la base: PostgreSQL de verdad, PGlite en un directorio o PGlite en memoria (tests). */
export type UbicacionBase = { url: string } | { directorio: string } | { enMemoria: true }

export interface Base {
  db: BaseDeDatos
  /** Cierra la conexión. Se puede llamar más de una vez. */
  cerrar: () => Promise<void>
}

const carpetaMigraciones = fileURLToPath(new URL('../../drizzle', import.meta.url))

/** El directorio de PGlite para desarrollo: `.datos/pglite` en la raíz del repo. */
export const directorioPgliteDev = fileURLToPath(new URL('../../../../.datos/pglite', import.meta.url))

/** Con `DATABASE_URL` usa PostgreSQL; sin ella, PGlite en `.datos/pglite`, así `npm run dev` anda sin instalar nada. */
export function ubicacionDesdeEntorno(
  env: Record<string, string | undefined> = process.env
): { url: string } | { directorio: string } {
  return env.DATABASE_URL ? { url: env.DATABASE_URL } : { directorio: directorioPgliteDev }
}

/** Abre la base y le aplica las migraciones pendientes. Al volver, el esquema está al día. */
export async function abrirBase(ubicacion: UbicacionBase): Promise<Base> {
  if ('url' in ubicacion) {
    const cliente = postgres(ubicacion.url, { max: 10, onnotice: () => {} })
    const db = drizzlePostgres(cliente, { schema: esquema })
    await migrarPostgres(db, { migrationsFolder: carpetaMigraciones })
    return { db, cerrar: unaVez(() => cliente.end()) }
  }

  let cliente: PGlite
  let soltarCandado = () => {}
  if ('directorio' in ubicacion) {
    mkdirSync(ubicacion.directorio, { recursive: true })
    // Antes de abrir: un segundo proceso sobre el mismo directorio rompe la base (ver candado.ts).
    soltarCandado = tomarCandado(ubicacion.directorio)
    cliente = new PGlite(ubicacion.directorio)
  } else {
    cliente = new PGlite()
  }
  const cerrar = unaVez(() => cliente.close().finally(soltarCandado))
  try {
    const db = drizzlePglite(cliente, { schema: esquema })
    await migrarPglite(db, { migrationsFolder: carpetaMigraciones })
    return { db, cerrar }
  } catch (error) {
    await cerrar().catch(() => {})
    throw error
  }
}

function unaVez(cerrar: () => Promise<void>): () => Promise<void> {
  let cerrando: Promise<void> | null = null
  return () => (cerrando ??= cerrar())
}
