import { describe, expect, it } from 'vitest'
import { agregarAlCarrito, carritoVacio } from '../src/carrito'
import { iniciarCobro, registrarPago, type MedioDePago } from '../src/cobro'
import {
  abrirTurno,
  calcularArqueo,
  cerrarTurno,
  loteDeCajaSchema,
  nuevoMovimiento,
  ventasDelTurno,
  type MovimientoDeCaja,
  type Turno
} from '../src/turno'
import { anularVenta, cerrarVenta, type Venta } from '../src/venta'

const HORA = (h: number, m = 0) => Date.UTC(2026, 11, 3, h, m)

/** Una venta de `total` centavos cobrada con los pagos dados (el efectivo puede ir de más: sale vuelto). */
function venta(minuto: number, total: number, pagos: [MedioDePago, number][]): Venta {
  let cobro = iniciarCobro(total)
  for (const [medio, monto] of pagos) {
    const r = registrarPago(cobro, medio, monto)
    if (!r.ok) throw new Error(r.error)
    cobro = r.cobro
  }
  const carrito = agregarAlCarrito(carritoVacio, { id: 'varios', nombre: 'Varios', precioCentavos: total }, 1)
  const r = cerrarVenta(carrito, cobro, { ahora: HORA(10, minuto), clienteId: '01900000-0000-7000-8000-0000000c1e17' })
  if (!r.ok) throw new Error(r.error)
  return r.venta
}

function abierto(efectivoInicial = 1_000_000): Turno {
  const r = abrirTurno(efectivoInicial, { ahora: HORA(9) })
  if (!r.ok) throw new Error(r.error)
  return r.turno
}

function movimiento(turno: Turno, tipo: 'ingreso' | 'egreso', monto: number, motivo: string, minuto = 0): MovimientoDeCaja {
  const r = nuevoMovimiento(turno, { tipo, montoCentavos: monto, motivo }, { ahora: HORA(11, minuto) })
  if (!r.ok) throw new Error(r.error)
  return r.movimiento
}

