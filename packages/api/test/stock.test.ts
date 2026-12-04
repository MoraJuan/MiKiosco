import { agregarAlCarrito, anularVenta, carritoVacio, cerrarVenta, iniciarCobro, registrarPago, uuidV7, type Venta } from '@kiosco/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { registrarCaja } from '../src/cajas'
import { CONTRASENA_EMPLEADO, prepararApi, type Api } from './ayudas'

type Producto = { id: string; nombre: string; precioCentavos: number }

const momento = (hora: number, minuto = 0) => Date.UTC(2026, 11, 4, hora, minuto)

function venta(producto: Producto, hora: number, cantidad = 1): Venta {
  const total = producto.precioCentavos * cantidad
  const cobro = registrarPago(iniciarCobro(total), 'efectivo', total)
  if (!cobro.ok) throw new Error(cobro.error)
  const r = cerrarVenta(agregarAlCarrito(carritoVacio, producto, cantidad), cobro.cobro, { ahora: momento(hora) })
  if (!r.ok) throw new Error(r.error)
  return JSON.parse(JSON.stringify(r.venta))
}

const carga = (tipo: 'ingreso' | 'conteo', hora: number, renglones: { productoId: string; cantidad: number; costoCentavos?: number }[]) => ({
  tipo,
  fecha: new Date(momento(hora)).toISOString(),
  renglones: renglones.map((r) => ({ id: uuidV7(), ...r }))
})

