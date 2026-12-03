import { defineConfig } from 'drizzle-kit'

// Solo para generar migraciones (`npm run db:generate -w @kiosco/api`): no se conecta a ninguna base.
// Las aplica la API al arrancar y `npm run db:migrate`, con el migrador de drizzle-orm.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/esquema.ts',
  out: './drizzle'
})
