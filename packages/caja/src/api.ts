import type { AppType } from '@kiosco/api/app'
import { hc } from 'hono/client'
import type { Catalogo } from './datos/catalogo'
import type { RespuestaDeSubida, SubirVentas } from './datos/sincronizacion'

/** El token con el que esta caja se identifica ante la API (`VITE_TOKEN_CAJA` en el `.env`). */
export const tokenDeCaja: string | undefined = import.meta.env.VITE_TOKEN_CAJA || undefined

/**
 * Cliente tipado de la API, con el token de la caja en cada pedido.
 * En desarrollo Vite pasa /api a la API; en producción se usa VITE_API_URL.
 */
export const api = hc<AppType>(import.meta.env.VITE_API_URL ?? '/', {
  headers: (): Record<string, string> => (tokenDeCaja ? { Authorization: `Bearer ${tokenDeCaja}` } : {})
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
  const cuerpo = (await res.json().catch(() => null)) as { error?: unknown } | null
  if (res.ok) return cuerpo as T
  // Sin cuerpo de la API y con un 5xx, respondió otro (el proxy de Vite, un balanceador): la API no está.
  if (res.status >= 500 && typeof cuerpo?.error !== 'string') throw new ErrorDeApi('No hay conexión con el servidor.', null)
  if (res.status === 401) throw new ErrorDeApi('Esta caja no está autorizada: revisá VITE_TOKEN_CAJA.', 401)
  const mensaje = typeof cuerpo?.error === 'string' ? cuerpo.error : `El servidor respondió con un error (${res.status}).`
  throw new ErrorDeApi(mensaje, res.status)
}

/** `POST /api/ventas`, para `subirPendientes`. */
export const subirVentas: SubirVentas = (ventas) =>
  pedir<RespuestaDeSubida>(() =>
    // La venta de `core` es de solo lectura; el cliente tipado pide arrays comunes.
    api.api.ventas.$post({ json: { ventas: ventas.map((v) => ({ ...v, items: [...v.items], pagos: [...v.pagos] })) } })
  )

/** `GET /api/catalogo`, para `sincronizarCatalogo`. */
export const pedirCatalogo = (desde: string | undefined) =>
  pedir<Catalogo>(() => api.api.catalogo.$get({ query: desde ? { desde } : {} }))
