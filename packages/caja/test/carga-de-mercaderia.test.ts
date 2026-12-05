import { describe, expect, it } from 'vitest'
import { agregarRenglon, armarCarga } from '../src/pantallas/mercaderia/carga'

const yerba = { id: '0193a5b0-0000-7000-8000-0000000000aa', nombre: 'Yerba', stock: 4 }
const azucar = { id: '0193a5b0-0000-7000-8000-0000000000bb', nombre: 'Azúcar', stock: null }
const AHORA = Date.UTC(2026, 11, 4, 10)

describe('agregarRenglon', () => {
  it('escanear de nuevo suma y lo sube arriba; uno nuevo entra arriba', () => {
    let r = agregarRenglon([], yerba, 1, AHORA)
    r = agregarRenglon(r, azucar, 12, AHORA)
    r = agregarRenglon(r, yerba, 1, AHORA)
    expect(r.map((x) => [x.nombre, x.cantidad, x.stockActual])).toEqual([
      ['Yerba', '2', 4],
      ['Azúcar', '12', null]
    ])
  })
})

describe('agregarRenglon mientras se guarda', () => {
  it('lo escaneado durante el guardado va en un renglón nuevo', () => {
    const r = agregarRenglon([], yerba, 3, AHORA)
    const despues = agregarRenglon(r, yerba, 1, AHORA, new Set([r[0]!.id]))
    expect(despues.map((x) => x.cantidad)).toEqual(['1', '3'])
    expect(despues[0]!.id).not.toBe(r[0]!.id)
  })
})

describe('armarCarga', () => {
  it('arma un ingreso con el costo nuevo solo donde se tipeó', () => {
    const [a, b] = agregarRenglon(agregarRenglon([], yerba, 6, AHORA), azucar, 10, AHORA)
    const lectura = armarCarga('ingreso', [{ ...a!, costo: '914,50' }, b!], AHORA)
    expect(lectura).toEqual({
      ok: true,
      carga: {
        tipo: 'ingreso',
        fecha: '2026-12-04T10:00:00.000Z',
        renglones: [
          { id: a!.id, productoId: azucar.id, cantidad: 10, costoCentavos: 91450 },
          { id: b!.id, productoId: yerba.id, cantidad: 6 }
        ]
      }
    })
  })

  it('un conteo puede ser 0 e ignora el costo', () => {
    const [a] = agregarRenglon([], yerba, 1, AHORA)
    const lectura = armarCarga('conteo', [{ ...a!, cantidad: '0', costo: '100' }], AHORA)
    expect(lectura.ok && lectura.carga.renglones).toEqual([{ id: a!.id, productoId: yerba.id, cantidad: 0 }])
  })

  it('dice qué producto está mal', () => {
    const [a] = agregarRenglon([], yerba, 1, AHORA)
    expect(armarCarga('ingreso', [])).toEqual({ ok: false, error: 'Escaneá al menos un producto.' })
    expect(armarCarga('ingreso', [{ ...a!, cantidad: '2,5' }])).toMatchObject({ ok: false, error: expect.stringContaining('Yerba') })
    expect(armarCarga('ingreso', [{ ...a!, cantidad: '0' }])).toMatchObject({ ok: false, error: expect.stringContaining('0 unidades') })
    expect(armarCarga('ingreso', [{ ...a!, costo: 'mucho' }])).toMatchObject({ ok: false, error: expect.stringContaining('costo') })
  })
})
