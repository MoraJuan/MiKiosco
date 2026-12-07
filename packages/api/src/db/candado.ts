import { closeSync, openSync, readFileSync, unlinkSync, writeSync } from 'node:fs'

/**
 * PGlite en disco admite un solo proceso a la vez. Si dos procesos abren el mismo directorio, cada uno trabaja con su
 * copia en memoria y al escribir se pisan: se pierde lo último guardado o la base queda sin poder arrancar.
 *
 * El candado es un archivo `<directorio>.lock` con el pid de quien tiene la base abierta. Si el proceso murió sin
 * soltarlo (en Windows, `tsx watch` y Ctrl+C lo cortan sin avisar), el archivo queda pero el pid ya no existe y el
 * próximo proceso lo toma.
 */
export class BaseEnUsoError extends Error {
  constructor(
    readonly directorio: string,
    readonly pid: number
  ) {
    super(
      `La base de ${directorio} ya está abierta por otro proceso (pid ${pid}). PGlite admite un solo proceso a la vez: ` +
        `cerrá la API o el comando que la usa (en Windows puede haber quedado un node suelto: taskkill /pid ${pid} /f).`
    )
    this.name = 'BaseEnUsoError'
  }
}

/** Toma el candado del directorio o falla con `BaseEnUsoError`. Devuelve la función que lo suelta (se puede llamar más de una vez). */
export function tomarCandado(directorio: string, pid: number = process.pid): () => void {
  const archivo = `${directorio}.lock`

  for (let intento = 0; intento < 2; intento++) {
    try {
      const fd = openSync(archivo, 'wx')
      writeSync(fd, String(pid))
      closeSync(fd)
      let suelto = false
      const soltar = () => {
        if (suelto) return
        suelto = true
        process.off('exit', soltar)
        try {
          unlinkSync(archivo)
        } catch {
          // Ya no estaba: nada que soltar.
        }
      }
      process.on('exit', soltar)
      return soltar
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }

    const duenio = pidDelCandado(archivo)
    if (duenio !== null && estaVivo(duenio)) throw new BaseEnUsoError(directorio, duenio)
    // Candado viejo de un proceso que ya no existe: se descarta y se vuelve a intentar.
    try {
      unlinkSync(archivo)
    } catch {
      // Otro proceso lo borró primero: el próximo intento decide.
    }
  }

  throw new BaseEnUsoError(directorio, pidDelCandado(archivo) ?? 0)
}

function pidDelCandado(archivo: string): number | null {
  try {
    const pid = Number(readFileSync(archivo, 'utf8').trim())
    return Number.isInteger(pid) && pid > 0 ? pid : null
  } catch {
    return null
  }
}

function estaVivo(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    // EPERM: existe pero es de otro usuario.
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}
