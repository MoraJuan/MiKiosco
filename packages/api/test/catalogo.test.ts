import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { productos, rubros } from '../src/db/esquema'
import { prepararApi, type Api } from './ayudas'

describe('GET /api/catalogo', () => {
  let api: Api
  beforeEach(async () => {
    api = await prepararApi()
  })
  afterEach(() => api.cerrar())

  it('sin `desde` devuelve todo el catálogo del comercio, con la hora del servidor para la próxima vez', async () => {
    const { json: bebidas } = await api.pedir('POST', '/api/rubros', { nombre: 'Bebidas' })
    const { json: sur } = await api.pedir('POST', '/api/proveedores', { nombre: 'Distribuidora Sur' })
    await api.pedir('POST', '/api/productos', { codigos: ['779'], nombre: 'Coca-Cola 500 ml', precioCentavos: 150000, rubroId: bebidas.id })

    const antes = Date.now()
    const res = await api.pedir('GET', '/api/catalogo')
    expect(res.status).toBe(200)
    expect(res.json.productos).toMatchObject([{ nombre: 'Coca-Cola 500 ml', codigos: ['779'], rubroId: bebidas.id }])
    expect(res.json.rubros).toMatchObject([{ id: bebidas.id, nombre: 'Bebidas', activo: true }])
    expect(res.json.proveedores).toMatchObject([{ id: sur.id, nombre: 'Distribuidora Sur' }])
    // `hasta` es un poco anterior a ahora, para que la próxima sincronización se superponga con esta.
    const hasta = Date.parse(res.json.hasta)
    expect(hasta).toBeLessThanOrEqual(antes)
    expect(hasta).toBeGreaterThan(antes - 5 * 60_000)
  })

  it('con `desde` devuelve solo lo que cambió después, bajas incluidas', async () => {
    const { json: viejo } = await api.pedir('POST', '/api/productos', { nombre: 'Producto viejo', precioCentavos: 100 })
    const { json: dadoDeBaja } = await api.pedir('POST', '/api/productos', { nombre: 'Se da de baja', precioCentavos: 100 })
    const { json: rubroViejo } = await api.pedir('POST', '/api/rubros', { nombre: 'Rubro viejo' })
    // Todo lo cargado hasta acá pasa a ser de hace una hora.
    const haceUnaHora = new Date(Date.now() - 3_600_000)
    await api.base.db.update(productos).set({ actualizadoEn: haceUnaHora })
    await api.base.db.update(rubros).set({ actualizadoEn: haceUnaHora })

    const desde = new Date(Date.now() - 600_000).toISOString()
    await api.pedir('PATCH', `/api/productos/${dadoDeBaja.id}`, { activo: false })
    await api.pedir('POST', '/api/productos', { nombre: 'Producto nuevo', precioCentavos: 100 })

    const res = await api.pedir('GET', `/api/catalogo?desde=${encodeURIComponent(desde)}`)
    const nombres = res.json.productos.map((p: { nombre: string }) => p.nombre).sort()
    expect(nombres).toEqual(['Producto nuevo', 'Se da de baja'])
    expect(res.json.productos.find((p: { id: string }) => p.id === dadoDeBaja.id).activo).toBe(false)
    expect(res.json.productos.some((p: { id: string }) => p.id === viejo.id)).toBe(false)
    expect(res.json.rubros.some((r: { id: string }) => r.id === rubroViejo.id)).toBe(false)
  })

  it('sacarle un código a un producto lo hace volver a bajar, con sus códigos nuevos', async () => {
    const { json: coca } = await api.pedir('POST', '/api/productos', { codigos: ['779', '780'], nombre: 'Coca', precioCentavos: 100 })
    await api.base.db.update(productos).set({ actualizadoEn: new Date(Date.now() - 3_600_000) }).where(eq(productos.id, coca.id))
    const desde = new Date(Date.now() - 600_000).toISOString()
    await api.pedir('PATCH', `/api/productos/${coca.id}`, { codigos: ['780'] })

    const res = await api.pedir('GET', `/api/catalogo?desde=${encodeURIComponent(desde)}`)
    expect(res.json.productos).toMatchObject([{ id: coca.id, codigos: ['780'] }])
  })

  it('cada comercio ve solo su catálogo', async () => {
    await api.pedir('POST', '/api/rubros', { nombre: 'Bebidas' })
    await api.pedir('POST', '/api/proveedores', { nombre: 'Distribuidora Sur' })
    await api.pedir('POST', '/api/productos', { nombre: 'Coca-Cola 500 ml', precioCentavos: 150000 })
    await api.pedirOtroComercio('POST', '/api/productos', { nombre: 'Yerba 1 kg', precioCentavos: 500000 })

    const otro = await api.pedirOtroComercio('GET', '/api/catalogo?comercioId=cualquiera')
    expect(otro.json.productos).toMatchObject([{ nombre: 'Yerba 1 kg' }])
    expect(otro.json.productos).toHaveLength(1)
    expect(otro.json.rubros).toEqual([])
    expect(otro.json.proveedores).toEqual([])
  })

  it('rechaza un `desde` que no es una fecha', async () => {
    const res = await api.pedir('GET', '/api/catalogo?desde=ayer')
    expect(res.status).toBe(400)
    expect(res.json.error).toMatch(/fecha/)
  })

  it('sin token responde 401', async () => {
    expect((await api.app.request('/api/catalogo')).status).toBe(401)
  })
})
