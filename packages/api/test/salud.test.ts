import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { crearApp } from '../src/app'
import { abrirBase, type Base } from '../src/db'

describe('GET /api/salud', () => {
  let base: Base

  beforeEach(async () => {
    base = await abrirBase({ enMemoria: true })
  })

  afterEach(async () => {
    await base.cerrar()
  })

  it('informa que la base anda, sin pedir token', async () => {
    const res = await crearApp({ db: base.db }).request('/api/salud')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, base: 'ok' })
  })

  it('sigue respondiendo si la base falla', async () => {
    const app = crearApp({ db: base.db })
    await base.cerrar()
    const res = await app.request('/api/salud')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, base: 'error' })
  })
})
