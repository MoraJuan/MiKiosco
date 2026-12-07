import { z } from 'zod'
import type { Centavos } from './centavos'
import type { MedioDePago } from './cobro'
import type { MovimientoDeCuenta } from './cuentaCorriente'
import { uuidV7, type FuenteDeAzar } from './uuid'
import type { Venta } from './venta'

/*
 * El turno de caja: se abre con el efectivo que hay en el cajón, se registran las entradas y salidas de efectivo
 * que no son ventas (cambio, pago a un proveedor, retiro) y se cierra contando lo que hay con cada medio de pago.
 * El arqueo compara lo contado con lo esperado: el efectivo inicial, más lo cobrado con cada medio en las ventas
 * del turno, más los ingresos y menos los egresos. Las ventas del turno son las de esta caja entre la apertura y
 * el cierre. También entra lo que los clientes pagan de su cuenta corriente en el turno, con el medio que usaron.
 * Todo nace en la caja, con UUID v7, y se sube igual que las ventas.
 */

/** Los medios que se cuentan al cerrar. El fiado no: no es plata que haya en la caja. */
export const MEDIOS_DE_ARQUEO = ['efectivo', 'debito', 'credito', 'qr', 'transferencia'] as const satisfies readonly MedioDePago[]
export type MedioDeArqueo = (typeof MEDIOS_DE_ARQUEO)[number]

export interface RenglonDeArqueo {
  readonly medio: MedioDeArqueo
  readonly esperadoCentavos: Centavos
  readonly contadoCentavos: Centavos
  /** Contado menos esperado: negativo si falta plata, positivo si sobra. */
  readonly diferenciaCentavos: Centavos
}

export interface Arqueo {
  readonly renglones: readonly RenglonDeArqueo[]
  readonly diferenciaCentavos: Centavos
}

export interface Turno {
  readonly id: string
  /** ISO 8601. */
  readonly abiertoEn: string
  readonly efectivoInicialCentavos: Centavos
  /** null mientras la caja está abierta. */
  readonly cierre: { readonly cerradoEn: string; readonly arqueo: Arqueo } | null
}

export type TipoDeMovimiento = 'ingreso' | 'egreso'

/** Entrada o salida de efectivo que no es una venta. Solo se agrega, como las ventas. */
export interface MovimientoDeCaja {
  readonly id: string
  readonly turnoId: string
  readonly tipo: TipoDeMovimiento
  /** Siempre positivo: el tipo dice si entra o sale. */
  readonly montoCentavos: Centavos
  readonly motivo: string
  readonly fecha: string
}

export interface OpcionesDeTurno {
  ahora?: number
  azar?: FuenteDeAzar
}

const esCentavos = (n: number) => Number.isSafeInteger(n)

export function abrirTurno(
  efectivoInicialCentavos: Centavos,
  { ahora = Date.now(), azar }: OpcionesDeTurno = {}
): { ok: true; turno: Turno } | { ok: false; error: string } {
  if (!esCentavos(efectivoInicialCentavos) || efectivoInicialCentavos < 0) {
    return { ok: false, error: 'El efectivo inicial tiene que ser un monto de cero o más.' }
  }
  return {
    ok: true,
    turno: Object.freeze({
      id: uuidV7(ahora, azar),
      abiertoEn: new Date(ahora).toISOString(),
      efectivoInicialCentavos,
      cierre: null
    })
  }
}

export function nuevoMovimiento(
  turno: Turno,
  datos: { tipo: TipoDeMovimiento; montoCentavos: Centavos; motivo: string },
  { ahora = Date.now(), azar }: OpcionesDeTurno = {}
): { ok: true; movimiento: MovimientoDeCaja } | { ok: false; error: string } {
  if (turno.cierre) return { ok: false, error: 'La caja está cerrada: abrila para registrar movimientos.' }
  if (!esCentavos(datos.montoCentavos) || datos.montoCentavos <= 0) {
    return { ok: false, error: 'El monto tiene que ser mayor que cero.' }
  }
  const motivo = datos.motivo.trim()
  if (!motivo) return { ok: false, error: 'Escribí el motivo: se ve después en el cierre.' }
  return {
    ok: true,
    movimiento: Object.freeze({
      id: uuidV7(ahora, azar),
      turnoId: turno.id,
      tipo: datos.tipo,
      montoCentavos: datos.montoCentavos,
      motivo,
      fecha: new Date(ahora).toISOString()
    })
  }
}

/** Las ventas que caen en el turno: desde la apertura (incluida) hasta el cierre (excluido), o hasta ahora si sigue abierto. */
export function ventasDelTurno<V extends Pick<Venta, 'fecha'>>(turno: Turno, ventas: readonly V[]): V[] {
  const desde = Date.parse(turno.abiertoEn)
  const hasta = turno.cierre ? Date.parse(turno.cierre.cerradoEn) : Infinity
  return ventas.filter((v) => {
    const t = Date.parse(v.fecha)
    return t >= desde && t < hasta
  })
}

/** Lo que importa de un pago de cuenta corriente para el arqueo. */
export type PagoDeCuentaEnCaja = Pick<MovimientoDeCuenta, 'turnoId' | 'medio' | 'montoCentavos'>

