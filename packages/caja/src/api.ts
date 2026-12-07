import type { AppType } from '@kiosco/api/app'
import { hc } from 'hono/client'
import type { Catalogo } from './datos/catalogo'
import type { CambiosDeCuentas, RespuestaDeSubidaDeCuentas, SubirCuentas } from './datos/cuentas'
import type { RespuestaDeSubida, SubirVentas } from './datos/sincronizacion'
import type { RespuestaDeSubidaDeCaja, SubirCaja } from './datos/turno'

/** El token con el que esta caja se identifica ante la API (`VITE_TOKEN_CAJA` en el `.env`). */
export const tokenDeCaja: string | undefined = import.meta.env.VITE_TOKEN_CAJA || undefined

/** El token de la sesión de quien atiende, si alguien entró. Lo maneja `estado/sesion.ts`. */
let tokenDeSesion: string | null = null
let alCerrarseLaSesion: () => void = () => {}

/** Desde ahora cada pedido lleva este token de sesión en `X-Sesion` (null: ninguno). */
export function usarTokenDeSesion(token: string | null) {
  tokenDeSesion = token
}

/** Qué hacer cuando la API avisa que la sesión se cerró (salió en otra parte, lo dieron de baja). */
export function cuandoSeCierreLaSesion(hacer: () => void) {
  alCerrarseLaSesion = hacer
}

/**
 * Cliente tipado de la API, con el token de la caja en cada pedido y el de la sesión si alguien entró.
 * En desarrollo Vite pasa /api a la API; en producción se usa VITE_API_URL.
 */
export const api = hc<AppType>(import.meta.env.VITE_API_URL ?? '/', {
  headers: (): Record<string, string> => ({
    ...(tokenDeCaja ? { Authorization: `Bearer ${tokenDeCaja}` } : {}),
    ...(tokenDeSesion ? { 'X-Sesion': tokenDeSesion } : {})
  })
})

/** Un pedido que no llegó a la API (sin red, servidor caído) o que la API rechazó, con un mensaje para mostrar. */
export class ErrorDeApi extends Error {
  constructor(
    mensaje: string,
    /** null si no hubo respuesta: no hay conexión con el servidor. */
    readonly status: number | null
  ) {
    super(mensaje)
  }

  get sinConexion() {
    return this.status === null
  }

  /** La API avisó que la sesión de quien atendía se cerró: la caja ya volvió a pedir que entre alguien. */
  sesionCerrada = false
}

/**
 * Hace un pedido con el cliente tipado y devuelve el cuerpo si salió bien. Si no, lanza `ErrorDeApi`
 * con el mensaje de la API (`{ error }`) o uno que explica que no hay conexión.
 */
export async function pedir<T>(hacer: () => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>): Promise<T> {
  let res: Awaited<ReturnType<typeof hacer>>
  try {
    res = await hacer()
  } catch {
    throw new ErrorDeApi('No hay conexión con el servidor.', null)
  }
  const cuerpo = (await res.json().catch(() => null)) as { error?: unknown; codigo?: unknown } | null
  if (res.ok) return cuerpo as T
  // Sin cuerpo de la API y con un 5xx, respondió otro (el proxy de Vite, un balanceador): la API no está.
  if (res.status >= 500 && typeof cuerpo?.error !== 'string') throw new ErrorDeApi('No hay conexión con el servidor.', null)
  if (res.status === 401 && cuerpo?.codigo === 'caja') {
    throw new ErrorDeApi('Esta caja no está autorizada: revisá VITE_TOKEN_CAJA.', 401)
  }
  const mensaje = typeof cuerpo?.error === 'string' ? cuerpo.error : `El servidor respondió con un error (${res.status}).`
  const error = new ErrorDeApi(mensaje, res.status)
  if (res.status === 401 && cuerpo?.codigo === 'sesion') {
    error.sesionCerrada = true
    alCerrarseLaSesion()
  }
  throw error
}

/** `POST /api/ventas`, para `subirPendientes`. */
export const subirVentas: SubirVentas = (ventas) =>
  pedir<RespuestaDeSubida>(() =>
    // La venta de `core` es de solo lectura; el cliente tipado pide arrays comunes.
    api.api.ventas.$post({ json: { ventas: ventas.map((v) => ({ ...v, items: [...v.items], pagos: [...v.pagos] })) } })
  )

/** `POST /api/caja`, para `subirCajaPendiente`. */
export const subirCaja: SubirCaja = ({ turnos, movimientos }) =>
  pedir<RespuestaDeSubidaDeCaja>(() =>
    // Los turnos de `core` son de solo lectura; el cliente tipado pide arrays comunes.
    api.api.caja.$post({
      json: {
        turnos: turnos.map((t) => ({
          ...t,
          cierre: t.cierre && { ...t.cierre, arqueo: { ...t.cierre.arqueo, renglones: [...t.cierre.arqueo.renglones] } }
        })),
        movimientos
      }
    })
  )

/** `GET /api/catalogo`, para `sincronizarCatalogo`. */
export const pedirCatalogo = (desde: string | undefined) =>
  pedir<Catalogo>(() => api.api.catalogo.$get({ query: desde ? { desde } : {} }))

/** `POST /api/cuentas`, para `subirCuentasPendientes`. */
export const subirCuentas: SubirCuentas = ({ clientes, pagos }) =>
  pedir<RespuestaDeSubidaDeCuentas>(() =>
    api.api.cuentas.$post({
      // Los pagos de `core` dicen `medio` como medio de arqueo o null; los que suben son siempre pagos, con medio.
      json: { clientes, pagos: pagos.map((p) => ({ ...p, ventaId: null, medio: p.medio ?? 'efectivo' })) }
    })
  )

/** `GET /api/cuentas`, para `sincronizarCuentas`. */
export const pedirCuentas = (desde: string | undefined) =>
  pedir<CambiosDeCuentas>(() => api.api.cuentas.$get({ query: desde ? { desde } : {} }))
