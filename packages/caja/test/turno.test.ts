import 'fake-indexeddb/auto'
import { agregarAlCarrito, carritoVacio, cerrarVenta, iniciarCobro, registrarPago, type MedioDePago, type Venta } from '@kiosco/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { crearBaseLocal, type BaseLocal } from '../src/datos/db'
import {
  abrirCaja,
  arqueoEnCurso,
  cerrarCaja,
  contarCajaPendiente,
  registrarMovimiento,
  turnoAbierto,
  ultimosCierres,
  subirCajaPendiente,
  type SubirCaja
} from '../src/datos/turno'
import { guardarVenta } from '../src/datos/ventas'

const HORA = (h: number, m = 0) => Date.UTC(2026, 11, 3, h, m)

function venta(hora: number, total: number, medio: MedioDePago): Venta {
  const cobro = registrarPago(iniciarCobro(total), medio, total)
  if (!cobro.ok) throw new Error(cobro.error)
  const r = cerrarVenta(agregarAlCarrito(carritoVacio, { id: 'x', nombre: 'Varios', precioCentavos: total }), cobro.cobro, { ahora: HORA(hora) })
  if (!r.ok) throw new Error(r.error)
  return r.venta
}

describe('la caja en la base local', () => {
  let db: BaseLocal
  beforeEach(() => {
    db = crearBaseLocal(`turno-${crypto.randomUUID()}`)
  })
  afterEach(() => db.delete())

  it('abrir, vender, retirar y cerrar: el arqueo sale de las ventas y los movimientos guardados en la caja', async () => {
    expect(await turnoAbierto(db)).toBeUndefined()
    const abierta = await abrirCaja(db, 500_000, { ahora: HORA(9) })
    expect(abierta.ok).toBe(true)
    expect((await abrirCaja(db, 0)).ok).toBe(false)

    await guardarVenta(db, venta(8, 99_900, 'efectivo')) // antes de abrir: no es de este turno
    await guardarVenta(db, venta(10, 200_000, 'efectivo'))
    await guardarVenta(db, venta(11, 150_000, 'debito'))
    await registrarMovimiento(db, { tipo: 'egreso', montoCentavos: 100_000, motivo: 'Pago al sodero' }, { ahora: HORA(12) })

    const enCurso = await arqueoEnCurso(db, { efectivo: 590_000, debito: 150_000 })
    expect(enCurso?.renglones.slice(0, 2)).toEqual([
      { medio: 'efectivo', esperadoCentavos: 600_000, contadoCentavos: 590_000, diferenciaCentavos: -10_000 },
      { medio: 'debito', esperadoCentavos: 150_000, contadoCentavos: 150_000, diferenciaCentavos: 0 }
    ])

    const cierre = await cerrarCaja(db, { efectivo: 590_000, debito: 150_000 }, { ahora: HORA(20) })
    expect(cierre).toMatchObject({ ok: true, turno: { cierre: { arqueo: { diferenciaCentavos: -10_000 } } } })
    expect(await turnoAbierto(db)).toBeUndefined()
    expect((await registrarMovimiento(db, { tipo: 'ingreso', montoCentavos: 100, motivo: 'x' })).ok).toBe(false)

    const [ultimo] = await ultimosCierres(db, 5)
    expect(ultimo).toMatchObject({ cierre: { cerradoEn: '2026-12-03T20:00:00.000Z' }, movimientos: [{ motivo: 'Pago al sodero' }] })
  })

  it('sin caja abierta no se registran movimientos ni se cierra', async () => {
    expect(await registrarMovimiento(db, { tipo: 'egreso', montoCentavos: 100, motivo: 'Retiro' })).toEqual({
      ok: false,
      error: 'Primero abrí la caja (F3).'
    })
    expect((await cerrarCaja(db, {})).ok).toBe(false)
  })

  it('sube el turno al abrir y otra vez al cerrar, con sus movimientos; marca solo lo que la nube confirmó', async () => {
    const lotes: Parameters<SubirCaja>[0][] = []
    let red = true
    const subir: SubirCaja = async (lote) => {
      if (!red) throw new Error('sin red')
      lotes.push(lote)
      return { guardados: [...lote.turnos.map((t) => t.id), ...lote.movimientos.map((m) => m.id)], rechazados: [] }
    }

    await abrirCaja(db, 100_000, { ahora: HORA(9) })
    await registrarMovimiento(db, { tipo: 'ingreso', montoCentavos: 5_000, motivo: 'Cambio' }, { ahora: HORA(10) })
    expect(await contarCajaPendiente(db)).toBe(2)

    red = false
    await expect(subirCajaPendiente(db, subir)).rejects.toThrow()
    expect(await contarCajaPendiente(db)).toBe(2)

    red = true
    await subirCajaPendiente(db, subir)
    expect(await contarCajaPendiente(db)).toBe(0)
    expect(lotes[0]).toMatchObject({ turnos: [{ cierre: null }], movimientos: [{ motivo: 'Cambio' }] })

    await cerrarCaja(db, { efectivo: 105_000 }, { ahora: HORA(20) })
    expect(await contarCajaPendiente(db)).toBe(1)
    await subirCajaPendiente(db, subir)
    expect(lotes[1]).toMatchObject({ turnos: [{ cierre: { cerradoEn: '2026-12-03T20:00:00.000Z' } }], movimientos: [] })
    expect(await contarCajaPendiente(db)).toBe(0)

    // Nada pendiente: no molesta a la nube.
    await subirCajaPendiente(db, subir)
    expect(lotes).toHaveLength(2)
  })
})
