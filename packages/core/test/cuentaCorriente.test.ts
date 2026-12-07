import { describe, expect, it } from 'vitest'
import { agregarAlCarrito, carritoVacio } from '../src/carrito'
import { formatearPesos } from '../src/centavos'
import { iniciarCobro, registrarPago, type Cobro, type MedioDePago } from '../src/cobro'
import {
  clienteSchema,
  deudaDesde,
  deudores,
  editarCliente,
  historialDeCuenta,
  loteDeCuentasSchema,
  movimientosDeVenta,
  nuevoCliente,
  nuevoPagoDeCuenta,
  saldoDeCuenta,
  type Cliente,
  type MovimientoDeCuenta
} from '../src/cuentaCorriente'
import { abrirTurno, calcularArqueo, esperadoPorMedio, type Turno } from '../src/turno'
import { anularVenta, cerrarVenta, ventaSchema, type Venta } from '../src/venta'

const AHORA = Date.UTC(2026, 11, 7, 12, 0, 0)
const DIA = 86_400_000
const coca = { id: '01900000-0000-7000-8000-00000000c0ca', nombre: 'Coca-Cola 500 ml', precioCentavos: 150000 }

function cliente(nombre = 'Marta del 3°B'): Cliente {
  const r = nuevoCliente({ nombre }, { ahora: AHORA })
  if (!r.ok) throw new Error(r.error)
  return r.cliente
}

function cobrar(total: number, ...pagos: [MedioDePago, number?][]): Cobro {
  return pagos.reduce((cobro, [medio, monto]) => {
    const r = registrarPago(cobro, medio, monto)
    if (!r.ok) throw new Error(r.error)
    return r.cobro
  }, iniciarCobro(total))
}

function ventaFiada(clienteId: string, ahora = AHORA, pagos: [MedioDePago, number?][] = [['cuenta_corriente']]): Venta {
  const r = cerrarVenta(agregarAlCarrito(carritoVacio, coca), cobrar(150000, ...pagos), { ahora, clienteId })
  if (!r.ok) throw new Error(r.error)
  return r.venta
}

function pago(c: Cliente, monto: number, saldo: number, ahora = AHORA, turnoId: string | null = null, medio: 'efectivo' | 'qr' = 'efectivo') {
  const r = nuevoPagoDeCuenta(c, { montoCentavos: monto, medio, saldoCentavos: saldo, turnoId }, { ahora })
  if (!r.ok) throw new Error(r.error)
  return r.movimiento
}

describe('clientes', () => {
  it('se crean con nombre limpio, teléfono opcional e id de la caja', () => {
    const r = nuevoCliente({ nombre: '  Marta   del 3°B ', telefono: ' ' }, { ahora: AHORA })
    expect(r).toMatchObject({ ok: true, cliente: { nombre: 'Marta del 3°B', telefono: null, activo: true, actualizadoEn: '2026-12-07T12:00:00.000Z' } })
    expect(r.ok && clienteSchema.safeParse(r.cliente).success).toBe(true)
  })

  it('sin nombre no se crean', () => {
    expect(nuevoCliente({ nombre: '   ' })).toEqual({ ok: false, error: 'Escribí el nombre del cliente.' })
  })

  it('editar devuelve otro cliente con la fecha nueva y deja el teléfono si no se toca', () => {
    const original = nuevoCliente({ nombre: 'Marta', telefono: '11 5555-1234' }, { ahora: AHORA })
    if (!original.ok) throw new Error()
    const r = editarCliente(original.cliente, { nombre: 'Marta Gómez' }, { ahora: AHORA + DIA })
    expect(r).toMatchObject({ ok: true, cliente: { id: original.cliente.id, nombre: 'Marta Gómez', telefono: '11 5555-1234', actualizadoEn: '2026-12-08T12:00:00.000Z' } })
    expect(original.cliente.nombre).toBe('Marta')
  })
})

describe('venta fiada', () => {
  it('lleva el cliente y deja la deuda en su cuenta, con el id del pago', () => {
    const marta = cliente()
    const venta = ventaFiada(marta.id)
    expect(venta.clienteId).toBe(marta.id)
    expect(movimientosDeVenta(venta)).toEqual([
      { id: venta.pagos[0]!.id, clienteId: marta.id, ventaId: venta.id, montoCentavos: 150000, medio: null, turnoId: null, nota: null, fecha: venta.fecha }
    ])
  })

  it('sin cliente no se cierra', () => {
    const r = cerrarVenta(agregarAlCarrito(carritoVacio, coca), cobrar(150000, ['cuenta_corriente']), { ahora: AHORA })
    expect(r).toEqual({ ok: false, error: 'Para fiar, elegí a qué cliente.' })
  })

  it('parte en efectivo y parte fiada: solo lo fiado es deuda', () => {
    const marta = cliente()
    const venta = ventaFiada(marta.id, AHORA, [['efectivo', 50000], ['cuenta_corriente']])
    expect(movimientosDeVenta(venta).map((m) => m.montoCentavos)).toEqual([100000])
  })

  it('una venta que no es fiada no guarda el cliente aunque se lo pasen', () => {
    const r = cerrarVenta(agregarAlCarrito(carritoVacio, coca), cobrar(150000, ['efectivo']), { ahora: AHORA, clienteId: cliente().id })
    expect(r.ok && r.venta.clienteId).toBe(null)
  })

  it('anularla devuelve la deuda', () => {
    const marta = cliente()
    const venta = ventaFiada(marta.id)
    const anulacion = anularVenta(venta, { ahora: AHORA + 1000 })
    if (!anulacion.ok) throw new Error()
    expect(anulacion.venta.clienteId).toBe(marta.id)
    expect(saldoDeCuenta([...movimientosDeVenta(venta), ...movimientosDeVenta(anulacion.venta)])).toBe(0)
  })

  it('el esquema pide el cliente si hay fiado y acepta ventas viejas sin el campo', () => {
    const venta = ventaFiada(cliente().id)
    expect(ventaSchema.safeParse(venta).success).toBe(true)
    expect(ventaSchema.safeParse({ ...venta, clienteId: null }).success).toBe(false)
    const sinFiado = cerrarVenta(agregarAlCarrito(carritoVacio, coca), cobrar(150000, ['efectivo']), { ahora: AHORA })
    if (!sinFiado.ok) throw new Error()
    const { clienteId: _, ...ventaVieja } = sinFiado.venta
    expect(ventaSchema.parse(ventaVieja).clienteId).toBe(null)
  })
})

