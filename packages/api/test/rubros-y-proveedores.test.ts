import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prepararApi, type Api } from './ayudas'

describe('rubros', () => {
  let api: Api
  beforeEach(async () => {
    api = await prepararApi()
  })
  afterEach(() => api.cerrar())

  it('alta, cambio de nombre y baja', async () => {
    const alta = await api.pedir('POST', '/api/rubros', { nombre: ' Bebidas ' })
    expect(alta.status).toBe(201)
    expect(alta.json).toMatchObject({ id: expect.any(String), nombre: 'Bebidas', activo: true })

    const renombrado = await api.pedir('PATCH', `/api/rubros/${alta.json.id}`, { nombre: 'Bebidas sin alcohol' })
    expect(renombrado.json).toMatchObject({ nombre: 'Bebidas sin alcohol', activo: true })

    const baja = await api.pedir('PATCH', `/api/rubros/${alta.json.id}`, { activo: false })
    expect(baja.json).toMatchObject({ nombre: 'Bebidas sin alcohol', activo: false })
  })

  it('no repite nombres en el mismo comercio, sin importar mayúsculas', async () => {
    await api.pedir('POST', '/api/rubros', { nombre: 'Bebidas' })
    const repetido = await api.pedir('POST', '/api/rubros', { nombre: 'bebidas' })
    expect(repetido.status).toBe(409)
    expect(repetido.json.error).toBe('Ya hay un rubro «Bebidas»')
    expect((await api.pedirOtroComercio('POST', '/api/rubros', { nombre: 'Bebidas' })).status).toBe(201)
  })

  it('pide nombre', async () => {
    const res = await api.pedir('POST', '/api/rubros', { nombre: '' })
    expect(res.status).toBe(400)
    expect(res.json.error).toBe('Falta el nombre')
  })

  it('no se puede tocar un rubro de otro comercio', async () => {
    const { json: bebidas } = await api.pedir('POST', '/api/rubros', { nombre: 'Bebidas' })
    expect((await api.pedirOtroComercio('PATCH', `/api/rubros/${bebidas.id}`, { activo: false })).status).toBe(404)
  })
})

describe('proveedores', () => {
  let api: Api
  beforeEach(async () => {
    api = await prepararApi()
  })
  afterEach(() => api.cerrar())

  it('alta con teléfono y notas, edición y baja', async () => {
    const alta = await api.pedir('POST', '/api/proveedores', { nombre: 'Distribuidora Sur', telefono: '11 5555-0000', notas: '' })
    expect(alta.status).toBe(201)
    expect(alta.json).toMatchObject({ nombre: 'Distribuidora Sur', telefono: '11 5555-0000', notas: null, activo: true })

    const editado = await api.pedir('PATCH', `/api/proveedores/${alta.json.id}`, { notas: 'Viene los martes' })
    expect(editado.json).toMatchObject({ telefono: '11 5555-0000', notas: 'Viene los martes' })

    const baja = await api.pedir('PATCH', `/api/proveedores/${alta.json.id}`, { activo: false })
    expect(baja.json.activo).toBe(false)
  })

  it('no se puede tocar un proveedor de otro comercio', async () => {
    const { json: sur } = await api.pedir('POST', '/api/proveedores', { nombre: 'Distribuidora Sur' })
    expect((await api.pedirOtroComercio('PATCH', `/api/proveedores/${sur.id}`, { nombre: 'Mío' })).status).toBe(404)
  })
})