/** Lo que tendría que haber con cada medio, según las ventas, los movimientos y los pagos de cuentas del turno. */
export function esperadoPorMedio(
  turno: Turno,
  ventas: readonly Pick<Venta, 'fecha' | 'pagos'>[],
  movimientos: readonly MovimientoDeCaja[],
  pagosDeCuenta: readonly PagoDeCuentaEnCaja[] = []
): Record<MedioDeArqueo, Centavos> {
  const esperado = Object.fromEntries(MEDIOS_DE_ARQUEO.map((m) => [m, 0])) as Record<MedioDeArqueo, Centavos>
  esperado.efectivo = turno.efectivoInicialCentavos
  for (const venta of ventasDelTurno(turno, ventas)) {
    for (const pago of venta.pagos) {
      // Los pagos ya vienen netos del vuelto y en negativo en una anulación.
      if (pago.medio in esperado) esperado[pago.medio as MedioDeArqueo] += pago.montoCentavos
    }
  }
  for (const m of movimientos) {
    if (m.turnoId !== turno.id) continue
    esperado.efectivo += m.tipo === 'ingreso' ? m.montoCentavos : -m.montoCentavos
  }
  for (const p of pagosDeCuenta) {
    // Un pago baja la deuda (va en negativo) y entra a la caja con su medio.
    if (p.turnoId === turno.id && p.medio !== null) esperado[p.medio] -= p.montoCentavos
  }
  return esperado
}

/** Compara lo contado con lo esperado, medio por medio. Un medio que no se contó cuenta como cero. */
export function calcularArqueo(
  turno: Turno,
  ventas: readonly Pick<Venta, 'fecha' | 'pagos'>[],
  movimientos: readonly MovimientoDeCaja[],
  contado: Partial<Record<MedioDeArqueo, Centavos>>,
  pagosDeCuenta: readonly PagoDeCuentaEnCaja[] = []
): Arqueo {
  const esperado = esperadoPorMedio(turno, ventas, movimientos, pagosDeCuenta)
  const renglones = MEDIOS_DE_ARQUEO.map((medio) => {
    const contadoCentavos = contado[medio] ?? 0
    return Object.freeze({
      medio,
      esperadoCentavos: esperado[medio],
      contadoCentavos,
      diferenciaCentavos: contadoCentavos - esperado[medio]
    })
  })
  return Object.freeze({
    renglones: Object.freeze(renglones),
    diferenciaCentavos: renglones.reduce((total, r) => total + r.diferenciaCentavos, 0)
  })
}

/** Cierra el turno con su arqueo. El turno abierto no se modifica: se devuelve uno nuevo, cerrado. */
export function cerrarTurno(
  turno: Turno,
  arqueo: Arqueo,
  { ahora = Date.now() }: Pick<OpcionesDeTurno, 'ahora'> = {}
): { ok: true; turno: Turno } | { ok: false; error: string } {
  if (turno.cierre) return { ok: false, error: 'Esta caja ya está cerrada.' }
  return { ok: true, turno: Object.freeze({ ...turno, cierre: Object.freeze({ cerradoEn: new Date(ahora).toISOString(), arqueo }) }) }
}

/*
 * Cómo viajan los turnos y los movimientos de la caja a la API (`POST /api/caja`). Un turno se sube al abrirlo
 * y otra vez al cerrarlo; la API guarda el cierre una sola vez.
 */

const centavosEnteros = z.number().int('Los montos van en centavos enteros')
const idDeCaja = z.uuid('El id tiene que ser un UUID')
const fechaIso = z.iso.datetime({ offset: true, error: 'La fecha tiene que ser ISO 8601' })

const renglonDeArqueoSchema = z
  .object({
    medio: z.enum(MEDIOS_DE_ARQUEO),
    esperadoCentavos: centavosEnteros,
    contadoCentavos: centavosEnteros.min(0, 'Lo contado no puede ser negativo'),
    diferenciaCentavos: centavosEnteros
  })
  .refine((r) => r.contadoCentavos - r.esperadoCentavos === r.diferenciaCentavos, 'La diferencia no cierra')

export const turnoSchema = z.object({
  id: idDeCaja,
  abiertoEn: fechaIso,
  efectivoInicialCentavos: centavosEnteros.min(0, 'El efectivo inicial no puede ser negativo'),
  cierre: z
    .object({
      cerradoEn: fechaIso,
      arqueo: z.object({
        renglones: z
          .array(renglonDeArqueoSchema)
          .refine((r) => new Set(r.map((x) => x.medio)).size === r.length, 'Un medio repetido en el arqueo'),
        diferenciaCentavos: centavosEnteros
      })
    })
    .nullable()
})

export const movimientoDeCajaSchema = z.object({
  id: idDeCaja,
  turnoId: idDeCaja,
  tipo: z.enum(['ingreso', 'egreso']),
  montoCentavos: centavosEnteros.positive('El monto tiene que ser mayor que cero'),
  motivo: z.string().trim().min(1, 'Falta el motivo').max(200),
  fecha: fechaIso
})

export const MAXIMO_POR_LOTE_DE_CAJA = 100

export const loteDeCajaSchema = z
  .object({
    turnos: z.array(turnoSchema).max(MAXIMO_POR_LOTE_DE_CAJA),
    movimientos: z.array(movimientoDeCajaSchema).max(MAXIMO_POR_LOTE_DE_CAJA)
  })
  .refine((l) => l.turnos.length + l.movimientos.length > 0, 'El lote está vacío')
export type LoteDeCaja = z.infer<typeof loteDeCajaSchema>
