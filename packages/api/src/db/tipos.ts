import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import type * as esquema from './esquema'

/**
 * El cliente de Drizzle, sea sobre PostgreSQL o sobre PGlite. Las rutas solo conocen este tipo:
 * este archivo no importa ningún driver, así `app.ts` (y la caja, que importa `AppType`) no los arrastra.
 */
export type BaseDeDatos = PgDatabase<PgQueryResultHKT, typeof esquema>
