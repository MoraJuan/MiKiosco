import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { crearCiclo } from '../src/estado/ciclo'

describe('crearCiclo', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  /** Una tarea que sale bien o mal según `salir`, y anota cuándo corrió. */
  function tarea() {
    const t = {
      salir: true,
      corridas: [] as number[],
      correr: async () => {
        t.corridas.push(Date.now())
        return t.salir
      }
    }
    return t
  }

  it('corre al iniciar y después cada `enOrden` mientras sale bien', async () => {
    const t = tarea()
    const inicio = Date.now()
    crearCiclo(t.correr, { enOrden: 30_000 }).iniciar()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(t.corridas.map((c) => c - inicio)).toEqual([0, 30_000, 60_000])
  })

  it('si falla, reintenta pronto y cada vez más espaciado, hasta el máximo; al volver a andar, vuelve al ritmo normal', async () => {
    const t = tarea()
    t.salir = false
    const inicio = Date.now()
    crearCiclo(t.correr, { minimo: 2_000, maximo: 10_000, enOrden: 30_000 }).iniciar()
    await vi.advanceTimersByTimeAsync(2_000 + 4_000 + 8_000 + 10_000)
    expect(t.corridas.map((c) => c - inicio)).toEqual([0, 2_000, 6_000, 14_000, 24_000])

    t.salir = true
    await vi.advanceTimersByTimeAsync(10_000)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(t.corridas.map((c) => c - inicio).slice(5)).toEqual([34_000, 64_000])
  })

  it('`ahora` corre enseguida sin esperar el próximo turno', async () => {
    const t = tarea()
    const ciclo = crearCiclo(t.correr, { enOrden: 30_000 })
    ciclo.iniciar()
    await vi.advanceTimersByTimeAsync(1_000)
    ciclo.ahora()
    await vi.advanceTimersByTimeAsync(0)
    expect(t.corridas).toHaveLength(2)
  })

  it('nunca corren dos pasadas a la vez: un `ahora` durante una pasada la repite al terminar', async () => {
    let enCurso = 0
    let maximo = 0
    let corridas = 0
    const lenta = async () => {
      enCurso++
      corridas++
      maximo = Math.max(maximo, enCurso)
      await new Promise((r) => setTimeout(r, 1_000))
      enCurso--
      return true
    }
    const ciclo = crearCiclo(lenta, { enOrden: 30_000 })
    ciclo.iniciar()
    ciclo.ahora()
    ciclo.ahora()
    await vi.advanceTimersByTimeAsync(2_500)
    expect(maximo).toBe(1)
    expect(corridas).toBe(2)
  })

  it('una tarea que lanza cuenta como falla y el ciclo sigue', async () => {
    let corridas = 0
    const ciclo = crearCiclo(
      async () => {
        corridas++
        throw new Error('boom')
      },
      { minimo: 1_000, maximo: 1_000 }
    )
    ciclo.iniciar()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(corridas).toBe(3)
  })

  it('`detener` corta los próximos turnos', async () => {
    const t = tarea()
    const ciclo = crearCiclo(t.correr, { enOrden: 1_000 })
    ciclo.iniciar()
    await vi.advanceTimersByTimeAsync(0)
    ciclo.detener()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(t.corridas).toHaveLength(1)
  })
})
