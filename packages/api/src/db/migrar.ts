import { abrirBase, ubicacionDesdeEntorno } from '.'

// `npm run db:migrate`: aplica las migraciones pendientes de `drizzle/` y sale.
// Sobre una base vacía crea el esquema desde cero. La API hace lo mismo al arrancar.
const ubicacion = ubicacionDesdeEntorno()
const base = await abrirBase(ubicacion)
await base.cerrar()
console.log(`Migraciones aplicadas en ${'url' in ubicacion ? 'PostgreSQL (DATABASE_URL)' : ubicacion.directorio}`)
