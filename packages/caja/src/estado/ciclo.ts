/**
 * Corre una tarea (la sincronización) de fondo, sin que nadie la espere. Si sale bien, la repite cada
 * `enOrden`; si falla, reintenta a los `minimo` y duplica la espera hasta `maximo`, así sin red no insiste
 * de más y apenas vuelve la conexión se entera rápido. Nunca corren dos pasadas a la vez: un `ahora` que llega
 * en medio de una pasada la repite al terminar.
 */
export interface Ciclo {
  iniciar(): void
  /** Corre ya, sin esperar el próximo turno (al volver la red, al cerrar una venta). */
  ahora(): void
  detener(): void
}

export interface OpcionesDelCiclo {
  minimo?: number
  maximo?: number
  enOrden?: number
}

export function crearCiclo(
  tarea: () => Promise<boolean>,
  { minimo = 2_000, maximo = 60_000, enOrden = 30_000 }: OpcionesDelCiclo = {}
): Ciclo {
  let temporizador: ReturnType<typeof setTimeout> | null = null
  let corriendo = false
  let repetir = false
  let activo = false
  let espera = minimo

  const programar = (ms: number) => {
    if (temporizador) clearTimeout(temporizador)
    temporizador = activo ? setTimeout(correr, ms) : null
  }

  async function correr() {
    if (!activo) return
    if (corriendo) {
      repetir = true
      return
    }
    if (temporizador) clearTimeout(temporizador)
    temporizador = null
    corriendo = true
    let salioBien = false
    try {
      salioBien = await tarea()
    } catch {
      salioBien = false
    }
    corriendo = false
    if (repetir) {
      repetir = false
      void correr()
      return
    }
    if (salioBien) {
      espera = minimo
      programar(enOrden)
    } else {
      programar(espera)
      espera = Math.min(espera * 2, maximo)
    }
  }

  return {
    iniciar() {
      activo = true
      void correr()
    },
    ahora() {
      void correr()
    },
    detener() {
      activo = false
      programar(0)
    }
  }
}