describe('stock', () => {
  let api: Api
  let yerba: Producto
  let azucar: Producto

  const stockDe = async (id: string) => {
    const { json } = await api.pedir('GET', '/api/catalogo')
    return json.productos.find((p: { id: string }) => p.id === id).stock as number | null
  }

  beforeEach(async () => {
    api = await prepararApi()
    yerba = (await api.pedir('POST', '/api/productos', { nombre: 'Yerba 1 kg', precioCentavos: 400000, stockMinimo: 5 })).json
    azucar = (await api.pedir('POST', '/api/productos', { nombre: 'Azúcar 1 kg', precioCentavos: 150000 })).json
  })
  afterEach(() => api.cerrar())

  it('un producto sin ingresos ni conteos no lleva stock, y venderlo no cambia eso', async () => {
    await api.pedirSinSesion('POST', '/api/ventas', { ventas: [venta(azucar, 10)] })
    expect(await stockDe(azucar.id)).toBeNull()
  })

  it('un ingreso suma, cada venta resta y una anulación devuelve', async () => {
    const res = await api.pedir('POST', '/api/stock/cargas', carga('ingreso', 9, [{ productoId: yerba.id, cantidad: 12 }]))
    expect(res.status).toBe(201)
    expect(res.json.productos).toEqual([{ id: yerba.id, stock: 12 }])

    const v = venta(yerba, 10, 3)
    await api.pedirSinSesion('POST', '/api/ventas', { ventas: [v, venta(yerba, 11, 2)] })
    expect(await stockDe(yerba.id)).toBe(7)

    const r = anularVenta(v, { ahora: momento(12) })
    if (!r.ok) throw new Error(r.error)
    await api.pedirSinSesion('POST', '/api/ventas', { ventas: [JSON.parse(JSON.stringify(r.venta))] })
    expect(await stockDe(yerba.id)).toBe(10)
  })

  it('un conteo fija el stock: no cuenta lo vendido antes de él, aunque llegue después', async () => {
    await api.pedir('POST', '/api/stock/cargas', carga('ingreso', 8, [{ productoId: yerba.id, cantidad: 20 }]))
    await api.pedir('POST', '/api/stock/cargas', carga('conteo', 12, [{ productoId: yerba.id, cantidad: 9 }]))
    // Una venta de las 10 que la caja sube recién ahora: el conteo de las 12 ya la tenía en cuenta.
    await api.pedirSinSesion('POST', '/api/ventas', { ventas: [venta(yerba, 10, 4), venta(yerba, 13, 1)] })
    expect(await stockDe(yerba.id)).toBe(8)
  })

  it('dos cajas que vendieron sin conexión terminan con el stock correcto al sincronizar', async () => {
    await api.pedir('POST', '/api/stock/cargas', carga('conteo', 8, [{ productoId: yerba.id, cantidad: 10 }]))
    const comercio = (await api.pedir('GET', '/api/comercio')).json
    const otraCaja = await registrarCaja(api.base.db, { comercioId: comercio.id, nombre: 'Caja 2' })
    const subirDesdeCaja2 = (ventas: Venta[]) =>
      api.app.request('/api/ventas', {
        method: 'POST',
        headers: { Authorization: `Bearer ${otraCaja.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ventas })
      })

    // Las dos venden la misma yerba sin red; la caja 2 vuelve primero aunque vendió después.
    const deCaja1 = [venta(yerba, 9, 2), venta(yerba, 11, 1)]
    const deCaja2 = [venta(yerba, 10, 3)]
    expect((await subirDesdeCaja2(deCaja2)).status).toBe(200)
    await api.pedirSinSesion('POST', '/api/ventas', { ventas: deCaja1 })
    // Y una de las cajas vuelve a mandar lo que ya había subido: no se descuenta dos veces.
    await api.pedirSinSesion('POST', '/api/ventas', { ventas: deCaja1 })

    expect(await stockDe(yerba.id)).toBe(4)
    // 4 es menos que el mínimo de 5: está en faltantes.
    const { json } = await api.pedir('GET', '/api/catalogo')
    expect(json.productos.find((p: { id: string }) => p.id === yerba.id)).toMatchObject({ stock: 4, stockMinimo: 5 })
  })

  it('mandar dos veces la misma carga no la suma dos veces', async () => {
    const ingreso = carga('ingreso', 9, [{ productoId: yerba.id, cantidad: 6 }])
    await api.pedir('POST', '/api/stock/cargas', ingreso)
    const otraVez = await api.pedir('POST', '/api/stock/cargas', ingreso)
    expect(otraVez.status).toBe(201)
    expect(await stockDe(yerba.id)).toBe(6)
  })

  it('un ingreso puede actualizar el costo, y el precio sale del margen', async () => {
    const galletitas = (
      await api.pedir('POST', '/api/productos', { nombre: 'Galletitas', costoCentavos: 100000, margenPorcentaje: 50 })
    ).json
    await api.pedir('POST', '/api/stock/cargas', carga('ingreso', 9, [{ productoId: galletitas.id, cantidad: 10, costoCentavos: 120000 }]))
    const { json } = await api.pedir('GET', '/api/catalogo')
    expect(json.productos.find((p: { id: string }) => p.id === galletitas.id)).toMatchObject({
      stock: 10,
      costoCentavos: 120000,
      precioCentavos: 180000
    })
  })

  it('el empleado carga mercadería pero no costos; sin sesión no se puede', async () => {
    const pedirEmpleado = api.pedirConSesion(await api.entrar('lucia', CONTRASENA_EMPLEADO))
    expect((await pedirEmpleado('POST', '/api/stock/cargas', carga('ingreso', 9, [{ productoId: yerba.id, cantidad: 2 }]))).status).toBe(201)
    const conCosto = await pedirEmpleado('POST', '/api/stock/cargas', carga('ingreso', 9, [{ productoId: yerba.id, cantidad: 2, costoCentavos: 1 }]))
    expect(conCosto.status).toBe(403)
    expect((await api.pedirSinSesion('POST', '/api/stock/cargas', carga('ingreso', 9, [{ productoId: yerba.id, cantidad: 2 }]))).status).toBe(403)
    expect(await stockDe(yerba.id)).toBe(2)
  })

  it('no se carga mercadería de productos de otro comercio', async () => {
    const res = await api.pedirOtroComercio('POST', '/api/stock/cargas', carga('ingreso', 9, [{ productoId: yerba.id, cantidad: 5 }]))
    expect(res.status).toBe(400)
    expect(await stockDe(yerba.id)).toBeNull()
  })

  it('el stock mínimo se carga y se edita con el producto', async () => {
    const res = await api.pedir('PATCH', `/api/productos/${azucar.id}`, { stockMinimo: 8 })
    expect(res.json).toMatchObject({ stockMinimo: 8, stock: null })
  })
})
