import { NOMBRE_DE_ROL } from '@kiosco/core'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, type ComponentType } from 'react'
import { db } from './datos/db'
import { contarPendientes } from './datos/sincronizacion'
import { turnoAbierto } from './datos/turno'
import { textoConexion, useConexion } from './estado/conexion'
import { irA, pantallaDeTecla, pantallasDe, usePantalla, type Pantalla } from './estado/navegacion'
import { salir, useSesion } from './estado/sesion'
import { useRechazos } from './estado/sincronizacion'
import { alternarTema, useTema } from './estado/tema'
import {
  IconoBolsa,
  IconoCajaRegistradora,
  IconoCarrito,
  IconoCamion,
  IconoCuaderno,
  IconoEtiqueta,
  IconoLuna,
  IconoPaquete,
  IconoPersonas,
  IconoSalir,
  IconoSol
} from './Iconos'
import { Caja } from './pantallas/caja/Caja'
import { Clientes } from './pantallas/clientes/Clientes'
import { Entrada } from './pantallas/entrada/Entrada'
import { Mercaderia } from './pantallas/mercaderia/Mercaderia'
import { Precios } from './pantallas/precios/Precios'
import { Productos } from './pantallas/productos/Productos'
import { Usuarios } from './pantallas/usuarios/Usuarios'
import { Venta } from './pantallas/venta/Venta'

const ICONOS: Record<Pantalla, ComponentType<{ tamano?: number }>> = {
  venta: IconoCarrito,
  productos: IconoPaquete,
  caja: IconoCajaRegistradora,
  usuarios: IconoPersonas,
  precios: IconoEtiqueta,
  mercaderia: IconoCamion,
  clientes: IconoCuaderno
}

/** Sin nadie adentro, la caja pide entrar. La sincronización de fondo sigue igual (sube lo pendiente). */
export function App() {
  const sesion = useSesion((s) => s.sesion)
  return sesion ? <CajaConSesion key={sesion.usuario.id} /> : <Entrada />
}

function CajaConSesion() {
  const conexion = useConexion((s) => s.conexion)
  const pantalla = usePantalla((s) => s.pantalla)
  const tema = useTema((s) => s.tema)
  // Se actualiza solo cuando cambia la tabla de ventas: al vender y al confirmar la subida.
  const pendientes = useLiveQuery(() => contarPendientes(db), [], 0)
  const rechazadas = useRechazos((s) => s.rechazadas.length)
  // `false` mientras carga, para no mostrar el aviso de caja cerrada por un instante al arrancar.
  const cajaCerrada = useLiveQuery(async () => !(await turnoAbierto(db)), [], false)
  const usuario = useSesion((s) => s.sesion!.usuario)
  const pantallas = pantallasDe(usuario.rol)

  // F1, F2…: cambian de pantalla desde cualquier lado, aunque el foco esté en un campo.
  useEffect(() => {
    const alApretar = (e: KeyboardEvent) => {
      const destino = pantallaDeTecla(e.key, usuario.rol)
      if (!destino || e.altKey || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      irA(destino)
    }
    window.addEventListener('keydown', alApretar)
    return () => window.removeEventListener('keydown', alApretar)
  }, [usuario.rol])

  const actual = pantallas.find((p) => p.id === pantalla) ?? pantallas[0]!
  const IconoActual = ICONOS[actual.id]

  return (
    <div className="caja">
      <aside className="lateral-app">
        <div className="marca">
          <IconoBolsa tamano={40} />
          <span>MiKiosco</span>
        </div>
        <nav className="navegacion" aria-label="Pantallas">
          {pantallas.map((p) => {
            const IconoP = ICONOS[p.id]
            return (
              <button
                key={p.id}
                type="button"
                className="pestana"
                aria-current={actual.id === p.id ? 'page' : undefined}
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
          <div className="quien">
            <span className="quien__nombre">{usuario.nombre}</span>
            <span className="quien__rol">{NOMBRE_DE_ROL[usuario.rol]}</span>
            <button type="button" className="quien__salir" onClick={salir}>
              <IconoSalir tamano={18} />
              Salir
            </button>
          </div>
          {cajaCerrada && actual.id !== 'caja' ? (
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
        <main className="pantalla" hidden={actual.id !== 'venta'}>
          <Venta activa={actual.id === 'venta'} />
        </main>
        <main className="pantalla" hidden={actual.id !== 'productos'}>
          <Productos activa={actual.id === 'productos'} />
        </main>
        <main className="pantalla" hidden={actual.id !== 'caja'}>
          <Caja activa={actual.id === 'caja'} />
        </main>
        <main className="pantalla" hidden={actual.id !== 'mercaderia'}>
          <Mercaderia activa={actual.id === 'mercaderia'} />
        </main>
        <main className="pantalla" hidden={actual.id !== 'clientes'}>
          <Clientes activa={actual.id === 'clientes'} />
        </main>
        {actual.id === 'usuarios' ? (
          <main className="pantalla">
            <Usuarios activa />
          </main>
        ) : null}
        {actual.id === 'precios' ? (
          <main className="pantalla">
            <Precios activa />
          </main>
        ) : null}
      </div>
    </div>
  )
}
