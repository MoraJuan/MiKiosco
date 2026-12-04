import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { guardarSesion, leerSesion, type Almacen } from '../src/estado/sesion'

function almacenDePrueba(): Almacen & { datos: Map<string, string> } {
  const datos = new Map<string, string>()
  return {
    datos,
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => void datos.set(k, v),
    removeItem: (k) => void datos.delete(k)
  }
}

const sesion = { token: 'abc', usuario: { id: 'u1', nombre: 'Lucía', usuario: 'lucia', rol: 'empleado' as const } }

describe('la sesión guardada en la caja', () => {
  it('sobrevive a recargar: lo que se guarda se vuelve a leer igual', () => {
    const almacen = almacenDePrueba()
    guardarSesion(almacen, sesion)
    expect(leerSesion(almacen)).toEqual(sesion)
  })

  it('al salir se borra', () => {
    const almacen = almacenDePrueba()
    guardarSesion(almacen, sesion)
    guardarSesion(almacen, null)
    expect(leerSesion(almacen)).toBeNull()
    expect(almacen.datos.size).toBe(0)
  })

  it('lo guardado roto o con un rol desconocido no cuenta como sesión', () => {
    const almacen = almacenDePrueba()
    almacen.setItem('kiosco.sesion', '{no es json')
    expect(leerSesion(almacen)).toBeNull()
    almacen.setItem('kiosco.sesion', JSON.stringify({ ...sesion, usuario: { ...sesion.usuario, rol: 'admin' } }))
    expect(leerSesion(almacen)).toBeNull()
    expect(leerSesion(null)).toBeNull()
  })
})
