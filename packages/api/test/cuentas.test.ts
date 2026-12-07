import {
  agregarAlCarrito,
  anularVenta,
  carritoVacio,
  cerrarVenta,
  editarCliente,
  historialDeCuenta,
  iniciarCobro,
  nuevoCliente,
  nuevoPagoDeCuenta,
  registrarPago,
  saldoDeCuenta,
  type Cliente,
  type MedioDePago,
  type MovimientoDeCuenta,
  type Venta
} from '@kiosco/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prepararApi, type Api } from './ayudas'

const HORA = (h: number, m = 0) => Date.UTC(2026, 11, 7, h, m)
const json = <T>(x: T): T => JSON.parse(JSON.stringify(x))

function cliente(nombre: string, ahora = HORA(9)): Cliente {
  const r = nuevoCliente({ nombre, telefono: '11 5555-0000' }, { ahora })
  if (!r.ok) throw new Error(r.error)
  return json(r.cliente)
}

function ventaFiada(producto: { id: string; nombre: string; precioCentavos: number }, clienteId: string, ahora: number, pagos: [MedioDePago, number?][] = [['cuenta_corriente']]): Venta {
  let cobro = iniciarCobro(producto.precioCentavos)
  for (const [medio, monto] of pagos) {
    const r = registrarPago(cobro, medio, monto)
    if (!r.ok) throw new Error(r.error)
    cobro = r.cobro
  }
  const r = cerrarVenta(agregarAlCarrito(carritoVacio, producto), cobro, { ahora, clienteId })
  if (!r.ok) throw new Error(r.error)
  return json(r.venta)
}

function pago(c: Cliente, monto: number, saldo: number, ahora: number, medio: 'efectivo' | 'qr' = 'efectivo'): MovimientoDeCuenta {
  const r = nuevoPagoDeCuenta(c, { montoCentavos: monto, medio, saldoCentavos: saldo, turnoId: null }, { ahora })
  if (!r.ok) throw new Error(r.error)
  return json(r.movimiento)
}

