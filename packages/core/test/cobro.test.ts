import { describe, expect, it } from 'vitest'
import { estadoDelCobro, iniciarCobro, quitarUltimoPago, registrarPago, type Cobro, type MedioDePago } from '../src/cobro'

/** Registra un pago que se espera válido y devuelve el cobro que queda. */
function pagar(cobro: Cobro, medio: MedioDePago, monto?: number): Cobro {
  const r = registrarPago(cobro, medio, monto)
  if (!r.ok) throw new Error(r.error)
  return r.cobro
}

describe('cobro', () => {
  it('con efectivo de más, el cobro queda completo y da el vuelto', () => {
    const cobro = pagar(iniciarCobro(380050), 'efectivo', 500000)
    expect(estadoDelCobro(cobro)).toEqual({
      totalCentavos: 380050,
      pagadoCentavos: 500000,
      faltaCentavos: 0,
      vueltoCentavos: 119950,
      completo: true
    })
  })

  it('sin monto, el pago es justo lo que falta', () => {
    const cobro = pagar(iniciarCobro(380050), 'efectivo')
    expect(estadoDelCobro(cobro)).toMatchObject({ pagadoCentavos: 380050, vueltoCentavos: 0, completo: true })
  })

  it('se puede pagar con varios medios: una parte con débito y el resto en efectivo', () => {
    let cobro = pagar(iniciarCobro(380050), 'debito', 300000)
    expect(estadoDelCobro(cobro)).toMatchObject({ faltaCentavos: 80050, completo: false })
    cobro = pagar(cobro, 'efectivo', 100000)
    expect(estadoDelCobro(cobro)).toMatchObject({ faltaCentavos: 0, vueltoCentavos: 19950, completo: true })
    expect(cobro.pagos).toEqual([
      { medio: 'debito', montoCentavos: 300000 },
      { medio: 'efectivo', montoCentavos: 100000 }
    ])
  })

  it('dos pagos con el mismo medio se juntan en uno', () => {
    let cobro = pagar(iniciarCobro(100000), 'efectivo', 20000)
    cobro = pagar(cobro, 'qr', 30000)
    cobro = pagar(cobro, 'efectivo', 50000)
    expect(cobro.pagos).toEqual([
      { medio: 'efectivo', montoCentavos: 70000 },
      { medio: 'qr', montoCentavos: 30000 }
    ])
  })

  it('con tarjeta, QR o transferencia no se puede pagar más de lo que falta: el vuelto solo sale del efectivo', () => {
    const cobro = pagar(iniciarCobro(100000), 'efectivo', 40000)
    const r = registrarPago(cobro, 'debito', 70000)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/\$\s?600,00/)
  })

  it('el vuelto nunca supera lo que se pagó en efectivo', () => {
    let cobro = pagar(iniciarCobro(100000), 'transferencia', 60000)
    cobro = pagar(cobro, 'efectivo', 100000)
    expect(estadoDelCobro(cobro)).toMatchObject({ vueltoCentavos: 60000, completo: true })
  })

  it('no se aceptan montos en cero, negativos ni con fracciones de centavo', () => {
    const cobro = iniciarCobro(100000)
    expect(registrarPago(cobro, 'efectivo', 0).ok).toBe(false)
    expect(registrarPago(cobro, 'efectivo', -500).ok).toBe(false)
    expect(registrarPago(cobro, 'efectivo', 10.5).ok).toBe(false)
  })

  it('un cobro ya completo no acepta más pagos', () => {
    const cobro = pagar(iniciarCobro(100000), 'qr')
    expect(registrarPago(cobro, 'efectivo', 100).ok).toBe(false)
  })

  it('quitar el último pago vuelve a dejar pendiente lo que cubría', () => {
    let cobro = pagar(iniciarCobro(100000), 'debito', 60000)
    cobro = pagar(cobro, 'efectivo', 50000)
    cobro = quitarUltimoPago(cobro)
    expect(cobro.pagos).toEqual([{ medio: 'debito', montoCentavos: 60000 }])
    expect(estadoDelCobro(cobro)).toMatchObject({ faltaCentavos: 40000, completo: false })
  })
})
