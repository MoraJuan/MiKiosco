import { describe, expect, it } from 'vitest'
import { adivinarColumnas, leerPlanilla, letraDeColumna } from '../src/datos/planilla'

describe('planilla del proveedor', () => {
  it('nombra las columnas como Excel', () => {
    expect([0, 1, 25, 26, 27, 701, 702].map(letraDeColumna)).toEqual(['A', 'B', 'Z', 'AA', 'AB', 'ZZ', 'AAA'])
  })

  it('adivina las columnas por los títulos', () => {
    expect(adivinarColumnas([['Lista de precios octubre'], ['Art.', 'Cód. barras', 'Descripción', 'Precio unit.']])).toEqual({
      codigo: 1,
      nombre: 2,
      costo: 3
    })
    expect(adivinarColumnas([[779, 'Coca', 100]])).toEqual({ codigo: null, nombre: null, costo: null })
  })

  it('lee un CSV y rechaza un .xls viejo con un mensaje claro', async () => {
    const csv = new File(['Código;Costo\n779;1.250,50\n'], 'lista.csv')
    expect(await leerPlanilla(csv)).toEqual([
      ['Código', 'Costo'],
      ['779', '1.250,50']
    ])
    await expect(leerPlanilla(new File([''], 'lista.xls'))).rejects.toThrow(/\.xlsx o \.csv/)
  })
})
