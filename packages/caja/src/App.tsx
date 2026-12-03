import { formatearPesos } from '@kiosco/core'
import { textoConexion, useConexion } from './estado/conexion'

export function App() {
  const conexion = useConexion((s) => s.conexion)

  return (
    <div className="caja">
      <header className="barra">
        <span className="marca">Kiosco</span>
        <span className={`conexion conexion--${conexion.replace(' ', '-')}`} role="status">
          {textoConexion(conexion)}
        </span>
      </header>
      <main className="venta">
        <p className="total-etiqueta">Total</p>
        <p className="total">{formatearPesos(0)}</p>
      </main>
    </div>
  )
}
