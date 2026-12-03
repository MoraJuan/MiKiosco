import { agregarAlCarrito, anularVenta, carritoVacio, cerrarVenta, iniciarCobro, registrarPago, type Venta } from '@kiosco/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prepararApi, type Api } from './ayudas'

/** Lo que la caja guarda y sube: una venta cerrada con `core`, convertida a JSON como viaja por la red. */
function venta(producto: { id: string; nombre: string; precioCentavos: number }, minuto: number, cantidad = 1): Venta {
  const total = producto.precioCentavos * cantidad
  const cobro = registrarPago(iniciarCobro(total), 'efectivo', total + 50000)
  if (!cobro.ok) throw new Error(cobro.error)
  const r = cerrarVenta(agregarAlCarrito(carritoVacio, producto, cantidad), cobro.cobro, { ahora: Date.UTC(2026, 11, 3, 13, minuto) })
  if (!r.ok) throw new Error(r.error)
  return JSON.parse(JSON.stringify(r.venta))
}

function anulacion(original: Venta, minuto: number): Venta {
  const r = anularVenta(original, { ahora: Date.UTC(2026, 11, 3, 13, minuto) })
  if (!r.ok) throw new Error(r.error)
  return JSON.parse(JSON.stringify(r.venta))
}

const DIA = '?desde=2026-12-03T00:00:00.000Z&hasta=2026-12-04T00:00:00.000Z'

