import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prepararApi, type Api } from './ayudas'

describe('productos', () => {
  let api: Api
  beforeEach(async () => {
    api = await prepararApi()
  })
  afterEach(() => api.cerrar())

  it('alta rápida: código, nombre y precio', async () => {
    const res = await api.pedir('POST', '/api/productos', {
      codigos: ['7790895000997'],
      nombre: 'Coca-Cola 500 ml',
      precioCentavos: 150000
    })
    expect(res.status).toBe(201)
    expect(res.json).toMatchObject({
      id: expect.any(String),
      nombre: 'Coca-Cola 500 ml',
      codigos: ['7790895000997'],
      precioCentavos: 150000,
      costoCentavos: null,
      margenPorcentaje: null,
      rubroId: null,
      proveedorId: null,
      accesoDirecto: false,
      activo: true,
      actualizadoEn: expect.any(String)
    })
  })

  it('con costo y margen calcula el precio, redondeado hacia arriba a $10', async () => {
    const res = await api.pedir('POST', '/api/productos', { nombre: 'Alfajor', costoCentavos: 91450, margenPorcentaje: 35 })
    expect(res.status).toBe(201)
    expect(res.json).toMatchObject({ costoCentavos: 91450, margenPorcentaje: 35, precioCentavos: 124000 })
  })

  it('sin precio, ni costo y margen, responde 400 con un mensaje para mostrar', async () => {
    const res = await api.pedir('POST', '/api/productos', { nombre: 'Alfajor', costoCentavos: 91450 })
    expect(res.status).toBe(400)
    expect(res.json.error).toMatch(/precio/i)
  })

  it('un producto sin código, con acceso directo para la venta', async () => {
    const res = await api.pedir('POST', '/api/productos', { nombre: 'Pan francés x kg', precioCentavos: 250000, accesoDirecto: true })
    expect(res.status).toBe(201)
    expect(res.json).toMatchObject({ codigos: [], accesoDirecto: true })
  })

  it('un código que ya tiene otro producto del comercio da un error claro', async () => {
    await api.pedir('POST', '/api/productos', { codigos: ['779'], nombre: 'Coca-Cola 500 ml', precioCentavos: 150000 })
    const res = await api.pedir('POST', '/api/productos', { codigos: ['111', '779'], nombre: 'Pepsi 500 ml', precioCentavos: 140000 })
    expect(res.status).toBe(409)
    expect(res.json.error).toBe('El código 779 ya es de «Coca-Cola 500 ml»')
  })

  it('el mismo código puede estar en otro comercio', async () => {
    await api.pedir('POST', '/api/productos', { codigos: ['779'], nombre: 'Coca-Cola 500 ml', precioCentavos: 150000 })
    const res = await api.pedirOtroComercio('POST', '/api/productos', { codigos: ['779'], nombre: 'Coca 500', precioCentavos: 160000 })
    expect(res.status).toBe(201)
  })

  it('editar reemplaza los códigos y libera los que se sacaron', async () => {
    const { json: coca } = await api.pedir('POST', '/api/productos', { codigos: ['779', '780'], nombre: 'Coca-Cola 500 ml', precioCentavos: 150000 })
    const editada = await api.pedir('PATCH', `/api/productos/${coca.id}`, { codigos: ['780', '781'] })
    expect(editada.status).toBe(200)
    expect(editada.json.codigos).toEqual(['780', '781'])

    const otra = await api.pedir('POST', '/api/productos', { codigos: ['779'], nombre: 'Coca-Cola retornable', precioCentavos: 120000 })
    expect(otra.status).toBe(201)
    // Volver a mandar sus propios códigos no choca consigo mismo.
    expect((await api.pedir('PATCH', `/api/productos/${coca.id}`, { codigos: ['780', '781'], nombre: 'Coca 500' })).status).toBe(200)
  })

  it('cambiar el costo recalcula el precio con el margen que tenía', async () => {
    const { json: alfajor } = await api.pedir('POST', '/api/productos', { nombre: 'Alfajor', costoCentavos: 100000, margenPorcentaje: 40 })
    const res = await api.pedir('PATCH', `/api/productos/${alfajor.id}`, { costoCentavos: 120000 })
    expect(res.json).toMatchObject({ costoCentavos: 120000, margenPorcentaje: 40, precioCentavos: 168000 })
  })

  it('dar de baja no lo borra: queda inactivo', async () => {
    const { json: coca } = await api.pedir('POST', '/api/productos', { codigos: ['779'], nombre: 'Coca-Cola 500 ml', precioCentavos: 150000 })
    const res = await api.pedir('PATCH', `/api/productos/${coca.id}`, { activo: false })
    expect(res.json).toMatchObject({ activo: false, nombre: 'Coca-Cola 500 ml', codigos: ['779'] })
    const catalogo = await api.pedir('GET', '/api/catalogo')
    expect(catalogo.json.productos).toMatchObject([{ id: coca.id, activo: false }])
  })

  it('usa rubro y proveedor del comercio, nunca los de otro', async () => {
    const { json: bebidas } = await api.pedir('POST', '/api/rubros', { nombre: 'Bebidas' })
    const { json: distribuidora } = await api.pedir('POST', '/api/proveedores', { nombre: 'Distribuidora Sur' })
    const conAmbos = await api.pedir('POST', '/api/productos', {
      nombre: 'Coca-Cola 500 ml',
      precioCentavos: 150000,
      rubroId: bebidas.id,
      proveedorId: distribuidora.id
    })
    expect(conAmbos.json).toMatchObject({ rubroId: bebidas.id, proveedorId: distribuidora.id })

    const ajeno = await api.pedirOtroComercio('POST', '/api/productos', { nombre: 'Coca', precioCentavos: 1, rubroId: bebidas.id })
    expect(ajeno.status).toBe(400)
    expect(ajeno.json.error).toBe('El rubro elegido no existe')
    const ajenoProveedor = await api.pedirOtroComercio('POST', '/api/productos', { nombre: 'Coca', precioCentavos: 1, proveedorId: distribuidora.id })
    expect(ajenoProveedor.status).toBe(400)
  })

  it('no se puede editar un producto de otro comercio', async () => {
    const { json: coca } = await api.pedir('POST', '/api/productos', { nombre: 'Coca-Cola 500 ml', precioCentavos: 150000 })
    const res = await api.pedirOtroComercio('PATCH', `/api/productos/${coca.id}`, { precioCentavos: 1 })
    expect(res.status).toBe(404)
    expect((await api.pedir('PATCH', '/api/productos/no-es-un-id', { precioCentavos: 1 })).status).toBe(404)
    const catalogo = await api.pedir('GET', '/api/catalogo')
    expect(catalogo.json.productos[0].precioCentavos).toBe(150000)
  })

  it('sin token no deja cargar', async () => {
    const res = await api.app.request('/api/productos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre: 'Coca', precioCentavos: 1 })
    })
    expect(res.status).toBe(401)
  })
})
