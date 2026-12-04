import { abrirTurno } from '@kiosco/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hashDeContrasena, verificarContrasena } from '../src/usuarios'
import { CONTRASENA_DUENO, CONTRASENA_EMPLEADO, prepararApi, type Api } from './ayudas'

const DIA = '?desde=2026-12-03T00:00:00.000Z&hasta=2026-12-04T00:00:00.000Z'

describe('contraseñas', () => {
  it('se verifica la correcta y no otra; dos hashes de la misma contraseña son distintos', async () => {
    const hash = await hashDeContrasena('mate-amargo', 1_000)
    expect(hash).not.toContain('mate-amargo')
    expect(await verificarContrasena('mate-amargo', hash)).toBe(true)
    expect(await verificarContrasena('mate-dulce', hash)).toBe(false)
    expect(await hashDeContrasena('mate-amargo', 1_000)).not.toBe(hash)
    expect(await verificarContrasena('x', 'cualquier-cosa')).toBe(false)
  })
})

describe('sesiones', () => {
  let api: Api
  beforeEach(async () => {
    api = await prepararApi()
  })
  afterEach(() => api.cerrar())

  it('entrar devuelve un token y quién entró; con él la caja sabe quién está', async () => {
    const res = await api.pedirSinSesion('POST', '/api/sesion', { usuario: 'Lucia ', contrasena: CONTRASENA_EMPLEADO })
    expect(res.status).toBe(201)
    expect(res.json.usuario).toEqual({ id: api.empleado.id, nombre: 'Lucía', usuario: 'lucia', rol: 'empleado' })

    const yo = await api.pedirConSesion(res.json.token)('GET', '/api/sesion')
    expect(yo.status).toBe(200)
    expect(yo.json.usuario).toEqual(res.json.usuario)
  })

  it('con contraseña equivocada, usuario inexistente o de otro comercio responde 401 con el mismo mensaje', async () => {
    const mala = await api.pedirSinSesion('POST', '/api/sesion', { usuario: 'lucia', contrasena: 'otra' })
    const inexistente = await api.pedirSinSesion('POST', '/api/sesion', { usuario: 'nadie', contrasena: 'otra' })
    const ajeno = await api.pedirSinSesion('POST', '/api/sesion', { usuario: 'ana', contrasena: CONTRASENA_DUENO })
    for (const r of [mala, inexistente, ajeno]) {
      expect(r.status).toBe(401)
      expect(r.json.error).toBe('Usuario o contraseña incorrectos.')
    }
  })

  it('salir cierra la sesión: el token deja de servir y la API avisa con `codigo: sesion`', async () => {
    const token = await api.entrar('lucia', CONTRASENA_EMPLEADO)
    expect((await api.pedirConSesion(token)('DELETE', '/api/sesion')).status).toBe(200)
    const despues = await api.pedirConSesion(token)('GET', '/api/catalogo')
    expect(despues.status).toBe(401)
    expect(despues.json.codigo).toBe('sesion')
  })

  it('una sesión no sirve en otra caja', async () => {
    const res = await api.app.request('/api/catalogo', {
      headers: { Authorization: `Bearer ${api.tokens.cajaKiosco}`, 'X-Sesion': api.tokens.sesionDueno }
    })
    expect(res.status).toBe(401)
  })

  it('sin nadie adentro la caja igual sube ventas y turnos, pero no lee reportes', async () => {
    const r = abrirTurno(1_000_000, { ahora: Date.UTC(2026, 11, 3, 9) })
    if (!r.ok) throw new Error(r.error)
    const turno = JSON.parse(JSON.stringify(r.turno))
    const subida = await api.pedirSinSesion('POST', '/api/caja', { turnos: [turno], movimientos: [] })
    expect(subida.status).toBe(200)
    expect(subida.json.guardados).toEqual([turno.id])
    expect((await api.pedirSinSesion('GET', `/api/ventas${DIA}`)).status).toBe(403)
    expect((await api.pedirSinSesion('GET', `/api/turnos${DIA}`)).status).toBe(403)
  })
})

describe('permisos del empleado', () => {
  let api: Api
  let comoEmpleado: Api['pedir']
  beforeEach(async () => {
    api = await prepararApi()
    comoEmpleado = api.pedirConSesion(await api.entrar('lucia', CONTRASENA_EMPLEADO))
  })
  afterEach(() => api.cerrar())

  it('no ve costos ni márgenes en el catálogo; el dueño sí', async () => {
    await api.pedir('POST', '/api/productos', { nombre: 'Yerba 1 kg', costoCentavos: 300000, margenPorcentaje: 40 })

    const delDueno = (await api.pedir('GET', '/api/catalogo')).json.productos[0]
    expect(delDueno).toMatchObject({ costoCentavos: 300000, margenPorcentaje: 40, precioCentavos: 420000 })

    const delEmpleado = (await comoEmpleado('GET', '/api/catalogo')).json.productos[0]
    expect(delEmpleado).toMatchObject({ costoCentavos: null, margenPorcentaje: null, precioCentavos: 420000 })

    const sinSesion = (await api.pedirSinSesion('GET', '/api/catalogo')).json.productos[0]
    expect(sinSesion).toMatchObject({ costoCentavos: null, margenPorcentaje: null })
  })

  it('carga productos con precio pero no con costo o margen; lo que le devuelve no trae costos', async () => {
    const conCosto = await comoEmpleado('POST', '/api/productos', { nombre: 'Pan', costoCentavos: 100, margenPorcentaje: 10 })
    expect(conCosto.status).toBe(403)

    const alta = await comoEmpleado('POST', '/api/productos', { nombre: 'Pan', precioCentavos: 150000 })
    expect(alta.status).toBe(201)

    // El dueño le pone costo; el empleado cambia el precio sin tocar el costo, y no lo ve en la respuesta.
    await api.pedir('PATCH', `/api/productos/${alta.json.id}`, { costoCentavos: 100000 })
    const precio = await comoEmpleado('PATCH', `/api/productos/${alta.json.id}`, { precioCentavos: 160000 })
    expect(precio.status).toBe(200)
    expect(precio.json).toMatchObject({ precioCentavos: 160000, costoCentavos: null })
    expect((await comoEmpleado('PATCH', `/api/productos/${alta.json.id}`, { costoCentavos: null })).status).toBe(403)
    expect((await api.pedir('GET', '/api/catalogo')).json.productos[0].costoCentavos).toBe(100000)
  })

  it('no lee ventas ni turnos ni administra usuarios', async () => {
    expect((await comoEmpleado('GET', `/api/ventas${DIA}`)).status).toBe(403)
    expect((await comoEmpleado('GET', `/api/turnos${DIA}`)).status).toBe(403)
    expect((await comoEmpleado('GET', '/api/usuarios')).status).toBe(403)
    const alta = await comoEmpleado('POST', '/api/usuarios', { nombre: 'Yo', usuario: 'yo', contrasena: 'secreta1', rol: 'dueno' })
    expect(alta.status).toBe(403)
  })
})