describe('cuenta corriente', () => {
  let api: Api
  let coca: { id: string; nombre: string; precioCentavos: number }
  beforeEach(async () => {
    api = await prepararApi()
    coca = (await api.pedir('POST', '/api/productos', { nombre: 'Coca-Cola 500 ml', precioCentavos: 150000 })).json
  })
  afterEach(() => api.cerrar())

  const movimientosDe = async (clienteId: string): Promise<MovimientoDeCuenta[]> =>
    (await api.pedir('GET', '/api/cuentas')).json.movimientos.filter((m: MovimientoDeCuenta) => m.clienteId === clienteId)

  it('una venta fiada y dos pagos parciales dejan el saldo correcto en el historial', async () => {
    const marta = cliente('Marta')
    expect(await api.pedirSinSesion('POST', '/api/cuentas', { clientes: [marta], pagos: [] })).toMatchObject({
      status: 200,
      json: { guardados: [marta.id], rechazados: [] }
    })
    const venta = ventaFiada(coca, marta.id, HORA(10))
    expect((await api.pedirSinSesion('POST', '/api/ventas', { ventas: [venta] })).json).toEqual({ guardadas: [venta.id], rechazadas: [] })

    const p1 = pago(marta, 50000, 150000, HORA(11))
    const p2 = pago(marta, 30000, 100000, HORA(12), 'qr')
    expect((await api.pedirSinSesion('POST', '/api/cuentas', { clientes: [], pagos: [p1, p2] })).json).toEqual({
      guardados: [p1.id, p2.id],
      rechazados: []
    })

    const historial = historialDeCuenta(await movimientosDe(marta.id))
    expect(historial.map((m) => [m.ventaId, m.montoCentavos, m.medio, m.saldoCentavos])).toEqual([
      [venta.id, 150000, null, 150000],
      [null, -50000, 'efectivo', 100000],
      [null, -30000, 'qr', 70000]
    ])
    // La deuda se anota con el id del pago de la venta: el mismo que anota la caja.
    expect(historial[0]!.id).toBe(venta.pagos[0]!.id)
  })

  it('subir dos veces no duplica pagos ni deudas', async () => {
    const marta = cliente('Marta')
    const venta = ventaFiada(coca, marta.id, HORA(10))
    const p1 = pago(marta, 10000, 150000, HORA(11))
    await api.pedir('POST', '/api/cuentas', { clientes: [marta], pagos: [p1] })
    await api.pedir('POST', '/api/ventas', { ventas: [venta] })
    expect((await api.pedir('POST', '/api/cuentas', { clientes: [marta], pagos: [p1] })).json.guardados).toEqual([marta.id, p1.id])
    await api.pedir('POST', '/api/ventas', { ventas: [venta] })
    expect(saldoDeCuenta(await movimientosDe(marta.id))).toBe(140000)
  })

  it('anular una venta fiada baja la deuda', async () => {
    const marta = cliente('Marta')
    await api.pedir('POST', '/api/cuentas', { clientes: [marta], pagos: [] })
    const venta = ventaFiada(coca, marta.id, HORA(10), [['efectivo', 50000], ['cuenta_corriente']])
    const r = anularVenta(venta, { ahora: HORA(10, 5) })
    if (!r.ok) throw new Error(r.error)
    await api.pedir('POST', '/api/ventas', { ventas: [venta, json(r.venta)] })
    expect((await movimientosDe(marta.id)).map((m) => m.montoCentavos).sort()).toEqual([-100000, 100000])
  })

  it('una venta o un pago con un cliente que todavía no subió se rechaza y entra después', async () => {
    const marta = cliente('Marta')
    const venta = ventaFiada(coca, marta.id, HORA(10))
    const p1 = pago(marta, 10000, 150000, HORA(11))
    expect((await api.pedir('POST', '/api/ventas', { ventas: [venta] })).json).toEqual({
      guardadas: [],
      rechazadas: [{ id: venta.id, motivo: 'El cliente de la venta todavía no está en la nube' }]
    })
    expect((await api.pedir('POST', '/api/cuentas', { clientes: [], pagos: [p1] })).json.rechazados).toEqual([
      { id: p1.id, motivo: 'El cliente del pago todavía no está en la nube' }
    ])
    // El cliente en el mismo lote que su pago alcanza.
    expect((await api.pedir('POST', '/api/cuentas', { clientes: [marta], pagos: [p1] })).json.guardados).toEqual([marta.id, p1.id])
    expect((await api.pedir('POST', '/api/ventas', { ventas: [venta] })).json.guardadas).toEqual([venta.id])
  })

  it('la API rechaza una venta fiada sin cliente', async () => {
    const venta = ventaFiada(coca, cliente('Marta').id, HORA(10))
    const res = await api.pedir('POST', '/api/ventas', { ventas: [{ ...venta, clienteId: null }] })
    expect(res.status).toBe(400)
  })

  it('una edición vieja no pisa una más nueva', async () => {
    const marta = cliente('Marta', HORA(9))
    const nueva = editarCliente(marta, { nombre: 'Marta Gómez' }, { ahora: HORA(11) })
    const vieja = editarCliente(marta, { telefono: null }, { ahora: HORA(10) })
    if (!nueva.ok || !vieja.ok) throw new Error()
    await api.pedir('POST', '/api/cuentas', { clientes: [marta], pagos: [] })
    await api.pedir('POST', '/api/cuentas', { clientes: [json(nueva.cliente)], pagos: [] })
    await api.pedir('POST', '/api/cuentas', { clientes: [json(vieja.cliente)], pagos: [] })
    const { clientes } = (await api.pedir('GET', '/api/cuentas')).json
    expect(clientes).toEqual([{ ...marta, nombre: 'Marta Gómez', actualizadoEn: new Date(HORA(11)).toISOString() }])
  })

  it('cada comercio ve solo sus clientes, y no puede usar el id de un cliente ajeno', async () => {
    const marta = cliente('Marta')
    await api.pedir('POST', '/api/cuentas', { clientes: [marta], pagos: [] })
    expect((await api.pedirOtroComercio('GET', '/api/cuentas')).json).toMatchObject({ clientes: [], movimientos: [] })
    expect((await api.pedirOtroComercio('POST', '/api/cuentas', { clientes: [marta], pagos: [] })).json.rechazados).toEqual([
      { id: marta.id, motivo: 'Ya existe un cliente con ese id' }
    ])
    const ajena = ventaFiada(coca, marta.id, HORA(10))
    expect((await api.pedirOtroComercio('POST', '/api/ventas', { ventas: [{ ...ajena, items: ajena.items.map((i) => ({ ...i, productoId: null })) }] })).json.rechazadas).toEqual([
      { id: ajena.id, motivo: 'El cliente de la venta todavía no está en la nube' }
    ])
  })

  it('con `desde` baja solo lo que cambió después, y `hasta` sirve para la próxima vez', async () => {
    const marta = cliente('Marta')
    await api.pedir('POST', '/api/cuentas', { clientes: [marta], pagos: [] })
    const primera = (await api.pedir('GET', '/api/cuentas')).json
    expect(primera.clientes).toHaveLength(1)
    expect(Date.parse(primera.hasta)).toBeLessThan(Date.now())
    const enUnRato = new Date(Date.now() + 60_000).toISOString()
    expect((await api.pedir('GET', `/api/cuentas?desde=${enUnRato}`)).json).toMatchObject({ clientes: [], movimientos: [] })
  })
})
