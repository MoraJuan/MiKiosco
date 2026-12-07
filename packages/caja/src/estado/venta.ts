import {
  agregarAlCarrito,
  cambiarCantidad,
  carritoVacio,
  cerrarVenta,
  estadoDelCobro,
  iniciarCobro,
  quitarDelCarrito,
  quitarUltimoPago,
  registrarPago,
  totalDelCarrito,
  type Carrito,
  type Centavos,
  type Cobro,
  type MedioDePago,
  type ProductoVendible
} from '@kiosco/core'
import { create } from 'zustand'
import { db } from '../datos/db'
import { buscarPorCodigo, buscarPorNombre, guardarVenta } from '../datos/ventas'
import { sincronizarYa } from './sincronizacion'
import { leerEntrada } from '../pantallas/venta/entrada'

/*
 * La venta en curso. Todo pasa en la caja: el carrito y el cobro son de `core`, y la venta cerrada se guarda
 * en la base local. Nada de esto espera a la red. Vive en un store para que cambiar de pantalla con F1/F2
 * no pierda la venta.
 */

export type Aviso = { tipo: 'error' | 'info'; texto: string }

interface EstadoDeLaVenta {
  carrito: Carrito
  /** El renglón sobre el que actúan cantidad (`4*`), +, − y Supr. */
  elegido: number
  /** El cobro en curso, o null mientras se cargan productos. */
  cobro: Cobro | null
  /** El medio con el que se va a registrar el próximo pago. */
  medio: MedioDePago
  /** Un aviso que no frena: código no encontrado, cantidad inválida, error del cobro. */
  aviso: Aviso | null
  /** La última venta guardada, para mostrar el vuelto hasta que empieza la siguiente. */
  ultima: { totalCentavos: Centavos; vueltoCentavos: Centavos } | null
  /** Mientras se guarda la venta no se aceptan más pagos. */
  guardando: boolean
  /** A quién se le fía, si se eligió fiado en el cobro. */
  cliente: { id: string; nombre: string } | null
  /** Se está eligiendo el cliente para fiar: el cobro muestra el buscador de clientes. */
  eligiendoCliente: boolean
}

export const useVenta = create<EstadoDeLaVenta>(() => ({
  carrito: carritoVacio,
  elegido: 0,
  cobro: null,
  medio: 'efectivo',
  aviso: null,
  ultima: null,
  guardando: false,
  cliente: null,
  eligiendoCliente: false
}))

const set = useVenta.setState
const get = useVenta.getState

/*
 * Todo lo que cambia la venta pasa por esta cola, en el orden en que se apretaron las teclas: buscar un código
 * en la base local es asíncrono, y si el lector manda el código y enseguida se aprieta Supr o F12, Supr tiene
 * que actuar sobre el producto recién escaneado, no sobre el anterior.
 */
let cola: Promise<void> = Promise.resolve()

function enOrden(accion: () => void | Promise<void>): Promise<void> {
  // Si una acción falla, la cola sigue: la próxima tecla tiene que funcionar igual.
  cola = cola.then(accion).catch((error: unknown) => console.error(error))
  return cola
}

/** Agrega un producto y lo deja elegido. Si hay un cobro empezado, se cancela: el total cambió. */
export function agregarProducto(producto: ProductoVendible, cantidad = 1): Promise<void> {
  return enOrden(() => agregar(producto, cantidad))
}

function agregar(producto: ProductoVendible, cantidad: number) {
  const carrito = agregarAlCarrito(get().carrito, producto, cantidad)
  set({
    carrito,
    elegido: carrito.items.findIndex((i) => i.productoId === producto.id),
    cobro: null,
    cliente: null,
    eligiendoCliente: false,
    aviso: null,
    ultima: null
  })
}

const TIENE_LETRA = /\p{L}/u

function noEncontrado(texto: string): string {
  return TIENE_LETRA.test(texto)
    ? `Ningún producto coincide con «${texto}».`
    : `No hay ningún producto con el código ${texto}. Se carga en Productos (F2).`
}

/**
 * Procesa una línea del campo de la venta (lo que se escaneó o tipeó antes del Enter). Un código se busca en
 * el índice de códigos; si no es un código y hay un resultado de búsqueda por nombre elegido, se agrega ese.
 */
export function procesarLinea(linea: string, resultadoElegido: ProductoVendible | undefined): Promise<void> {
  return enOrden(async () => {
    const entrada = leerEntrada(linea)
    switch (entrada.tipo) {
      case 'cobrar':
        // Con el cobro ya abierto, este Enter llegó al campo antes de que el cobro tomara el foco (se apretó
        // Enter seguido): hace lo mismo que en el cobro, pagar justo lo que falta con el medio elegido.
        if (get().cobro) await pagar()
        else cobrar()
        return
      case 'invalida':
        set({ aviso: { tipo: 'error', texto: entrada.error } })
        return
      case 'cantidad':
        cambiarCantidadElegida(entrada.cantidad)
        return
      case 'producto': {
        // Si se apretó Enter antes de que llegaran los resultados de la búsqueda, se toma el primero.
        const producto =
          (await buscarPorCodigo(db, entrada.texto)) ??
          resultadoElegido ??
          (TIENE_LETRA.test(entrada.texto) ? (await buscarPorNombre(db, entrada.texto, 1))[0] : undefined)
        if (producto) agregar(producto, entrada.cantidad)
        else set({ aviso: { tipo: 'error', texto: noEncontrado(entrada.texto) } })
      }
    }
  })
}

