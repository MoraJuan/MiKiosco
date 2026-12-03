import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import type { EstadoBase } from '../app'

let cliente: ReturnType<typeof crearCliente> | null = null

function crearCliente(url: string) {
  return drizzle(postgres(url, { max: 10 }))
}

/** El cliente de Drizzle, o null si no hay `DATABASE_URL`. Se crea la primera vez que se pide. */
export function base() {
  const url = process.env.DATABASE_URL
  if (!url) return null
  cliente ??= crearCliente(url)
  return cliente
}

/** Prueba la conexión con un `select 1`. */
export async function estadoDeLaBase(): Promise<EstadoBase> {
  const db = base()
  if (!db) return 'sin configurar'
  try {
    await db.execute(sql`select 1`)
    return 'ok'
  } catch {
    return 'error'
  }
}
