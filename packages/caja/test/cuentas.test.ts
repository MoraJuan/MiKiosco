import 'fake-indexeddb/auto'
import { agregarAlCarrito, carritoVacio, cerrarVenta, iniciarCobro, registrarPago, type MedioDePago, type Venta } from '@kiosco/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  buscarClientes,
  contarCuentasPendientes,
  crearCliente,
  editarClienteGuardado,
  historialDe,
  listarDeudores,
  registrarPagoDeCuenta,
  saldoDe,
  sincronizarCuentas,
  subirCuentasPendientes,
  type SubirCuentas
} from '../src/datos/cuentas'
import { crearBaseLocal, type BaseLocal } from '../src/datos/db'
import { abrirCaja, arqueoEnCurso } from '../src/datos/turno'
import { anularVentaGuardada, guardarVenta } from '../src/datos/ventas'

const HORA = (h: number, m = 0) => Date.UTC(2026, 11, 7, h, m)

function venta(total: number, clienteId: string | null, ahora: number, pagos: [MedioDePago, number?][] = [['cuenta_corriente']]): Venta {
  let cobro = iniciarCobro(total)
  for (const [medio, monto] of pagos) {
    const r = registrarPago(cobro, medio, monto)
    if (!r.ok) throw new Error(r.error)
    cobro = r.cobro
  }
  const r = cerrarVenta(agregarAlCarrito(carritoVacio, { id: 'x', nombre: 'Varios', precioCentavos: total }), cobro, { ahora, clienteId })
  if (!r.ok) throw new Error(r.error)
  return r.venta
}

