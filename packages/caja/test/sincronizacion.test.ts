import 'fake-indexeddb/auto'
import { agregarAlCarrito, carritoVacio, cerrarVenta, iniciarCobro, registrarPago, type Venta } from '@kiosco/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { crearBaseLocal, type BaseLocal } from '../src/datos/db'
import { contarPendientes, subirPendientes, type SubirVentas } from '../src/datos/sincronizacion'
import { anularVentaGuardada, guardarVenta } from '../src/datos/ventas'

const coca = { id: 'coca', nombre: 'Coca-Cola 500 ml', precioCentavos: 150000 }

function venta(minuto: number): Venta {
  const cobro = registrarPago(iniciarCobro(coca.precioCentavos), 'efectivo')
  if (!cobro.ok) throw new Error(cobro.error)
  const r = cerrarVenta(agregarAlCarrito(carritoVacio, coca, 1), cobro.cobro, { ahora: Date.UTC(2026, 11, 3, 13, 0, minuto) })
  if (!r.ok) throw new Error(r.error)
  return r.venta
}

/**
 * Una nube de mentira que se comporta como `POST /api/ventas`: guarda por id (subir dos veces no duplica),
 * rechaza una anulación cuya original no llegó, y se le puede cortar la red o perder la respuesta.
 */
function nubeFalsa() {
  const guardadas = new Map<string, Venta>()
  const nube = {
    guardadas,
    pedidos: 0,
    red: true,
    /** La venta llega y se guarda, pero la respuesta se pierde: la caja no se entera. */
    perderRespuesta: false,
    subir: (async (lote) => {
      nube.pedidos++
      if (!nube.red) throw new Error('sin red')
      const rechazadas: { id: string; motivo: string }[] = []
      for (const v of lote) {
        if (v.anulaVentaId && !guardadas.has(v.anulaVentaId)) rechazadas.push({ id: v.id, motivo: 'falta la original' })
        else guardadas.set(v.id, v)
      }
      if (nube.perderRespuesta) throw new Error('se cortó antes de la respuesta')
      return { guardadas: lote.map((v) => v.id).filter((id) => guardadas.has(id)), rechazadas }
    }) satisfies SubirVentas
  }
  return nube
}

describe('subirPendientes', () => {
  let db: BaseLocal
  beforeEach(() => {
    db = crearBaseLocal(`sync-${crypto.randomUUID()}`)
  })
  afterEach(() => db.delete())

  it('50 ventas sin red llegan una sola vez cuando vuelve la conexión, aunque se pierda una respuesta', async () => {
    const nube = nubeFalsa()
    nube.red = false
    for (let i = 0; i < 50; i++) await guardarVenta(db, venta(i))

    await expect(subirPendientes(db, nube.subir, { tamanoDeLote: 20 })).rejects.toThrow()
    expect(await contarPendientes(db)).toBe(50)

    // Vuelve la red, pero la respuesta del primer lote se pierde: la nube guardó 20 y la caja no lo sabe.
    nube.red = true
    nube.perderRespuesta = true
    await expect(subirPendientes(db, nube.subir, { tamanoDeLote: 20 })).rejects.toThrow()
    expect(await contarPendientes(db)).toBe(50)

    nube.perderRespuesta = false
    const resultado = await subirPendientes(db, nube.subir, { tamanoDeLote: 20 })
    expect(resultado).toEqual({ subidas: 50, rechazadas: [] })
    expect(await contarPendientes(db)).toBe(0)
    expect(nube.guardadas.size).toBe(50)

    // Nada más para subir: no molesta a la nube.
    const pedidos = nube.pedidos
    expect(await subirPendientes(db, nube.subir)).toEqual({ subidas: 0, rechazadas: [] })
    expect(nube.pedidos).toBe(pedidos)
  })

  it('sube en orden de fecha, así una anulación llega después de su original', async () => {
    const nube = nubeFalsa()
    const original = venta(1)
    await guardarVenta(db, original)
    await anularVentaGuardada(db, original.id, { ahora: Date.UTC(2026, 11, 3, 13, 5) })

    expect(await subirPendientes(db, nube.subir, { tamanoDeLote: 1 })).toEqual({ subidas: 2, rechazadas: [] })
    expect(await contarPendientes(db)).toBe(0)
  })

  it('una venta rechazada queda pendiente y no frena al resto', async () => {
    const nube = nubeFalsa()
    const huerfana: Venta = { ...venta(1), id: '01a23d4e-0000-7000-8000-000000000001', anulaVentaId: 'no-subio' }
    await db.ventas.add({ ...huerfana, subida: 'pendiente' })
    await guardarVenta(db, venta(2))

    const resultado = await subirPendientes(db, nube.subir)
    expect(resultado.subidas).toBe(1)
    expect(resultado.rechazadas).toEqual([{ id: huerfana.id, motivo: 'falta la original' }])
    expect(await contarPendientes(db)).toBe(1)
  })

  it('no le manda a la nube el estado de subida de la caja', async () => {
    const nube = nubeFalsa()
    await guardarVenta(db, venta(1))
    await subirPendientes(db, nube.subir)
    expect(Object.keys([...nube.guardadas.values()][0]!)).not.toContain('subida')
  })
})
