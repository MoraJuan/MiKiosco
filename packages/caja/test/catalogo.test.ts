import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { olvidarSincronizacionDelCatalogo, sincronizarCatalogo, type Catalogo } from '../src/datos/catalogo'
import { crearBaseLocal, type BaseLocal } from '../src/datos/db'

const producto = (id: string, nombre: string, codigos: string[], cambios: Partial<Catalogo['productos'][number]> = {}) => ({
  id,
  nombre,
  codigos,
  rubroId: null,
  proveedorId: null,
  costoCentavos: null,
  margenPorcentaje: null,
  precioCentavos: 100000,
  stock: null,
  stockMinimo: null,
  accesoDirecto: false,
  activo: true,
  actualizadoEn: '2026-12-03T10:00:00.000Z',
  ...cambios
})

const vacio: Catalogo = { productos: [], rubros: [], proveedores: [], hasta: '2026-12-03T10:00:00.000Z' }

describe('sincronizarCatalogo', () => {
  let db: BaseLocal
  let n = 0
  beforeEach(() => {
    db = crearBaseLocal(`prueba-${n++}`)
  })
  afterEach(async () => {
    await db.delete()
  })

  it('la primera vez baja todo y lo deja buscable por código', async () => {
    const pedidos: (string | undefined)[] = []
    await sincronizarCatalogo(db, async (desde) => {
      pedidos.push(desde)
      return {
        ...vacio,
        productos: [producto('coca', 'Coca-Cola 500 ml', ['779', '780'])],
        rubros: [{ id: 'bebidas', nombre: 'Bebidas', activo: true, actualizadoEn: '2026-12-03T10:00:00.000Z' }]
      }
    })
    expect(pedidos).toEqual([undefined])
    expect((await db.productos.where('codigos').equals('780').first())?.nombre).toBe('Coca-Cola 500 ml')
    expect(await db.rubros.count()).toBe(1)
  })

  it('al cambiar quién atiende se vuelve a bajar entero, y los costos quedan como los manda la API para ese rol', async () => {
    // Con el dueño: el producto llega con costo.
    await sincronizarCatalogo(db, async () => ({
      ...vacio,
      productos: [producto('yerba', 'Yerba 1 kg', ['779'], { costoCentavos: 300000, margenPorcentaje: 40 })],
      hasta: '2026-12-03T10:00:00.000Z'
    }))

    // Entra un empleado: se pide todo de nuevo y la API lo manda sin costos.
    await olvidarSincronizacionDelCatalogo(db)
    const pedidos: (string | undefined)[] = []
    await sincronizarCatalogo(db, async (desde) => {
      pedidos.push(desde)
      return { ...vacio, productos: [producto('yerba', 'Yerba 1 kg', ['779'])], hasta: '2026-12-03T11:00:00.000Z' }
    })
    expect(pedidos).toEqual([undefined])
    expect(await db.productos.get('yerba')).toMatchObject({ costoCentavos: null, margenPorcentaje: null })
  })

  it('después pide solo lo cambiado desde la última vez y lo pisa', async () => {
    await sincronizarCatalogo(db, async () => ({
      ...vacio,
      productos: [producto('coca', 'Coca-Cola 500 ml', ['779', '780'])],
      hasta: '2026-12-03T10:00:00.000Z'
    }))

    const pedidos: (string | undefined)[] = []
    await sincronizarCatalogo(db, async (desde) => {
      pedidos.push(desde)
      return {
        ...vacio,
        productos: [producto('coca', 'Coca-Cola 500 ml', ['780'], { precioCentavos: 160000 })],
        hasta: '2026-12-03T11:00:00.000Z'
      }
    })
    expect(pedidos).toEqual(['2026-12-03T10:00:00.000Z'])
    expect(await db.productos.where('codigos').equals('779').count()).toBe(0)
    expect((await db.productos.get('coca'))?.precioCentavos).toBe(160000)
  })

  it('si el pedido falla no toca lo que había ni la fecha', async () => {
    await sincronizarCatalogo(db, async () => ({ ...vacio, productos: [producto('coca', 'Coca', ['779'])] }))
    await expect(sincronizarCatalogo(db, async () => Promise.reject(new Error('sin red')))).rejects.toThrow('sin red')

    const pedidos: (string | undefined)[] = []
    await sincronizarCatalogo(db, async (desde) => (pedidos.push(desde), vacio))
    expect(pedidos).toEqual([vacio.hasta])
    expect(await db.productos.count()).toBe(1)
  })
})