describe('turno de caja', () => {
  it('el cierre de un día de prueba coincide, medio por medio, con las ventas y los movimientos', () => {
    const turno = abierto(1_000_000) // $10.000 de cambio
    const ventas = [
      venta(1, 150_000, [['efectivo', 200_000]]), // $1.500 con $2.000: $500 de vuelto
      venta(2, 300_000, [['debito', 300_000]]),
      venta(3, 450_000, [['qr', 200_000], ['efectivo', 250_000]]),
      venta(4, 99_950, [['transferencia', 99_950]]),
      venta(5, 120_000, [['credito', 120_000]])
    ]
    const anulada = anularVenta(ventas[0]!, { ahora: HORA(10, 30) })
    if (!anulada.ok) throw new Error(anulada.error)
    const movimientos = [
      movimiento(turno, 'egreso', 500_000, 'Pago a proveedor de bebidas'),
      movimiento(turno, 'ingreso', 100_000, 'Cambio del banco', 5)
    ]

    const arqueo = calcularArqueo(turno, [...ventas, anulada.venta], movimientos, {
      efectivo: 850_000,
      debito: 300_000,
      credito: 120_000,
      qr: 200_000,
      transferencia: 99_950
    })

    // Efectivo: 10.000 + 1.500 − 1.500 (anulada) + 2.500 − 5.000 + 1.000 = 8.500
    expect(arqueo.renglones).toEqual([
      { medio: 'efectivo', esperadoCentavos: 850_000, contadoCentavos: 850_000, diferenciaCentavos: 0 },
      { medio: 'debito', esperadoCentavos: 300_000, contadoCentavos: 300_000, diferenciaCentavos: 0 },
      { medio: 'credito', esperadoCentavos: 120_000, contadoCentavos: 120_000, diferenciaCentavos: 0 },
      { medio: 'qr', esperadoCentavos: 200_000, contadoCentavos: 200_000, diferenciaCentavos: 0 },
      { medio: 'transferencia', esperadoCentavos: 99_950, contadoCentavos: 99_950, diferenciaCentavos: 0 }
    ])
    expect(arqueo.diferenciaCentavos).toBe(0)
  })

  it('si falta plata, la diferencia es negativa en ese medio y en el total', () => {
    const turno = abierto(500_000)
    const ventas = [venta(1, 100_000, [['efectivo', 100_000]]), venta(2, 50_000, [['debito', 50_000]])]

    const arqueo = calcularArqueo(turno, ventas, [], { efectivo: 590_000, debito: 50_000 })

    expect(arqueo.renglones.find((r) => r.medio === 'efectivo')).toEqual({
      medio: 'efectivo',
      esperadoCentavos: 600_000,
      contadoCentavos: 590_000,
      diferenciaCentavos: -10_000
    })
    expect(arqueo.diferenciaCentavos).toBe(-10_000)
  })

  it('un medio sin contar se toma como cero, y el fiado no entra en el arqueo porque no es plata en la caja', () => {
    const turno = abierto(0)
    const ventas = [venta(1, 100_000, [['qr', 100_000]]), venta(2, 70_000, [['cuenta_corriente', 70_000]])]

    const arqueo = calcularArqueo(turno, ventas, [], {})

    expect(arqueo.renglones.map((r) => r.medio)).not.toContain('cuenta_corriente')
    expect(arqueo.renglones.find((r) => r.medio === 'qr')).toMatchObject({ contadoCentavos: 0, diferenciaCentavos: -100_000 })
  })

  it('las ventas del turno son las que van de la apertura al cierre', () => {
    const turno = abierto()
    const antes = { ...venta(0, 100, [['efectivo', 100]]), fecha: new Date(HORA(8)).toISOString() }
    const durante = venta(1, 100, [['efectivo', 100]])
    const cerrado = cerrarTurno(turno, calcularArqueo(turno, [durante], [], { efectivo: 1_000_100 }), { ahora: HORA(12) })
    if (!cerrado.ok) throw new Error(cerrado.error)
    const despues = { ...venta(2, 100, [['efectivo', 100]]), fecha: new Date(HORA(13)).toISOString() }

    expect(ventasDelTurno(cerrado.turno, [antes, durante, despues])).toEqual([durante])
  })

  it('abrir pide un efectivo inicial en centavos enteros, cero o más', () => {
    expect(abrirTurno(-1).ok).toBe(false)
    expect(abrirTurno(10.5).ok).toBe(false)
    const r = abrirTurno(0, { ahora: HORA(9) })
    expect(r).toMatchObject({ ok: true, turno: { efectivoInicialCentavos: 0, abiertoEn: '2026-12-03T09:00:00.000Z', cierre: null } })
  })

  it('un movimiento necesita monto positivo, motivo y el turno abierto', () => {
    const turno = abierto()
    expect(nuevoMovimiento(turno, { tipo: 'egreso', montoCentavos: 0, motivo: 'Retiro' }).ok).toBe(false)
    expect(nuevoMovimiento(turno, { tipo: 'egreso', montoCentavos: 100, motivo: '  ' }).ok).toBe(false)

    const cerrado = cerrarTurno(turno, calcularArqueo(turno, [], [], { efectivo: 1_000_000 }))
    if (!cerrado.ok) throw new Error(cerrado.error)
    expect(nuevoMovimiento(cerrado.turno, { tipo: 'ingreso', montoCentavos: 100, motivo: 'Cambio' })).toEqual({
      ok: false,
      error: 'La caja está cerrada: abrila para registrar movimientos.'
    })
  })

  it('cerrar guarda el arqueo y la hora, y un turno no se cierra dos veces', () => {
    const turno = abierto(100_000)
    const arqueo = calcularArqueo(turno, [], [], { efectivo: 100_000 })
    const r = cerrarTurno(turno, arqueo, { ahora: HORA(20) })
    expect(r).toMatchObject({ ok: true, turno: { cierre: { cerradoEn: '2026-12-03T20:00:00.000Z', arqueo } } })
    if (!r.ok) return
    expect(cerrarTurno(r.turno, arqueo).ok).toBe(false)
  })

  it('el lote que sube la caja valida turnos (abiertos o cerrados) y movimientos', () => {
    const turno = abierto(100_000)
    const mov = movimiento(turno, 'egreso', 50_000, 'Retiro del dueño')
    const cerrado = cerrarTurno(turno, calcularArqueo(turno, [], [mov], { efectivo: 50_000 }), { ahora: HORA(20) })
    if (!cerrado.ok) throw new Error(cerrado.error)
    const json = (x: unknown) => JSON.parse(JSON.stringify(x))

    expect(loteDeCajaSchema.safeParse(json({ turnos: [turno, cerrado.turno], movimientos: [mov] })).success).toBe(true)
    expect(loteDeCajaSchema.safeParse(json({ turnos: [{ ...turno, efectivoInicialCentavos: 1.5 }], movimientos: [] })).success).toBe(false)
    expect(loteDeCajaSchema.safeParse(json({ turnos: [], movimientos: [{ ...mov, montoCentavos: -1 }] })).success).toBe(false)
    expect(loteDeCajaSchema.safeParse({ turnos: [], movimientos: [] }).success).toBe(false)
  })
})
