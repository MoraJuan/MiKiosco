import { zValidator } from '@hono/zod-validator'
import type { z } from 'zod'

/** Valida con un esquema de `core` y, si falla, responde 400 con el primer mensaje, que es para mostrar. */
export function validar<T extends z.ZodType, Donde extends 'json' | 'query'>(donde: Donde, esquema: T) {
  return zValidator(donde, esquema, (resultado, c) => {
    if (!resultado.success) {
      return c.json({ error: resultado.error.issues[0]?.message ?? 'Datos inválidos' }, 400)
    }
  })
}
