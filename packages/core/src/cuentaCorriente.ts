import { z } from 'zod'
import { formatearPesos, type Centavos } from './centavos'
import { MEDIOS_DE_ARQUEO, type MedioDeArqueo } from './turno'
import { uuidV7, type FuenteDeAzar } from './uuid'
import type { Venta } from './venta'

/*
 * La cuenta corriente (el fiado): reemplaza el cuaderno. Cada cliente tiene movimientos que solo se agregan:
 * - una venta fiada suma deuda (positivo): el movimiento sale del pago `cuenta_corriente` de la venta y lleva su id;
 * - un pago la baja (negativo), con el medio con que se pagó y el turno en el que entró la plata;
 * - anular una venta fiada la baja también, porque la anulación trae el pago en negativo.
 * El saldo es la suma. Clientes y pagos nacen en la caja con UUID v7, así se cargan sin red y suben después.
 */

export interface Cliente {
  readonly id: string
  readonly nombre: string
  readonly telefono: string | null
  readonly activo: boolean
  /** ISO 8601. Si dos cajas editan al mismo cliente, queda la edición más nueva. */
  readonly actualizadoEn: string
}

export interface MovimientoDeCuenta {
  readonly id: string
  readonly clienteId: string
  /** La venta fiada (o su anulación) que lo generó; null en un pago. */
  readonly ventaId: string | null
  /** Positivo suma deuda, negativo la baja. */
  readonly montoCentavos: Centavos
  /** Con qué se pagó; null si viene de una venta. */
  readonly medio: MedioDeArqueo | null
  /** El turno en el que entró la plata de un pago, para el arqueo; null si se cobró con la caja cerrada. */
  readonly turnoId: string | null
  readonly nota: string | null
  /** ISO 8601. */
  readonly fecha: string
}

export interface OpcionesDeCuenta {
  ahora?: number
  azar?: FuenteDeAzar
}

type Resultado<T> = ({ ok: true } & T) | { ok: false; error: string }

const LARGO_DEL_NOMBRE = 100
const LARGO_DEL_TELEFONO = 40

function limpiarDatos(datos: { nombre: string; telefono?: string | null }): Resultado<{ nombre: string; telefono: string | null }> {
  const nombre = datos.nombre.trim().replace(/\s+/g, ' ')
  if (!nombre) return { ok: false, error: 'Escribí el nombre del cliente.' }
  if (nombre.length > LARGO_DEL_NOMBRE) return { ok: false, error: `El nombre puede tener hasta ${LARGO_DEL_NOMBRE} letras.` }
  const telefono = datos.telefono?.trim() || null
  if (telefono && telefono.length > LARGO_DEL_TELEFONO) return { ok: false, error: 'El teléfono es demasiado largo.' }
  return { ok: true, nombre, telefono }
}

export function nuevoCliente(
  datos: { nombre: string; telefono?: string | null },
  { ahora = Date.now(), azar }: OpcionesDeCuenta = {}
): Resultado<{ cliente: Cliente }> {
  const limpios = limpiarDatos(datos)
  if (!limpios.ok) return limpios
  return {
    ok: true,
    cliente: Object.freeze({
      id: uuidV7(ahora, azar),
      nombre: limpios.nombre,
      telefono: limpios.telefono,
      activo: true,
      actualizadoEn: new Date(ahora).toISOString()
    })
  }
}

/** Cambia nombre, teléfono o si está activo. Devuelve un cliente nuevo; el de antes no se toca. */
export function editarCliente(
  cliente: Cliente,
  cambios: { nombre?: string; telefono?: string | null; activo?: boolean },
  { ahora = Date.now() }: Pick<OpcionesDeCuenta, 'ahora'> = {}
): Resultado<{ cliente: Cliente }> {
  const limpios = limpiarDatos({
    nombre: cambios.nombre ?? cliente.nombre,
    telefono: cambios.telefono === undefined ? cliente.telefono : cambios.telefono
  })
  if (!limpios.ok) return limpios
  return {
    ok: true,
    cliente: Object.freeze({
      ...cliente,
      nombre: limpios.nombre,
      telefono: limpios.telefono,
      activo: cambios.activo ?? cliente.activo,
      actualizadoEn: new Date(ahora).toISOString()
    })
  }
}

/**
 * Un pago a cuenta: baja la deuda en `montoCentavos`. Si se paga más que el saldo, falla: no se dejan saldos a
 * favor (se le da el vuelto). `saldoCentavos` es el que ve la caja; `turnoId`, el turno abierto si lo hay.
 */
export function nuevoPagoDeCuenta(
  cliente: Cliente,
  datos: { montoCentavos: Centavos; medio: MedioDeArqueo; saldoCentavos: Centavos; turnoId: string | null; nota?: string | null },
  { ahora = Date.now(), azar }: OpcionesDeCuenta = {}
): Resultado<{ movimiento: MovimientoDeCuenta }> {
  if (!Number.isSafeInteger(datos.montoCentavos) || datos.montoCentavos <= 0) {
    return { ok: false, error: 'El monto tiene que ser mayor que cero.' }
  }
  if (datos.saldoCentavos <= 0) return { ok: false, error: `${cliente.nombre} no debe nada.` }
  if (datos.montoCentavos > datos.saldoCentavos) {
    return { ok: false, error: `${cliente.nombre} debe ${formatearPesos(datos.saldoCentavos)}: no se puede pagar más que eso.` }
  }
  return {
    ok: true,
    movimiento: Object.freeze({
      id: uuidV7(ahora, azar),
      clienteId: cliente.id,
      ventaId: null,
      montoCentavos: -datos.montoCentavos,
      medio: datos.medio,
      turnoId: datos.turnoId,
      nota: datos.nota?.trim() || null,
      fecha: new Date(ahora).toISOString()
    })
  }
}

