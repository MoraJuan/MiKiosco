import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { abrirBase } from '../src/db'
import { BaseEnUsoError, tomarCandado } from '../src/db/candado'

describe('candado de PGlite en disco', () => {
  let carpeta: string
  let directorio: string
  let otroProceso: ChildProcess | null = null

  beforeEach(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'kiosco-candado-'))
    directorio = join(carpeta, 'pglite')
  })

  afterEach(() => {
    otroProceso?.kill()
    otroProceso = null
    rmSync(carpeta, { recursive: true, force: true })
  })

  it('deja el pid en el archivo y lo borra al soltar', () => {
    const soltar = tomarCandado(directorio)
    expect(readFileSync(`${directorio}.lock`, 'utf8')).toBe(String(process.pid))
    soltar()
    soltar()
    expect(existsSync(`${directorio}.lock`)).toBe(false)
  })

  it('no deja tomarlo dos veces mientras está tomado', () => {
    const soltar = tomarCandado(directorio)
    expect(() => tomarCandado(directorio)).toThrow(BaseEnUsoError)
    soltar()
    tomarCandado(directorio)()
  })

  it('no deja tomarlo si lo tiene otro proceso vivo', () => {
    otroProceso = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'])
    writeFileSync(`${directorio}.lock`, String(otroProceso.pid))
    expect(() => tomarCandado(directorio)).toThrow(`pid ${otroProceso.pid}`)
  })

  it('toma un candado viejo de un proceso que ya no existe', async () => {
    const muerto = spawn(process.execPath, ['-e', ''])
    await new Promise((listo) => muerto.on('exit', listo))
    writeFileSync(`${directorio}.lock`, String(muerto.pid))
    const soltar = tomarCandado(directorio)
    expect(readFileSync(`${directorio}.lock`, 'utf8')).toBe(String(process.pid))
    soltar()
  })

  it('abrirBase no abre un directorio que ya está abierto, y lo suelta al cerrar', async () => {
    const base = await abrirBase({ directorio })
    await expect(abrirBase({ directorio })).rejects.toThrow(BaseEnUsoError)
    await base.cerrar()
    expect(existsSync(`${directorio}.lock`)).toBe(false)
    const otraVez = await abrirBase({ directorio })
    await otraVez.cerrar()
  }, 60_000)
})
