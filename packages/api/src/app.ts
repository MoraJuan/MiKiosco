import { Hono } from 'hono'

export type EstadoBase = 'ok' | 'sin configurar' | 'error'

/** Lo que la API necesita del mundo de afuera. En producción lo arma `index.ts`; en los tests, cada test. */
export interface Dependencias {
  estadoDeLaBase: () => Promise<EstadoBase>
}

/**
 * Las rutas de la API. Este archivo no importa nada de Node ni del driver de la base,
 * así la caja puede importar `AppType` y usar el cliente tipado de Hono (`hc`).
 */
export function crearApp(deps: Dependencias) {
  return new Hono().basePath('/api').get('/salud', async (c) => {
    return c.json({ ok: true, base: await deps.estadoDeLaBase() })
  })
}

export type AppType = ReturnType<typeof crearApp>
