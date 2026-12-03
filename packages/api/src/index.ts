import { serve } from '@hono/node-server'
import { crearApp } from './app'
import { estadoDeLaBase } from './db'

const app = crearApp({ estadoDeLaBase })
// API_PORT y no PORT: PORT suele venir seteado por otras herramientas (y es el de Vite en algunos entornos).
const puerto = Number(process.env.API_PORT ?? 3000)

serve({ fetch: app.fetch, port: puerto }, (info) => {
  console.log(`API escuchando en http://localhost:${info.port}/api`)
})