describe('el dueño administra los empleados', () => {
  let api: Api
  beforeEach(async () => {
    api = await prepararApi()
  })
  afterEach(() => api.cerrar())

  it('da de alta un empleado, que puede entrar; no se repite el usuario', async () => {
    const alta = await api.pedir('POST', '/api/usuarios', { nombre: 'Marcos', usuario: 'Marcos', contrasena: 'marcos123' })
    expect(alta.status).toBe(201)
    expect(alta.json).toEqual({ id: expect.any(String), nombre: 'Marcos', usuario: 'marcos', rol: 'empleado', activo: true })
    expect(alta.json).not.toHaveProperty('contrasenaHash')
    expect(await api.entrar('marcos', 'marcos123')).toEqual(expect.any(String))

    const repetido = await api.pedir('POST', '/api/usuarios', { nombre: 'Otro Marcos', usuario: 'marcos', contrasena: 'marcos456' })
    expect(repetido.status).toBe(409)

    const corta = await api.pedir('POST', '/api/usuarios', { nombre: 'X', usuario: 'x', contrasena: '123' })
    expect(corta.status).toBe(400)

    const lista = (await api.pedir('GET', '/api/usuarios')).json.usuarios
    expect(lista.map((u: { usuario: string }) => u.usuario)).toEqual(['lucia', 'marcos', 'pepe'])
  })

  it('la baja cierra las sesiones del empleado y no lo deja volver a entrar', async () => {
    const sesion = await api.entrar('lucia', CONTRASENA_EMPLEADO)
    const baja = await api.pedir('PATCH', `/api/usuarios/${api.empleado.id}`, { activo: false })
    expect(baja.status).toBe(200)
    expect(baja.json.activo).toBe(false)

    const despues = await api.pedirConSesion(sesion)('GET', '/api/catalogo')
    expect(despues.status).toBe(401)
    expect(despues.json.codigo).toBe('sesion')
    const otraVez = await api.pedirSinSesion('POST', '/api/sesion', { usuario: 'lucia', contrasena: CONTRASENA_EMPLEADO })
    expect(otraVez.status).toBe(401)

    // Alta de nuevo: vuelve a entrar.
    await api.pedir('PATCH', `/api/usuarios/${api.empleado.id}`, { activo: true })
    expect(await api.entrar('lucia', CONTRASENA_EMPLEADO)).toEqual(expect.any(String))
  })

  it('cambiar la contraseña cierra las sesiones viejas y la nueva es la que vale', async () => {
    const sesion = await api.entrar('lucia', CONTRASENA_EMPLEADO)
    await api.pedir('PATCH', `/api/usuarios/${api.empleado.id}`, { contrasena: 'nueva-clave' })
    expect((await api.pedirConSesion(sesion)('GET', '/api/sesion')).status).toBe(401)
    expect((await api.pedirSinSesion('POST', '/api/sesion', { usuario: 'lucia', contrasena: CONTRASENA_EMPLEADO })).status).toBe(401)
    expect(await api.entrar('lucia', 'nueva-clave')).toEqual(expect.any(String))
  })

  it('no puede darse de baja ni sacarse el rol a sí mismo', async () => {
    expect((await api.pedir('PATCH', `/api/usuarios/${api.dueno.id}`, { activo: false })).status).toBe(400)
    expect((await api.pedir('PATCH', `/api/usuarios/${api.dueno.id}`, { rol: 'empleado' })).status).toBe(400)
    expect((await api.pedir('PATCH', `/api/usuarios/${api.dueno.id}`, { nombre: 'José' })).status).toBe(200)
    // Su propia sesión sigue abierta después de cambiarse la contraseña.
    expect((await api.pedir('PATCH', `/api/usuarios/${api.dueno.id}`, { contrasena: 'otra-clave' })).status).toBe(200)
    expect((await api.pedir('GET', '/api/sesion')).status).toBe(200)
  })

  it('no ve ni toca los usuarios de otro comercio', async () => {
    expect((await api.pedirOtroComercio('PATCH', `/api/usuarios/${api.empleado.id}`, { activo: false })).status).toBe(404)
    const lista = (await api.pedirOtroComercio('GET', '/api/usuarios')).json.usuarios
    expect(lista.map((u: { usuario: string }) => u.usuario)).toEqual(['ana'])
  })
})