describe('pagos a cuenta', () => {
  it('una venta fiada y dos pagos parciales dejan el saldo correcto en el historial', () => {
    const marta = cliente()
    const deuda = movimientosDeVenta(ventaFiada(marta.id, AHORA))
    const primero = pago(marta, 50000, 150000, AHORA + DIA)
    const segundo = pago(marta, 30000, 100000, AHORA + 2 * DIA, null, 'qr')
    const historial = historialDeCuenta([segundo, ...deuda, primero])
    expect(historial.map((m) => [m.montoCentavos, m.saldoCentavos])).toEqual([
      [150000, 150000],
      [-50000, 100000],
      [-30000, 70000]
    ])
    expect(saldoDeCuenta(historial)).toBe(70000)
    expect(historial[2]).toMatchObject({ medio: 'qr', ventaId: null })
  })

  it('no se paga más que el saldo, ni a quien no debe', () => {
    const marta = cliente()
    expect(nuevoPagoDeCuenta(marta, { montoCentavos: 200000, medio: 'efectivo', saldoCentavos: 150000, turnoId: null })).toEqual({
      ok: false,
      error: `Marta del 3°B debe ${formatearPesos(150000)}: no se puede pagar más que eso.`
    })
    expect(nuevoPagoDeCuenta(marta, { montoCentavos: 100, medio: 'efectivo', saldoCentavos: 0, turnoId: null })).toEqual({
      ok: false,
      error: 'Marta del 3°B no debe nada.'
    })
    expect(nuevoPagoDeCuenta(marta, { montoCentavos: 0, medio: 'efectivo', saldoCentavos: 100, turnoId: null }).ok).toBe(false)
  })

  it('viajan con el esquema del lote', () => {
    const marta = cliente()
    expect(loteDeCuentasSchema.safeParse({ clientes: [marta], pagos: [pago(marta, 100, 1000)] }).success).toBe(true)
    expect(loteDeCuentasSchema.safeParse({ clientes: [], pagos: [] }).success).toBe(false)
  })
})

describe('deudores', () => {
  const marta = cliente('Marta')
  const juan = cliente('Juan')
  const ana = cliente('Ana')
  const deuda = (c: Cliente, monto: number, dias: number, id: string): MovimientoDeCuenta => ({
    id,
    clienteId: c.id,
    ventaId: id,
    montoCentavos: monto,
    medio: null,
    turnoId: null,
    nota: null,
    fecha: new Date(AHORA + dias * DIA).toISOString()
  })
  const movimientos = [
    deuda(marta, 10000, 0, 'a'),
    deuda(marta, 20000, 5, 'b'),
    pago(marta, 10000, 30000, AHORA + 6 * DIA),
    deuda(juan, 50000, 3, 'c'),
    deuda(ana, 5000, 1, 'd'),
    pago(ana, 5000, 5000, AHORA + 2 * DIA)
  ]

  it('la deuda más vieja sin cubrir: los pagos tapan primero lo más viejo', () => {
    expect(deudaDesde(movimientos.filter((m) => m.clienteId === marta.id))).toBe(new Date(AHORA + 5 * DIA).toISOString())
    expect(deudaDesde(movimientos.filter((m) => m.clienteId === ana.id))).toBe(null)
  })

  it('solo los que deben, por monto o por antigüedad', () => {
    expect(deudores([marta, juan, ana], movimientos, 'monto').map((d) => [d.cliente.nombre, d.saldoCentavos])).toEqual([
      ['Juan', 50000],
      ['Marta', 20000]
    ])
    expect(deudores([marta, juan, ana], movimientos, 'antiguedad').map((d) => d.cliente.nombre)).toEqual(['Juan', 'Marta'])
  })
})

describe('arqueo con pagos de cuenta', () => {
  const turno = ((): Turno => {
    const r = abrirTurno(100000, { ahora: AHORA - 1000 })
    if (!r.ok) throw new Error()
    return r.turno
  })()
  const marta = cliente()

  it('lo cobrado a cuenta en el turno suma a su medio; lo fiado y los pagos de otro turno no', () => {
    const fiada = ventaFiada(marta.id)
    const enEfectivo = pago(marta, 40000, 150000, AHORA + 1000, turno.id)
    const conQr = pago(marta, 10000, 110000, AHORA + 2000, turno.id, 'qr')
    const deOtroTurno = pago(marta, 5000, 100000, AHORA + 3000, '01900000-0000-7000-8000-000000000999')
    const esperado = esperadoPorMedio(turno, [fiada], [], [enEfectivo, conQr, deOtroTurno])
    expect(esperado).toEqual({ efectivo: 140000, debito: 0, credito: 0, qr: 10000, transferencia: 0 })
    const arqueo = calcularArqueo(turno, [fiada], [], { efectivo: 140000, qr: 10000 }, [enEfectivo, conQr])
    expect(arqueo.diferenciaCentavos).toBe(0)
  })
})