/**
 * Los movimientos que deja una venta en la cuenta de su cliente: uno por cada pago `cuenta_corriente`, con el id
 * del pago (así la caja y la nube lo anotan con el mismo id y nunca se cuenta dos veces). En una anulación salen
 * en negativo, como el pago.
 */
export function movimientosDeVenta(venta: Pick<Venta, 'id' | 'fecha' | 'clienteId' | 'pagos'>): MovimientoDeCuenta[] {
  if (venta.clienteId === null) return []
  const clienteId = venta.clienteId
  return venta.pagos
    .filter((p) => p.medio === 'cuenta_corriente')
    .map((p) =>
      Object.freeze({
        id: p.id,
        clienteId,
        ventaId: venta.id,
        montoCentavos: p.montoCentavos,
        medio: null,
        turnoId: null,
        nota: null,
        fecha: venta.fecha
      })
    )
}

export function saldoDeCuenta(movimientos: readonly Pick<MovimientoDeCuenta, 'montoCentavos'>[]): Centavos {
  return movimientos.reduce((saldo, m) => saldo + m.montoCentavos, 0)
}

const porFecha = <M extends Pick<MovimientoDeCuenta, 'fecha' | 'id'>>(a: M, b: M) =>
  Date.parse(a.fecha) - Date.parse(b.fecha) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** Los movimientos del más viejo al más nuevo, cada uno con el saldo que quedó después de él. */
export function historialDeCuenta<M extends MovimientoDeCuenta>(movimientos: readonly M[]): (M & { saldoCentavos: Centavos })[] {
  let saldo = 0
  return [...movimientos].sort(porFecha).map((m) => {
    saldo += m.montoCentavos
    return { ...m, saldoCentavos: saldo }
  })
}

/**
 * Desde cuándo debe: la fecha de la deuda más vieja que todavía no se cubrió. Lo que se pagó (y lo anulado)
 * tapa primero las deudas más viejas. null si no debe nada.
 */
export function deudaDesde(movimientos: readonly MovimientoDeCuenta[]): string | null {
  const ordenados = [...movimientos].sort(porFecha)
  let cubierto = ordenados.filter((m) => m.montoCentavos < 0).reduce((s, m) => s - m.montoCentavos, 0)
  for (const deuda of ordenados.filter((m) => m.montoCentavos > 0)) {
    if (cubierto >= deuda.montoCentavos) {
      cubierto -= deuda.montoCentavos
      continue
    }
    return deuda.fecha
  }
  return null
}

export interface Deudor {
  readonly cliente: Cliente
  readonly saldoCentavos: Centavos
  /** La deuda más vieja sin cubrir (ISO 8601). */
  readonly desde: string
}

export type OrdenDeDeudores = 'monto' | 'antiguedad'

/** Los clientes que deben algo, del que más debe al que menos, o del que debe hace más tiempo al más reciente. */
export function deudores(clientes: readonly Cliente[], movimientos: readonly MovimientoDeCuenta[], orden: OrdenDeDeudores): Deudor[] {
  const porCliente = new Map<string, MovimientoDeCuenta[]>()
  for (const m of movimientos) {
    const lista = porCliente.get(m.clienteId)
    if (lista) lista.push(m)
    else porCliente.set(m.clienteId, [m])
  }
  const lista: Deudor[] = []
  for (const cliente of clientes) {
    const suyos = porCliente.get(cliente.id) ?? []
    const saldoCentavos = saldoDeCuenta(suyos)
    const desde = deudaDesde(suyos)
    if (saldoCentavos > 0 && desde) lista.push({ cliente, saldoCentavos, desde })
  }
  const porNombre = (a: Deudor, b: Deudor) => a.cliente.nombre.localeCompare(b.cliente.nombre, 'es')
  return lista.sort((a, b) =>
    orden === 'monto'
      ? b.saldoCentavos - a.saldoCentavos || porNombre(a, b)
      : Date.parse(a.desde) - Date.parse(b.desde) || porNombre(a, b)
  )
}

/*
 * Cómo viajan clientes y pagos de la caja a la API (`POST /api/cuentas`). Las deudas no viajan por acá: las
 * anota la API al guardar cada venta fiada.
 */

const idDeCaja = z.uuid('El id tiene que ser un UUID')
const fechaIso = z.iso.datetime({ offset: true, error: 'La fecha tiene que ser ISO 8601' })

export const clienteSchema = z.object({
  id: idDeCaja,
  nombre: z.string().trim().min(1, 'Falta el nombre').max(LARGO_DEL_NOMBRE),
  telefono: z.string().trim().max(LARGO_DEL_TELEFONO).nullable(),
  activo: z.boolean(),
  actualizadoEn: fechaIso
})

export const pagoDeCuentaSchema = z.object({
  id: idDeCaja,
  clienteId: idDeCaja,
  ventaId: z.null(),
  montoCentavos: z.number().int('Los montos van en centavos enteros').negative('Un pago baja la deuda: va en negativo'),
  medio: z.enum(MEDIOS_DE_ARQUEO),
  turnoId: idDeCaja.nullable(),
  nota: z.string().trim().max(200).nullable(),
  fecha: fechaIso
})

export const MAXIMO_POR_LOTE_DE_CUENTAS = 100

export const loteDeCuentasSchema = z
  .object({
    clientes: z.array(clienteSchema).max(MAXIMO_POR_LOTE_DE_CUENTAS),
    pagos: z.array(pagoDeCuentaSchema).max(MAXIMO_POR_LOTE_DE_CUENTAS)
  })
  .refine((l) => l.clientes.length + l.pagos.length > 0, 'El lote está vacío')
export type LoteDeCuentas = z.infer<typeof loteDeCuentasSchema>