export function elegirRenglon(paso: number): Promise<void> {
  return enOrden(() => {
    const { carrito, elegido } = get()
    if (carrito.items.length === 0) return
    set({ elegido: Math.max(0, Math.min(carrito.items.length - 1, elegido + paso)) })
  })
}

function cambiarCantidadElegida(cantidad: number) {
  const { carrito, elegido } = get()
  if (!carrito.items[elegido]) {
    set({ aviso: { tipo: 'error', texto: 'Primero escaneá un producto; la cantidad cambia el renglón elegido.' } })
    return
  }
  actualizarCarrito(cambiarCantidad(carrito, elegido, cantidad))
}

export function sumarAlElegido(paso: 1 | -1): Promise<void> {
  return enOrden(() => {
    const item = get().carrito.items[get().elegido]
    if (item) cambiarCantidadElegida(item.cantidad + paso)
  })
}

export function quitarElegido(): Promise<void> {
  return enOrden(() => {
    const { carrito, elegido } = get()
    actualizarCarrito(quitarDelCarrito(carrito, elegido))
  })
}

function actualizarCarrito(carrito: Carrito) {
  set((s) => ({
    carrito,
    elegido: Math.max(0, Math.min(s.elegido, carrito.items.length - 1)),
    cobro: null,
    cliente: null,
    eligiendoCliente: false,
    aviso: null
  }))
}

export function empezarCobro(): Promise<void> {
  return enOrden(cobrar)
}

function cobrar() {
  const { carrito, cobro } = get()
  if (cobro) return
  if (carrito.items.length === 0) {
    set({ aviso: { tipo: 'info', texto: 'No hay productos para cobrar. Escaneá el primero.' } })
    return
  }
  set({ cobro: iniciarCobro(totalDelCarrito(carrito)), medio: 'efectivo', aviso: null, ultima: null, cliente: null, eligiendoCliente: false })
}

export function cancelarCobro() {
  set({ cobro: null, aviso: null, cliente: null, eligiendoCliente: false })
}

/** Elige el medio del próximo pago. Fiado pide el cliente la primera vez; si ya se eligió, sigue con ese. */
export function elegirMedio(medio: MedioDePago) {
  set((s) => ({ medio, aviso: null, eligiendoCliente: medio === 'cuenta_corriente' && s.cliente === null }))
}

/** Fija a quién se le fía y vuelve al monto, con fiado como medio. */
export function elegirCliente(cliente: { id: string; nombre: string }) {
  set({ cliente, medio: 'cuenta_corriente', eligiendoCliente: false, aviso: null })
}

/** Deja de elegir cliente sin elegir ninguno: vuelve al efectivo (si ya había uno, sigue fiado a ese). */
export function dejarDeElegirCliente() {
  set((s) => (s.cliente ? { eligiendoCliente: false, aviso: null } : { eligiendoCliente: false, medio: 'efectivo', aviso: null }))
}

/** Para cambiar el cliente al que se fía. */
export function cambiarCliente() {
  set({ medio: 'cuenta_corriente', eligiendoCliente: true, aviso: null })
}

export function sacarUltimoPago() {
  const { cobro } = get()
  if (cobro) set({ cobro: quitarUltimoPago(cobro), aviso: null })
}

/**
 * Registra un pago con el medio elegido (sin monto, lo que falta). Si con eso se cubre el total, cierra la
 * venta, la guarda en la base local y deja la caja lista para la siguiente, con el vuelto a la vista.
 */
export async function pagar(montoCentavos?: Centavos): Promise<void> {
  const { cobro, medio, carrito, guardando, cliente } = get()
  if (!cobro || guardando) return
  if (medio === 'cuenta_corriente' && !cliente) {
    set({ eligiendoCliente: true, aviso: { tipo: 'error', texto: 'Para fiar, elegí a qué cliente.' } })
    return
  }
  const pago = registrarPago(cobro, medio, montoCentavos)
  if (!pago.ok) {
    set({ aviso: { tipo: 'error', texto: pago.error } })
    return
  }
  if (!estadoDelCobro(pago.cobro).completo) {
    // Falta: el resto suele ir en efectivo.
    set({ cobro: pago.cobro, medio: 'efectivo', aviso: null })
    return
  }
  const cierre = cerrarVenta(carrito, pago.cobro, { clienteId: cliente?.id ?? null })
  if (!cierre.ok) {
    set({ aviso: { tipo: 'error', texto: cierre.error } })
    return
  }
  set({ cobro: pago.cobro, guardando: true })
  try {
    await guardarVenta(db, cierre.venta)
    sincronizarYa()
    set({
      carrito: carritoVacio,
      elegido: 0,
      cobro: null,
      medio: 'efectivo',
      aviso: null,
      guardando: false,
      cliente: null,
      eligiendoCliente: false,
      ultima: { totalCentavos: cierre.venta.totalCentavos, vueltoCentavos: cierre.venta.vueltoCentavos }
    })
  } catch {
    set({
      guardando: false,
      cobro,
      aviso: { tipo: 'error', texto: 'No se pudo guardar la venta en esta caja. Probá de nuevo con Enter.' }
    })
  }
}

export function avisar(aviso: Aviso | null) {
  set({ aviso })
}
