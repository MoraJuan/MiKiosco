import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ErrorDeApi } from '../../api'
import { useConexion } from '../../estado/conexion'
import { entrar } from '../../estado/sesion'
import { IconoBolsa } from '../../Iconos'

/**
 * Entrar en la caja con usuario y contraseña. Necesita conexión (la contraseña la verifica la API); una vez
 * adentro, la sesión queda guardada y la caja vende sin red. Enter en el usuario pasa a la contraseña; Enter
 * en la contraseña entra.
 */
export function Entrada() {
  const conexion = useConexion((s) => s.conexion)
  const [usuario, setUsuario] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [entrando, setEntrando] = useState(false)
  const campoUsuario = useRef<HTMLInputElement>(null)
  const campoContrasena = useRef<HTMLInputElement>(null)

  useEffect(() => {
    campoUsuario.current?.focus()
  }, [])

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (entrando) return
    if (!usuario.trim()) return campoUsuario.current?.focus()
    if (!contrasena) return campoContrasena.current?.focus()
    setEntrando(true)
    setError(null)
    try {
      await entrar({ usuario, contrasena })
    } catch (err) {
      setError(
        err instanceof ErrorDeApi && err.sinConexion
          ? 'No hay conexión con el servidor. Para entrar hace falta internet; después la caja vende sin red.'
          : err instanceof ErrorDeApi
            ? err.message
            : 'No se pudo entrar.'
      )
      setContrasena('')
      campoContrasena.current?.focus()
    } finally {
      setEntrando(false)
    }
  }

  const sinConexion = conexion === 'sin red' || conexion === 'sin api'

  return (
    <main className="entrada-a-caja">
      <form className="entrada-a-caja__tarjeta" onSubmit={enviar} aria-labelledby="titulo-entrada">
        <div className="entrada-a-caja__marca">
          <IconoBolsa tamano={44} />
          <span>MiKiosco</span>
        </div>
        <h1 id="titulo-entrada" className="panel-carga__titulo">
          Entrá con tu usuario
        </h1>

        <div className="campo">
          <label className="campo__etiqueta" htmlFor="entrada-usuario">
            Usuario
          </label>
          <input
            ref={campoUsuario}
            id="entrada-usuario"
            className="entrada entrada--grande"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              e.preventDefault()
              campoContrasena.current?.focus()
            }}
          />
        </div>
        <div className="campo">
          <label className="campo__etiqueta" htmlFor="entrada-contrasena">
            Contraseña
          </label>
          <input
            ref={campoContrasena}
            id="entrada-contrasena"
            className="entrada entrada--grande"
            type="password"
            autoComplete="current-password"
            aria-invalid={error ? true : undefined}
            aria-describedby="entrada-error"
            value={contrasena}
            onChange={(e) => setContrasena(e.target.value)}
          />
        </div>

        {error ? (
          <p id="entrada-error" className="aviso aviso--error" role="alert">
            {error}
          </p>
        ) : sinConexion ? (
          <p id="entrada-error" className="aviso aviso--sin-conexion" role="status">
            Sin conexión: para entrar hace falta internet.
          </p>
        ) : null}

        <button type="submit" className="boton boton--primario" disabled={entrando}>
          {entrando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  )
}
