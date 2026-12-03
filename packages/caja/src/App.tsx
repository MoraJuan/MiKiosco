import { useEffect } from 'react'
import { textoConexion, useConexion } from './estado/conexion'
import { irA, PANTALLAS, pantallaDeTecla, usePantalla } from './estado/navegacion'
import { Productos } from './pantallas/productos/Productos'
import { Venta } from './pantallas/venta/Venta'

export function App() {
  const conexion = useConexion((s) => s.conexion)
  const pantalla = usePantalla((s) => s.pantalla)

  // F1, F2…: cambian de pantalla desde cualquier lado, aunque el foco esté en un campo.
  useEffect(() => {
    const alApretar = (e: KeyboardEvent) => {
      const destino = pantallaDeTecla(e.key)
      if (!destino || e.altKey || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      irA(destino)
    }
    window.addEventListener('keydown', alApretar)
    return () => window.removeEventListener('keydown', alApretar)
  }, [])

  return (
    <div className="caja">
      <header className="barra">
        <span className="marca">Kiosco</span>
        <nav className="navegacion" aria-label="Pantallas">
          {PANTALLAS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="pestana"
              aria-current={pantalla === p.id ? 'page' : undefined}
              aria-keyshortcuts={p.tecla}
              onClick={() => irA(p.id)}
            >
              <span className="tecla">{p.tecla}</span>
              {p.titulo}
            </button>
          ))}
        </nav>
        <span className={`conexion conexion--${conexion.replace(' ', '-')}`} role="status">
          {textoConexion(conexion)}
        </span>
      </header>
      {/* Las pantallas quedan montadas: cambiar con F1/F2 no pierde lo que se estaba tipeando. */}
      <main className="pantalla" hidden={pantalla !== 'venta'}>
        <Venta activa={pantalla === 'venta'} />
      </main>
      <main className="pantalla" hidden={pantalla !== 'productos'}>
        <Productos activa={pantalla === 'productos'} />
      </main>
    </div>
  )
}
