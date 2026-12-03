import { describe, expect, it } from 'vitest'
import { textoConexion } from '../src/estado/conexion'

describe('textoConexion', () => {
  it('aclara que sin conexión se sigue vendiendo', () => {
    expect(textoConexion('sin red')).toMatch(/se sigue vendiendo/)
    expect(textoConexion('sin api')).toMatch(/se sigue vendiendo/)
  })
})
