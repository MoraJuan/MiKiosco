import { NOMBRE_DE_ROL, usuarioNuevoSchema, type Rol } from '@kiosco/core'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ErrorDeApi } from '../../api'
import { crearUsuario, editarUsuario, listarUsuarios, type UsuarioDelComercio } from '../../datos/usuarios'
import { useConexion } from '../../estado/conexion'
import { useSesion } from '../../estado/sesion'

type Aviso = { tipo: 'error' | 'hecho'; texto: string } | null

const mensajeDe = (error: unknown) => (error instanceof ErrorDeApi ? error.message : 'No se pudo guardar.')
const vacio = { nombre: '', usuario: '', contrasena: '', rol: 'empleado' as Rol }

/**
 * La pantalla de usuarios (F4), solo para el dueño: dar de alta empleados, cambiarles la contraseña y darlos de
 * baja. La baja cierra su sesión en todas las cajas apenas tengan conexión. Todo pasa por la API.
 */
export function Usuarios({ activa }: { activa: boolean }) {
  const yo = useSesion((s) => s.sesion?.usuario.id)
  const conexion = useConexion((s) => s.conexion)
  const [usuarios, setUsuarios] = useState<UsuarioDelComercio[] | null>(null)
  const [nuevo, setNuevo] = useState(vacio)
  const [aviso, setAviso] = useState<Aviso>(null)
  const [guardando, setGuardando] = useState(false)
  const [cambiandoClave, setCambiandoClave] = useState<{ id: string; contrasena: string } | null>(null)
  const primerCampo = useRef<HTMLInputElement>(null)

  const leer = async () => {
    try {
      setUsuarios(await listarUsuarios())
    } catch (error) {
      setAviso({ tipo: 'error', texto: mensajeDe(error) })
    }
  }

  useEffect(() => {
    if (!activa) return
    void leer()
    primerCampo.current?.focus()
  }, [activa])

  const agregar = async (e: FormEvent) => {
    e.preventDefault()
    setAviso(null)
    const lectura = usuarioNuevoSchema.safeParse(nuevo)
    if (!lectura.success) return setAviso({ tipo: 'error', texto: lectura.error.issues[0]?.message ?? 'Revisá los datos.' })
    setGuardando(true)
    try {
      const creado = await crearUsuario(lectura.data)
      setAviso({ tipo: 'hecho', texto: `Listo: ${creado.nombre} ya puede entrar como «${creado.usuario}».` })
      setNuevo(vacio)
      primerCampo.current?.focus()
      await leer()
    } catch (error) {
      setAviso({ tipo: 'error', texto: mensajeDe(error) })
    } finally {
      setGuardando(false)
    }
  }

  const cambiarActivo = async (u: UsuarioDelComercio) => {
    setAviso(null)
    try {
      await editarUsuario(u.id, { activo: !u.activo })
      setAviso({
        tipo: 'hecho',
        texto: u.activo ? `${u.nombre} quedó de baja: ya no puede entrar y se cierra su sesión.` : `${u.nombre} puede volver a entrar.`
      })
      await leer()
    } catch (error) {
      setAviso({ tipo: 'error', texto: mensajeDe(error) })
    }
  }

  const guardarClave = async () => {
    if (!cambiandoClave) return
    setAviso(null)
    try {
      const u = await editarUsuario(cambiandoClave.id, { contrasena: cambiandoClave.contrasena })
      setCambiandoClave(null)
      setAviso({ tipo: 'hecho', texto: `Contraseña de ${u.nombre} cambiada.` })
    } catch (error) {
      setAviso({ tipo: 'error', texto: mensajeDe(error) })
    }
  }

  return (
    <section className="lista" aria-label="Usuarios">
      {conexion === 'sin red' || conexion === 'sin api' ? (
        <p className="aviso aviso--sin-conexion" role="status">
          Sin conexión con el servidor: para ver y cambiar usuarios hace falta internet. La venta sigue andando.
        </p>
      ) : null}

      <form className="alta-en-linea" onSubmit={agregar} aria-label="Agregar usuario">
        <label className="campo">
          <span className="campo__etiqueta">Nombre</span>
          <input
            ref={primerCampo}
            className="entrada"
            autoComplete="off"
            placeholder="Lucía Gómez"
            value={nuevo.nombre}
            onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })}
          />
        </label>
        <label className="campo">
          <span className="campo__etiqueta">Usuario</span>
          <input
            className="entrada"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="lucia"
            value={nuevo.usuario}
            onChange={(e) => setNuevo({ ...nuevo, usuario: e.target.value })}
          />
        </label>
        <label className="campo">
          <span className="campo__etiqueta">Contraseña</span>
          <input
            className="entrada"
            type="password"
            autoComplete="new-password"
            placeholder="Al menos 6"
            value={nuevo.contrasena}
            onChange={(e) => setNuevo({ ...nuevo, contrasena: e.target.value })}
          />
        </label>
        <label className="campo">
          <span className="campo__etiqueta">Rol</span>
          <select className="entrada" value={nuevo.rol} onChange={(e) => setNuevo({ ...nuevo, rol: e.target.value as Rol })}>
            <option value="empleado">{NOMBRE_DE_ROL.empleado}</option>
            <option value="dueno">{NOMBRE_DE_ROL.dueno}</option>
          </select>
        </label>
        <button type="submit" className="boton boton--primario" disabled={guardando}>
          {guardando ? 'Guardando…' : 'Agregar usuario'}
        </button>
      </form>
      <p className="lista__pie">
        El empleado vende, carga productos y abre o cierra la caja. No ve costos ni márgenes, no anula ventas y no retira
        efectivo.
      </p>

      {aviso ? (
        <p className={`aviso aviso--${aviso.tipo}`} role={aviso.tipo === 'error' ? 'alert' : 'status'}>
          {aviso.texto}
        </p>
      ) : null}

      {usuarios === null ? (
        <p className="vacio">Cargando usuarios…</p>
      ) : (
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">Nombre</th>
              <th scope="col">Usuario</th>
              <th scope="col">Rol</th>
              <th scope="col">Estado</th>
              <th scope="col">
                <span className="visualmente-oculto">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {usuarios.map((u) => (
              <tr key={u.id} className={u.activo ? undefined : 'tabla__inactivo'}>
                <td>
                  {u.nombre}
                  {u.id === yo ? ' (vos)' : ''}
                </td>
                <td>{u.usuario}</td>
                <td>{NOMBRE_DE_ROL[u.rol]}</td>
                <td>{u.activo ? 'Activo' : 'De baja'}</td>
                <td>
                  {cambiandoClave?.id === u.id ? (
                    <div className="acciones">
                      <input
                        className="entrada"
                        type="password"
                        autoComplete="new-password"
                        aria-label={`Contraseña nueva de ${u.nombre}`}
                        placeholder="Contraseña nueva"
                        autoFocus
                        value={cambiandoClave.contrasena}
                        onChange={(e) => setCambiandoClave({ id: u.id, contrasena: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            void guardarClave()
                          } else if (e.key === 'Escape') {
                            e.preventDefault()
                            setCambiandoClave(null)
                          }
                        }}
                      />
                      <button type="button" className="boton boton--primario" onClick={() => void guardarClave()}>
                        Guardar
                      </button>
                      <button type="button" className="boton boton--texto" onClick={() => setCambiandoClave(null)}>
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <div className="acciones">
                      <button type="button" className="boton" onClick={() => setCambiandoClave({ id: u.id, contrasena: '' })}>
                        Cambiar contraseña
                      </button>
                      {u.id === yo ? null : (
                        <button type="button" className="boton boton--texto" onClick={() => void cambiarActivo(u)}>
                          {u.activo ? 'Dar de baja' : 'Reactivar'}
                        </button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