describe('ventas', () => {
  let api: Api
  let coca: { id: string; nombre: string; precioCentavos: number }
  beforeEach(async () => {
    api = await prepararApi()
    coca = (await api.pedir('POST', '/api/productos', { nombre: 'Coca-Cola 500 ml', precioCentavos: 150000 })).json
  })
  afterEach(() => api.cerrar())

  it('la caja sube un lote y la API lo devuelve igual, con ítems, pagos y vuelto', async () => {
    const v1 = venta(coca, 1, 2)
    const v2 = venta(coca, 2)

    const subida = await api.pedir('POST', '/api/ventas', { ventas: [v1, v2] })
    expect(subida.status).toBe(200)
    expect(subida.json.guardadas.sort()).toEqual([v1.id, v2.id].sort())

    const res = await api.pedir('GET', `/api/ventas${DIA}`)
    expect(res.status).toBe(200)
    expect(res.json.ventas).toEqual([
      { ...v1, cajaId: expect.any(String) },
      { ...v2, cajaId: expect.any(String) }
    ])
  })

  it('subir dos veces la misma venta no la duplica, y la segunda vez también la confirma', async () => {
    const v1 = venta(coca, 1)
    const v2 = venta(coca, 2)
    await api.pedir('POST', '/api/ventas', { ventas: [v1] })

    // La caja no se enteró de que v1 subió (se cortó la red antes de la respuesta) y la manda de nuevo con v2.
    const otraVez = await api.pedir('POST', '/api/ventas', { ventas: [v1, v2] })
    expect(otraVez.status).toBe(200)
    expect(otraVez.json).toEqual({ guardadas: [v1.id, v2.id], rechazadas: [] })

    const res = await api.pedir('GET', `/api/ventas${DIA}`)
    expect(res.json.ventas.map((v: Venta) => v.id)).toEqual([v1.id, v2.id])
    expect(res.json.ventas[0].items).toHaveLength(1)
    expect(res.json.ventas[0].pagos).toHaveLength(1)
  })

  it('un lote con una venta inválida se rechaza entero y no guarda nada', async () => {
    const buena = venta(coca, 1)
    const mala = { ...venta(coca, 2), totalCentavos: 1 }

    const res = await api.pedir('POST', '/api/ventas', { ventas: [buena, mala] })
    expect(res.status).toBe(400)
    expect(res.json.error).toMatch(/no suman el total/)
    expect((await api.pedir('GET', `/api/ventas${DIA}`)).json.ventas).toEqual([])
  })

  it('sin token de caja no se sube ni se lee nada', async () => {
    const res = await api.app.request('/api/ventas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ventas: [venta(coca, 1)] })
    })
    expect(res.status).toBe(401)
    expect((await api.app.request(`/api/ventas${DIA}`)).status).toBe(401)
  })

  it('cada comercio ve solo sus ventas', async () => {
    const delAlmacen = venta(coca, 1)
    await api.pedir('POST', '/api/ventas', { ventas: [delAlmacen] })
    const chicle = venta({ id: '0193a1b2-0000-7000-8000-0000000000aa', nombre: 'Chicle', precioCentavos: 30000 }, 2)
    const delKiosco = { ...chicle, items: chicle.items.map((i) => ({ ...i, productoId: null })) }
    await api.pedirOtroComercio('POST', '/api/ventas', { ventas: [delKiosco] })

    expect((await api.pedir('GET', `/api/ventas${DIA}`)).json.ventas.map((v: Venta) => v.id)).toEqual([delAlmacen.id])
    expect((await api.pedirOtroComercio('GET', `/api/ventas${DIA}`)).json.ventas.map((v: Venta) => v.id)).toEqual([delKiosco.id])
  })

  it('una venta con el id de una venta de otro comercio no la pisa ni la muestra', async () => {
    const original = venta(coca, 1)
    await api.pedir('POST', '/api/ventas', { ventas: [original] })
    const copia = { ...original, items: original.items.map((i) => ({ ...i, productoId: null })) }

    const res = await api.pedirOtroComercio('POST', '/api/ventas', { ventas: [copia] })
    expect(res.json).toEqual({ guardadas: [], rechazadas: [{ id: original.id, motivo: expect.any(String) }] })
    expect((await api.pedirOtroComercio('GET', `/api/ventas${DIA}`)).json.ventas).toEqual([])
    expect((await api.pedir('GET', `/api/ventas${DIA}`)).json.ventas[0].items[0].productoId).toBe(coca.id)
  })

  it('una venta que nombra un producto de otro comercio se rechaza sin frenar al resto del lote', async () => {
    const ajeno = (await api.pedirOtroComercio('POST', '/api/productos', { nombre: 'Chicle', precioCentavos: 30000 })).json
    const buena = venta(coca, 1)
    const conAjeno = venta(ajeno, 2)

    const res = await api.pedir('POST', '/api/ventas', { ventas: [buena, conAjeno] })
    expect(res.json).toEqual({ guardadas: [buena.id], rechazadas: [{ id: conAjeno.id, motivo: expect.stringMatching(/producto/) }] })
  })

  it('la caja de la venta es la del token, no una que venga en el cuerpo', async () => {
    const { json: comercio } = await api.pedir('GET', '/api/comercio')
    const v = { ...venta(coca, 1), cajaId: '0193a1b2-0000-7000-8000-0000000000bb', comercioId: comercio.id }
    await api.pedir('POST', '/api/ventas', { ventas: [v] })
    const [guardada] = (await api.pedir('GET', `/api/ventas${DIA}`)).json.ventas
    expect(guardada.cajaId).not.toBe('0193a1b2-0000-7000-8000-0000000000bb')
  })

  it('una anulación sube junto con su original o después, y una venta no se anula dos veces', async () => {
    const v1 = venta(coca, 1)
    const v2 = venta(coca, 2)
    await api.pedir('POST', '/api/ventas', { ventas: [v1] })

    const anulaV1 = anulacion(v1, 3)
    const anulaV2 = anulacion(v2, 4)
    const res = await api.pedir('POST', '/api/ventas', { ventas: [v2, anulaV1, anulaV2] })
    expect(res.json).toEqual({ guardadas: [v2.id, anulaV1.id, anulaV2.id], rechazadas: [] })

    const otraAnulacion = anulacion(v1, 5)
    const doble = await api.pedir('POST', '/api/ventas', { ventas: [otraAnulacion] })
    expect(doble.json.guardadas).toEqual([])
    expect(doble.json.rechazadas).toEqual([{ id: otraAnulacion.id, motivo: expect.stringMatching(/anulación/) }])

    const ventas = (await api.pedir('GET', `/api/ventas${DIA}`)).json.ventas
    expect(ventas.map((v: Venta) => [v.totalCentavos, v.anulaVentaId])).toEqual([
      [150000, null],
      [150000, null],
      [-150000, v1.id],
      [-150000, v2.id]
    ])
  })

  it('una anulación cuya original no subió todavía queda para el próximo intento', async () => {
    const v1 = venta(coca, 1)
    const res = await api.pedir('POST', '/api/ventas', { ventas: [anulacion(v1, 2)] })
    expect(res.json.guardadas).toEqual([])
    expect(res.json.rechazadas[0].motivo).toMatch(/todavía no está/)
  })

  it('GET /api/ventas filtra por fecha y exige el rango', async () => {
    const temprano = venta(coca, 1)
    const tarde = venta(coca, 30)
    await api.pedir('POST', '/api/ventas', { ventas: [temprano, tarde] })

    const rango = `?desde=2026-12-03T13:10:00.000Z&hasta=2026-12-03T13:30:00.000Z`
    expect((await api.pedir('GET', `/api/ventas${rango}`)).json.ventas).toEqual([])
    const hastaIncluida = `?desde=2026-12-03T13:10:00.000Z&hasta=2026-12-03T13:30:00.001Z`
    expect((await api.pedir('GET', `/api/ventas${hastaIncluida}`)).json.ventas.map((v: Venta) => v.id)).toEqual([tarde.id])
    expect((await api.pedir('GET', '/api/ventas')).status).toBe(400)
  })
})
