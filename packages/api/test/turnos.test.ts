import { abrirTurno, calcularArqueo, cerrarTurno, nuevoMovimiento, type MovimientoDeCaja, type Turno } from '@kiosco/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prepararApi, type Api } from './ayudas'

const HORA = (h: number, m = 0) => Date.UTC(2026, 11, 3, h, m)
const DIA = '?desde=2026-12-03T00:00:00.000Z&hasta=2026-12-04T00:00:00.000Z'
const json = <T>(x: T): T => JSON.parse(JSON.stringify(x))

function abierto(efectivo = 1_000_000, hora = 9): Turno {
  const r = abrirTurno(efectivo, { ahora: HORA(hora) })
  if (!r.ok) throw new Error(r.error)
  return json(r.turno)
}

function retiro(turno: Turno, monto: number, motivo = 'Retiro del dueño'): MovimientoDeCaja {
  const r = nuevoMovimiento(turno, { tipo: 'egreso', montoCentavos: monto, motivo }, { ahora: HORA(12) })
  if (!r.ok) throw new Error(r.error)
  return json(r.movimiento)
}

function cerrado(turno: Turno, movimientos: MovimientoDeCaja[], efectivoContado: number): Turno {
  const r = cerrarTurno(turno, calcularArqueo(turno, [], movimientos, { efectivo: efectivoContado }), { ahora: HORA(20) })
  if (!r.ok) throw new Error(r.error)
  return json(r.turno)
}

describe('turnos y movimientos de caja', () => {
  let api: Api
  beforeEach(async () => {
    api = await prepararApi()
  })
  afterEach(() => api.cerrar())

  it('la caja sube el turno al abrirlo y al cerrarlo, con sus movimientos; la API lo devuelve con el arqueo', async () => {
    const turno = abierto(1_000_000)
    const mov = retiro(turno, 300_000)

    const alAbrir = await api.pedir('POST', '/api/caja', { turnos: [turno], movimientos: [mov] })
    expect(alAbrir.status).toBe(200)
    expect(alAbrir.json).toEqual({ guardados: [turno.id, mov.id], rechazados: [] })
    expect((await api.pedir('GET', `/api/turnos${DIA}`)).json.turnos).toEqual([{ ...turno, cajaId: expect.any(String), movimientos: [mov] }])

    const elCierre = cerrado(turno, [mov], 690_000)
    const alCerrar = await api.pedir('POST', '/api/caja', { turnos: [elCierre], movimientos: [] })
    expect(alCerrar.json).toEqual({ guardados: [turno.id], rechazados: [] })

    const [guardado] = (await api.pedir('GET', `/api/turnos${DIA}`)).json.turnos
    expect(guardado.cierre).toEqual(elCierre.cierre)
    expect(guardado.cierre.arqueo.renglones[0]).toEqual({
      medio: 'efectivo',
      esperadoCentavos: 700_000,
      contadoCentavos: 690_000,
      diferenciaCentavos: -10_000
    })
  })

  it('subir dos veces lo mismo no duplica nada, y un turno cerrado no se vuelve a cerrar con otro arqueo', async () => {
    const turno = abierto()
    const mov = retiro(turno, 100_000)
    const primero = cerrado(turno, [mov], 900_000)
    await api.pedir('POST', '/api/caja', { turnos: [primero], movimientos: [mov] })

    const otraVez = await api.pedir('POST', '/api/caja', { turnos: [primero], movimientos: [mov] })
    expect(otraVez.json).toEqual({ guardados: [turno.id, mov.id], rechazados: [] })

    const otroCierre = cerrado(turno, [mov], 1)
    await api.pedir('POST', '/api/caja', { turnos: [otroCierre], movimientos: [] })
    const turnos = (await api.pedir('GET', `/api/turnos${DIA}`)).json.turnos
    expect(turnos).toHaveLength(1)
    expect(turnos[0].movimientos).toHaveLength(1)
    expect(turnos[0].cierre).toEqual(primero.cierre)
  })

  it('un movimiento cuyo turno no subió queda para el próximo intento, sin frenar el resto', async () => {
    const subido = abierto()
    const sinSubir = abierto(0, 10)
    const bueno = retiro(subido, 100)
    const huerfano = retiro(sinSubir, 100)

    const res = await api.pedir('POST', '/api/caja', { turnos: [subido], movimientos: [bueno, huerfano] })
    expect(res.json).toEqual({ guardados: [subido.id, bueno.id], rechazados: [{ id: huerfano.id, motivo: expect.stringMatching(/turno/) }] })
  })

  it('cada comercio ve solo sus turnos, y un id de otro comercio no se pisa', async () => {
    const delAlmacen = abierto()
    await api.pedir('POST', '/api/caja', { turnos: [delAlmacen], movimientos: [] })

    const res = await api.pedirOtroComercio('POST', '/api/caja', { turnos: [cerrado(delAlmacen, [], 0)], movimientos: [] })
    expect(res.json).toEqual({ guardados: [], rechazados: [{ id: delAlmacen.id, motivo: expect.any(String) }] })

    const ajeno = retiro(delAlmacen, 100)
    const conTurnoAjeno = await api.pedirOtroComercio('POST', '/api/caja', { turnos: [], movimientos: [ajeno] })
    expect(conTurnoAjeno.json.guardados).toEqual([])

    expect((await api.pedirOtroComercio('GET', `/api/turnos${DIA}`)).json.turnos).toEqual([])
    const [delAlmacenGuardado] = (await api.pedir('GET', `/api/turnos${DIA}`)).json.turnos
    expect(delAlmacenGuardado.cierre).toBeNull()
  })

  it('un lote inválido se rechaza entero, y sin token no se sube ni se lee', async () => {
    const turno = abierto()
    const malo = await api.pedir('POST', '/api/caja', { turnos: [turno], movimientos: [{ ...retiro(turno, 100), montoCentavos: 0 }] })
    expect(malo.status).toBe(400)
    expect((await api.pedir('GET', `/api/turnos${DIA}`)).json.turnos).toEqual([])

    const sinToken = await api.app.request('/api/caja', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ turnos: [turno], movimientos: [] })
    })
    expect(sinToken.status).toBe(401)
    expect((await api.app.request(`/api/turnos${DIA}`)).status).toBe(401)
  })
})
