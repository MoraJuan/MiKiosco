import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, type ComponentType } from 'react'
import { db } from './datos/db'
import { contarPendientes } from './datos/sincronizacion'
import { turnoAbierto } from './datos/turno'
import { textoConexion, useConexion } from './estado/conexion'
import { irA, PANTALLAS, pantallaDeTecla, usePantalla, type Pantalla } from './estado/navegacion'
import { useRechazos } from './estado/sincronizacion'
import { alternarTema, useTema } from './estado/tema'
import { IconoBolsa, IconoCajaRegistradora, IconoCarrito, IconoLuna, IconoPaquete, IconoSol } from './Iconos'
import { Caja } from './pantallas/caja/Caja'
import { Productos } from './pantallas/productos/Productos'
import { Venta } from './pantallas/venta/Venta'

const ICONOS: Record<Pantalla, ComponentType<{ tamano?: number }>> = {
  venta: IconoCarrito,
  productos: IconoPaquete,
  caja: IconoCajaRegistradora
}

export function App() {
  const conexion = useConexion((s) => s.conexion)
  const pantalla = usePantalla((s) => s.pantalla)
  const tema = useTema((s) => s.tema)
  // Se actualiza solo cuando cambia la tabla de ventas: al vender y al confirmar la subida.
  const pendientes = useLiveQuery(() => contarPendientes(db), [], 0)
  const rechazadas = useRechazos((s) => s.rechazadas.length)
  // `false` mientras carga, para no mostrar el aviso de caja cerrada por un instante al arrancar.
  const cajaCerrada = useLiveQuery(async () => !(await turnoAbierto(db)), [], false)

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

  const actual = PANTALLAS.find((p) => p.id === pantalla) ?? PANTALLAS[0]
  const IconoActual = ICONOS[actual.id]

  return (
    <div className="caja">
      <aside className="lateral-app">
        <div className="marca">
          <IconoBolsa tamano={40} />
          <span>Kiosco</span>
        </div>
        <nav className="navegacion" aria-label="Pantallas">
          {PANTALLAS.map((p) => {
            const IconoP = ICONOS[p.id]
            return (
              <button
                key={p.id}
                type="button"
                className="pestana"
                aria-current={pantalla === p.id ? 'page' : undefined}
                aria-keyshortcuts={p.tecla}
                onClick={() => irA(p.id)}
              >
                <IconoP tamano={22} />
                <span className="pestana__titulo">{p.titulo}</span>
                <span className="tecla">{p.tecla}</span>
              </button>
            )
          })}
        </nav>
        <div className="lateral-app__estado">
          {cajaCerrada && pantalla !== 'caja' ? (
            <span className="pendientes pendientes--trabada" role="status">
              Caja sin abrir: F3
            </span>
          ) : null}
          {pendientes > 0 && (
            <span
              className={`pendientes${rechazadas > 0 ? ' pendientes--trabada' : ''}`}
              role="status"
              title={rechazadas > 0 ? `El servidor no aceptó ${rechazadas} todavía; se reintenta solo.` : undefined}
            >
              {pendientes === 1 ? '1 venta sin subir' : `${pendientes} ventas sin subir`}
            </span>
          )}
          <span className={`conexion conexion--${conexion.replace(' ', '-')}`} role="status">
            <span className="conexion__punto" aria-hidden="true" />
            {textoConexion(conexion)}
          </span>
        </div>
      </aside>

      <div className="contenido">
        <header className="encabezado">
          <span className="encabezado__icono">
            <IconoActual tamano={40} />
          </span>
          <div className="encabezado__textos">
            <h1 className="encabezado__titulo">{actual.encabezado}</h1>
            <p className="encabezado__bajada">{actual.bajada}</p>
          </div>
          <button
            type="button"
            className="boton-icono"
            onClick={alternarTema}
            aria-label={tema === 'claro' ? 'Pasar a tema oscuro' : 'Pasar a tema claro'}
            title={tema === 'claro' ? 'Tema oscuro' : 'Tema claro'}
          >
            {tema === 'claro' ? <IconoSol tamano={24} /> : <IconoLuna tamano={22} />}
          </button>
        </header>
        {/* Las pantallas quedan montadas: cambiar con F1, F2 o F3 no pierde lo que se estaba tipeando. */}
        <main className="pantalla" hidden={pantalla !== 'venta'}>
          <Venta activa={pantalla === 'venta'} />
        </main>
        <main className="pantalla" hidden={pantalla !== 'productos'}>
          <Productos activa={pantalla === 'productos'} />
        </main>
        <main className="pantalla" hidden={pantalla !== 'caja'}>
          <Caja activa={pantalla === 'caja'} />
        </main>
      </div>
    </div>
  )
}
