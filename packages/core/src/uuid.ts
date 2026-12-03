/** Llena el arreglo con bytes al azar. En la caja y en la API es `crypto.getRandomValues`. */
export type FuenteDeAzar = (bytes: Uint8Array) => Uint8Array

// `core` no carga los tipos del DOM ni de Node: se describe solo lo que se usa de la Web Crypto global.
const cryptoGlobal = (globalThis as unknown as { crypto: { getRandomValues: FuenteDeAzar } }).crypto

/**
 * Un UUID versión 7 (RFC 9562): los primeros 48 bits son el milisegundo y el resto es azar, así los IDs
 * que genera la caja (ventas, turnos, movimientos) ordenan por fecha y no chocan entre cajas.
 */
export function uuidV7(ahora: number = Date.now(), azar: FuenteDeAzar = (b) => cryptoGlobal.getRandomValues(b)): string {
  const bytes = azar(new Uint8Array(16))
  let ms = ahora
  for (let i = 5; i >= 0; i--) {
    bytes[i] = ms % 256
    ms = Math.floor(ms / 256)
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x70 // versión 7
  bytes[8] = (bytes[8]! & 0x3f) | 0x80 // variante RFC
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
