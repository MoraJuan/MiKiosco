import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CONTRASENA_EMPLEADO, prepararApi, type Api } from './ayudas'

describe('actualización masiva de precios', () => {
  let api: Api
  beforeEach(async () => {
    api = await prepararApi()
  })
  afterEach(() => api.cerrar())

  const crearProducto = async (datos: Record<string, unknown>) => {
    const res = await api.pedir('POST', '/api/productos', datos)
    if (res.status !== 201) throw new Error(res.json.error)
    return res.json as { id: string; actualizadoEn: string }
  }

  it('aplica los precios finales, los baja en la sincronización y deja el historial', async () => {
    const coca = await crearProducto({ nombre: 'Coca', codigos: ['779'], costoCentavos: 100000, margenPorcentaje: 40 })
    const pepsi = await crearProducto({ nombre: 'Pepsi', precioCentavos: 120000 })

    const res = await api.pedir('POST', '/api/precios/actualizaciones', {
      descripcion: 'Aumento 10% sobre costo',
      cambios: [
        { productoId: coca.id, costoCentavos: 110000, margenPorcentaje: 40, precioCentavos: 154000 },
        { productoId: pepsi.id, costoCentavos: null, margenPorcentaje: null, precioCentavos: 132000 }
      ]
    })
    expect(res.status).toBe(201)
    expect(res.json).toMatchObject({ id: expect.any(String), actualizados: 2, creados: 0 })

    const catalogo = await api.pedir('GET', `/api/catalogo?desde=${encodeURIComponent(coca.actualizadoEn)}`)
    const porNombre = Object.fromEntries(catalogo.json.productos.map((p: any) => [p.nombre, p]))
    expect(porNombre.Coca).toMatchObject({ costoCentavos: 110000, margenPorcentaje: 40, precioCentavos: 154000 })
    expect(porNombre.Pepsi).toMatchObject({ precioCentavos: 132000 })

    const lista = await api.pedir('GET', '/api/precios/actualizaciones')
    expect(lista.json.actualizaciones).toEqual([
      { id: res.json.id, descripcion: 'Aumento 10% sobre costo', fecha: expect.any(String), usuario: 'Pepe', productos: 2 }
    ])

    const detalle = await api.pedir('GET', `/api/precios/actualizaciones/${res.json.id}`)
    expect(detalle.json.cambios).toEqual([
      {
        productoId: coca.id,
        nombre: 'Coca',
        nuevo: false,
        costoAntesCentavos: 100000,
        precioAntesCentavos: 140000,
        costoDespuesCentavos: 110000,
        precioDespuesCentavos: 154000
      },
      {
        productoId: pepsi.id,
        nombre: 'Pepsi',
        nuevo: false,
        costoAntesCentavos: null,
        precioAntesCentavos: 120000,
        costoDespuesCentavos: null,
        precioDespuesCentavos: 132000
      }
    ])
  })

  it('da de alta los productos nuevos de una lista, con su proveedor', async () => {
    const proveedor = await api.pedir('POST', '/api/proveedores', { nombre: 'Distribuidora Sur' })
    const res = await api.pedir('POST', '/api/precios/actualizaciones', {
      descripcion: 'Lista Distribuidora Sur',
      cambios: [],
      nuevos: [
        { nombre: 'Fanta 500', codigos: ['555'], proveedorId: proveedor.json.id, costoCentavos: 80000, margenPorcentaje: 50, precioCentavos: 120000 }
      ]
    })
    expect(res.status).toBe(201)
    expect(res.json.creados).toBe(1)

    const catalogo = await api.pedir('GET', '/api/catalogo')
    expect(catalogo.json.productos).toEqual([
      expect.objectContaining({ nombre: 'Fanta 500', codigos: ['555'], proveedorId: proveedor.json.id, precioCentavos: 120000 })
    ])
    const detalle = await api.pedir('GET', `/api/precios/actualizaciones/${res.json.id}`)
    expect(detalle.json.cambios).toEqual([expect.objectContaining({ nombre: 'Fanta 500', nuevo: true, precioAntesCentavos: null })])
  })

  it('todo o nada: un código nuevo que ya existe no cambia ningún precio', async () => {
    const coca = await crearProducto({ nombre: 'Coca', codigos: ['779'], precioCentavos: 100000 })
    const res = await api.pedir('POST', '/api/precios/actualizaciones', {
      descripcion: 'Lista',
      cambios: [{ productoId: coca.id, costoCentavos: null, margenPorcentaje: null, precioCentavos: 200000 }],
      nuevos: [{ nombre: 'Otra Coca', codigos: ['779'], precioCentavos: 1000 }]
    })
    expect(res.status).toBe(409)
    expect(res.json.error).toBe('El código 779 ya es de «Coca»')
    const catalogo = await api.pedir('GET', '/api/catalogo')
    expect(catalogo.json.productos[0].precioCentavos).toBe(100000)
  })

  it('no toca productos de otro comercio', async () => {
    const ajeno = await api.pedirOtroComercio('POST', '/api/productos', { nombre: 'Ajeno', precioCentavos: 1000 })
    const res = await api.pedir('POST', '/api/precios/actualizaciones', {
      descripcion: 'x',
      cambios: [{ productoId: ajeno.json.id, costoCentavos: null, margenPorcentaje: null, precioCentavos: 1 }]
    })
    expect(res.status).toBe(400)
    const catalogo = await api.pedirOtroComercio('GET', '/api/catalogo')
    expect(catalogo.json.productos[0].precioCentavos).toBe(1000)
  })

  it('el historial de un comercio no se ve desde otro', async () => {
    const coca = await crearProducto({ nombre: 'Coca', precioCentavos: 100000 })
    const res = await api.pedir('POST', '/api/precios/actualizaciones', {
      descripcion: 'x',
      cambios: [{ productoId: coca.id, costoCentavos: null, margenPorcentaje: null, precioCentavos: 110000 }]
    })
    expect((await api.pedirOtroComercio('GET', `/api/precios/actualizaciones/${res.json.id}`)).status).toBe(404)
    expect((await api.pedirOtroComercio('GET', '/api/precios/actualizaciones')).json.actualizaciones).toEqual([])
  })

  it('solo el dueño puede actualizar precios y ver el historial', async () => {
    const sesion = await api.entrar('lucia', CONTRASENA_EMPLEADO)
    const empleado = api.pedirConSesion(sesion)
    const coca = await crearProducto({ nombre: 'Coca', precioCentavos: 100000 })
    const cuerpo = {
      descripcion: 'x',
      cambios: [{ productoId: coca.id, costoCentavos: null, margenPorcentaje: null, precioCentavos: 1 }]
    }
    expect((await empleado('POST', '/api/precios/actualizaciones', cuerpo)).status).toBe(403)
    expect((await empleado('GET', '/api/precios/actualizaciones')).status).toBe(403)
    expect((await api.pedirSinSesion('POST', '/api/precios/actualizaciones', cuerpo)).status).toBe(403)
  })

  it('valida lo que llega', async () => {
    const res = await api.pedir('POST', '/api/precios/actualizaciones', { descripcion: 'x', cambios: [] })
    expect(res.status).toBe(400)
    expect(res.json.error).toBe('No hay precios para cambiar')
  })

  it('mil productos se actualizan de una vez', async () => {
    const cuerpos = Array.from({ length: 1000 }, (_, i) => ({ nombre: `Producto ${i}`, codigos: [`c${i}`], precioCentavos: 100000 }))
    const alta = await api.pedir('POST', '/api/precios/actualizaciones', { descripcion: 'Alta', cambios: [], nuevos: cuerpos })
    expect(alta.status).toBe(201)
    const { json } = await api.pedir('GET', '/api/catalogo')
    const inicio = Date.now()
    const res = await api.pedir('POST', '/api/precios/actualizaciones', {
      descripcion: 'Aumento 5%',
      cambios: json.productos.map((p: any) => ({ productoId: p.id, costoCentavos: null, margenPorcentaje: null, precioCentavos: 105000 }))
    })
    expect(res.status).toBe(201)
    expect(res.json.actualizados).toBe(1000)
    expect(Date.now() - inicio).toBeLessThan(10_000)
    const despues = await api.pedir('GET', '/api/catalogo')
    expect(despues.json.productos.every((p: any) => p.precioCentavos === 105000)).toBe(true)
  }, 30_000)
})
