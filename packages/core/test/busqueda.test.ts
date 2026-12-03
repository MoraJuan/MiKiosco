import { describe, expect, it } from 'vitest'
import { buscarProductos } from '../src'

const catalogo = [
  { id: 'coca', nombre: 'Coca-Cola 500 ml', codigos: ['7790895000997'] },
  { id: 'cafe', nombre: 'Café La Virginia 250 g', codigos: ['7790150000011'] },
  { id: 'alfajor', nombre: 'Alfajor Jorgito chocolate', codigos: [] },
  { id: 'agua', nombre: 'Agua con gas 1,5 l', codigos: ['7790000000500'] }
]

const ids = (consulta: string) => buscarProductos(catalogo, consulta).map((p) => p.id)

describe('buscarProductos', () => {
  it('encuentra por código exacto', () => {
    expect(ids('7790895000997')).toEqual(['coca'])
  })

  it('encuentra por partes del nombre, sin importar mayúsculas ni acentos', () => {
    expect(ids('cafe')).toEqual(['cafe'])
    expect(ids('jorgito choc')).toEqual(['alfajor'])
    expect(ids('COCA')).toEqual(['coca'])
  })

  it('pone primero los que empiezan con lo buscado', () => {
    expect(ids('a')).toEqual(['agua', 'alfajor', 'cafe', 'coca'])
  })

  it('sin texto devuelve todo ordenado por nombre', () => {
    expect(ids('  ')).toEqual(['agua', 'alfajor', 'cafe', 'coca'])
  })
})
