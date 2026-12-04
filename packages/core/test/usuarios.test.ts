import { describe, expect, it } from 'vitest'
import { cambiosDeUsuarioSchema, credencialesSchema, puede, usuarioNuevoSchema } from '../src'

describe('puede', () => {
  it('el dueño puede todo', () => {
    for (const permiso of ['verCostos', 'anularVentas', 'retirarEfectivo', 'administrarUsuarios', 'verReportes', 'actualizarPrecios'] as const) {
      expect(puede('dueno', permiso)).toBe(true)
    }
  })

  it('el empleado no ve costos, no anula, no retira efectivo, no administra usuarios, no ve reportes ni actualiza precios', () => {
    for (const permiso of ['verCostos', 'anularVentas', 'retirarEfectivo', 'administrarUsuarios', 'verReportes', 'actualizarPrecios'] as const) {
      expect(puede('empleado', permiso)).toBe(false)
    }
  })

  it('sin nadie adentro no hay permisos', () => {
    expect(puede(null, 'verCostos')).toBe(false)
    expect(puede(undefined, 'anularVentas')).toBe(false)
  })
})

describe('esquemas de usuarios', () => {
  it('el usuario se guarda en minúsculas y sin espacios; el rol por defecto es empleado', () => {
    expect(usuarioNuevoSchema.parse({ nombre: ' Lucía ', usuario: ' Lucia.G ', contrasena: 'secreta' })).toEqual({
      nombre: 'Lucía',
      usuario: 'lucia.g',
      contrasena: 'secreta',
      rol: 'empleado'
    })
  })

  it('rechaza usuarios con espacios o acentos y contraseñas cortas, con mensajes para mostrar', () => {
    const conEspacio = usuarioNuevoSchema.safeParse({ nombre: 'L', usuario: 'lu cia', contrasena: 'secreta' })
    expect(conEspacio.error?.issues[0]?.message).toMatch(/solo puede tener/)
    const corta = usuarioNuevoSchema.safeParse({ nombre: 'L', usuario: 'lucia', contrasena: '123' })
    expect(corta.error?.issues[0]?.message).toMatch(/al menos 6/)
  })

  it('las credenciales comparan el usuario sin mayúsculas', () => {
    expect(credencialesSchema.parse({ usuario: ' PEPE ', contrasena: 'x' })).toEqual({ usuario: 'pepe', contrasena: 'x' })
    expect(credencialesSchema.safeParse({ usuario: 'pepe', contrasena: '' }).success).toBe(false)
  })

  it('la edición pide al menos un cambio', () => {
    expect(cambiosDeUsuarioSchema.safeParse({}).success).toBe(false)
    expect(cambiosDeUsuarioSchema.parse({ activo: false })).toEqual({ activo: false })
  })
})
