import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { crearApp } from '../src/app'
import { registrarCaja } from '../src/cajas'
import { abrirBase, type Base } from '../src/db'
import { cajas, comercios } from '../src/db/esquema'

describe('GET /api/comercio', () => {
  let base: Base
  let app: ReturnType<typeof crearApp>

  beforeEach(async () => {
    base = await abrirBase({ enMemoria: true })
    app = crearApp({ db: base.db })
  })

  afterEach(async () => {
    await base.cerrar()
  })

  it('sin token responde 401', async () => {
    const res = await app.request('/api/comercio')
    expect(res.status).toBe(401)
  })

  it('con un token que no es de ninguna caja responde 401', async () => {
    const res = await app.request('/api/comercio', { headers: { Authorization: 'Bearer token-inventado' } })
    expect(res.status).toBe(401)
  })

  it('una caja desactivada responde 401', async () => {
    const [comercio] = await base.db.insert(comercios).values({ nombre: 'Almacén Don Pepe' }).returning()
    const caja = await registrarCaja(base.db, { comercioId: comercio!.id, nombre: 'Caja vieja' })
    await base.db.update(cajas).set({ activa: false }).where(eq(cajas.id, caja.cajaId))

    const res = await app.request('/api/comercio', { headers: { Authorization: `Bearer ${caja.token}` } })
    expect(res.status).toBe(401)
  })

  it('cada caja lee solo su comercio, aunque pida otro', async () => {
    const [almacen, kiosco] = await base.db
      .insert(comercios)
      .values([{ nombre: 'Almacén Don Pepe' }, { nombre: 'Kiosco La Esquina' }])
      .returning()
    const cajaAlmacen = await registrarCaja(base.db, { comercioId: almacen!.id, nombre: 'Caja 1' })
    const cajaKiosco = await registrarCaja(base.db, { comercioId: kiosco!.id, nombre: 'Caja 1' })

    // La caja del almacén intenta pedir el comercio del kiosco por query y por header.
    const res = await app.request(`/api/comercio?comercioId=${kiosco!.id}`, {
      headers: { Authorization: `Bearer ${cajaAlmacen.token}`, 'X-Comercio-Id': kiosco!.id }
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ id: almacen!.id, nombre: 'Almacén Don Pepe' })

    const resKiosco = await app.request('/api/comercio', { headers: { Authorization: `Bearer ${cajaKiosco.token}` } })
    expect(await resKiosco.json()).toEqual({ id: kiosco!.id, nombre: 'Kiosco La Esquina' })
  })
})
