import { serve } from '@hono/node-server'
import { crearApp } from './app'
import { abrirBase, ubicacionDesdeEntorno } from './db'

// Abre la base (PostgreSQL con DATABASE_URL, si no PGlite en .datos/pglite) y aplica las migraciones pendientes.
const base = await abrirBase(ubicacionDesdeEntorno())
const app = crearApp({ db: base.db })
// API_PORT y no PORT: PORT suele venir seteado por otras herramientas (y es el de Vite en algunos entornos).
const puerto = Number(process.env.API_PORT ?? 3000)

const servidor = serve({ fetch: app.fetch, port: puerto }, (info) => {
  console.log(`API escuchando en http://localhost:${info.port}/api`)
})

// PGlite guarda en disco al cerrar: se cierra prolijo al cortar el proceso.
for (const senal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(senal, () => {
    servidor.close()
    void base.cerrar().finally(() => process.exit(0))
  })
}
