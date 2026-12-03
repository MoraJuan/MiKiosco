import type { AppType } from '@kiosco/api/app'
import { hc } from 'hono/client'

/** Cliente tipado de la API. En desarrollo Vite pasa /api a la API; en producción se usa VITE_API_URL. */
export const api = hc<AppType>(import.meta.env.VITE_API_URL ?? '/')
