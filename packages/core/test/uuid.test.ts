import { describe, expect, it } from 'vitest'
import { uuidV7 } from '../src'

const FORMATO_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('uuidV7', () => {
  it('tiene el formato de un UUID versión 7', () => {
    expect(uuidV7()).toMatch(FORMATO_V7)
  })

  it('lleva el milisegundo en los primeros 48 bits', () => {
    const sinAzar = (bytes: Uint8Array) => bytes.fill(0)
    // 2026-12-03T00:00:00.000Z = 0x01a2_3933_6800 ms
    expect(uuidV7(Date.UTC(2026, 11, 3), sinAzar)).toBe('01a23933-6800-7000-8000-000000000000')
  })

  it('ordena por fecha al compararlos como texto', () => {
    const antes = uuidV7(Date.UTC(2026, 0, 1))
    const despues = uuidV7(Date.UTC(2026, 0, 1) + 1)
    expect(antes < despues).toBe(true)
  })

  it('no se repite', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => uuidV7()))
    expect(ids.size).toBe(1000)
  })
})
