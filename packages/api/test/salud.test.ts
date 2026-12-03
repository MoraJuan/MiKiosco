import { describe, expect, it } from 'vitest'
import { crearApp, type EstadoBase } from '../src/app'

function appCon(estado: EstadoBase) {
  return crearApp({ estadoDeLaBase: async () => estado })
}

describe('GET /api/salud', () => {
  it('responde aunque no haya base configurada', async () => {
    const res = await appCon('sin configurar').request('/api/salud')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, base: 'sin configurar' })
  })

  it('informa si la base anda', async () => {
    const res = await appCon('ok').request('/api/salud')
    expect(await res.json()).toEqual({ ok: true, base: 'ok' })
  })
})