describe('cuenta corriente en la base local', () => {
  let db: BaseLocal
  let nombre = 0
  beforeEach(() => {
    db = crearBaseLocal(`cuentas-${nombre++}`)
  })
  afterEach(() => db.delete())

  async function marta() {
    const r = await crearCliente(db, { nombre: 'Marta Gómez', telefono: '11 5555-1234' }, { ahora: HORA(9) })
    if (!r.ok) throw new Error(r.error)
    return r.cliente
  }

  it('una venta fiada y dos pagos parciales dejan el saldo correcto y visible en el historial', async () => {
    const cliente = await marta()
    await guardarVenta(db, venta(150000, cliente.id, HORA(10)))
    expect(await saldoDe(db, cliente.id)).toBe(150000)

    expect(await registrarPagoDeCuenta(db, cliente.id, { montoCentavos: 50000, medio: 'efectivo' }, { ahora: HORA(11) })).toMatchObject({ ok: true })
    expect(await registrarPagoDeCuenta(db, cliente.id, { montoCentavos: 30000, medio: 'qr' }, { ahora: HORA(12) })).toMatchObject({ ok: true })

    expect((await historialDe(db, cliente.id)).map((m) => [m.montoCentavos, m.saldoCentavos])).toEqual([
      [150000, 150000],
      [-50000, 100000],
      [-30000, 70000]
    ])
    expect(await saldoDe(db, cliente.id)).toBe(70000)
  })

  it('no deja cobrar más de lo que debe', async () => {
    const cliente = await marta()
    await guardarVenta(db, venta(10000, cliente.id, HORA(10)))
    const r = await registrarPagoDeCuenta(db, cliente.id, { montoCentavos: 20000, medio: 'efectivo' })
    expect(r.ok).toBe(false)
    expect(await saldoDe(db, cliente.id)).toBe(10000)
  })

  it('anular una venta fiada devuelve la deuda', async () => {
    const cliente = await marta()
    const v = venta(150000, cliente.id, HORA(10))
    await guardarVenta(db, v)
    await anularVentaGuardada(db, v.id, { ahora: HORA(10, 5) })
    expect(await saldoDe(db, cliente.id)).toBe(0)
  })

  it('un pago con la caja abierta suma al arqueo con su medio; lo fiado no', async () => {
    const cliente = await marta()
    await abrirCaja(db, 100000, { ahora: HORA(8) })
    await guardarVenta(db, venta(150000, cliente.id, HORA(10)))
    await registrarPagoDeCuenta(db, cliente.id, { montoCentavos: 40000, medio: 'efectivo' }, { ahora: HORA(11) })
    await registrarPagoDeCuenta(db, cliente.id, { montoCentavos: 10000, medio: 'debito' }, { ahora: HORA(12) })
    const arqueo = await arqueoEnCurso(db, {})
    expect(Object.fromEntries(arqueo!.renglones.map((r) => [r.medio, r.esperadoCentavos]))).toEqual({
      efectivo: 140000,
      debito: 10000,
      credito: 0,
      qr: 0,
      transferencia: 0
    })
  })

  it('no repite nombres, y busca por cualquier palabra', async () => {
    await marta()
    await crearCliente(db, { nombre: 'Juan Pérez' })
    expect(await crearCliente(db, { nombre: 'marta  gómez' })).toEqual({ ok: false, error: 'Ya hay un cliente que se llama Marta Gómez.' })
    expect((await buscarClientes(db, 'gom', 5)).map((c) => c.nombre)).toEqual(['Marta Gómez'])
    expect((await buscarClientes(db, '', 5)).map((c) => c.nombre)).toEqual(['Juan Pérez', 'Marta Gómez'])
  })

  it('no da de baja a quien debe', async () => {
    const cliente = await marta()
    await guardarVenta(db, venta(10000, cliente.id, HORA(10)))
    expect(await editarClienteGuardado(db, cliente.id, { activo: false })).toEqual({
      ok: false,
      error: 'Marta Gómez tiene saldo: cobrale antes de darlo de baja.'
    })
  })

  it('lista los deudores por monto o por antigüedad', async () => {
    const m = await marta()
    const j = await crearCliente(db, { nombre: 'Juan' })
    if (!j.ok) throw new Error()
    await guardarVenta(db, venta(10000, m.id, HORA(10)))
    await guardarVenta(db, venta(50000, j.cliente.id, HORA(11)))
    expect((await listarDeudores(db, 'monto')).map((d) => d.cliente.nombre)).toEqual(['Juan', 'Marta Gómez'])
    expect((await listarDeudores(db, 'antiguedad')).map((d) => d.cliente.nombre)).toEqual(['Marta Gómez', 'Juan'])
  })

  it('sube primero los clientes y después los pagos, y marca solo lo confirmado', async () => {
    const cliente = await marta()
    await guardarVenta(db, venta(150000, cliente.id, HORA(10)))
    const pago = await registrarPagoDeCuenta(db, cliente.id, { montoCentavos: 50000, medio: 'efectivo' }, { ahora: HORA(11) })
    if (!pago.ok) throw new Error()
    expect(await contarCuentasPendientes(db)).toBe(2)

    const lotes: Parameters<SubirCuentas>[0][] = []
    const subir: SubirCuentas = async (lote) => {
      lotes.push(lote)
      return { guardados: [cliente.id], rechazados: [{ id: pago.movimiento.id, motivo: 'probando' }] }
    }
    const rechazados = await subirCuentasPendientes(db, subir)
    expect(lotes).toEqual([{ clientes: [cliente], pagos: [pago.movimiento] }])
    expect(rechazados).toEqual([{ id: pago.movimiento.id, motivo: 'probando' }])
    // La deuda de la venta sube con la venta, no acá.
    expect(await contarCuentasPendientes(db)).toBe(1)
  })

  it('baja lo de las otras cajas sin pisar una edición local más nueva', async () => {
    const cliente = await marta()
    const editado = await editarClienteGuardado(db, cliente.id, { nombre: 'Marta G.' }, { ahora: HORA(12) })
    if (!editado.ok) throw new Error()
    const otro = { id: '01900000-0000-7000-8000-000000000123', nombre: 'Ana', telefono: null, activo: true, actualizadoEn: new Date(HORA(9)).toISOString() }
    const deuda = { id: '01900000-0000-7000-8000-000000000456', clienteId: otro.id, ventaId: '01900000-0000-7000-8000-000000000789', montoCentavos: 5000, medio: null, turnoId: null, nota: null, fecha: new Date(HORA(10)).toISOString() }
    await sincronizarCuentas(db, async () => ({
      clientes: [{ ...cliente, actualizadoEn: new Date(HORA(11)).toISOString() }, otro],
      movimientos: [deuda],
      hasta: new Date(HORA(13)).toISOString()
    }))
    expect((await db.clientes.get(cliente.id))?.nombre).toBe('Marta G.')
    expect(await saldoDe(db, otro.id)).toBe(5000)
    expect((await db.meta.get('cuentas.hasta'))?.valor).toBe(new Date(HORA(13)).toISOString())
  })
})
