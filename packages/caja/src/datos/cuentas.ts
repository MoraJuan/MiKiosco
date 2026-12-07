import {
  deudores,
  editarCliente,
  historialDeCuenta,
  MAXIMO_POR_LOTE_DE_CUENTAS,
  movimientosDeVenta,
  normalizarTexto,
  nuevoCliente,
  nuevoPagoDeCuenta,
  saldoDeCuenta,
  type Centavos,
  type Cliente,
  type Deudor,
  type MedioDeArqueo,
  type MovimientoDeCuenta,
  type OpcionesDeCuenta,
  type OrdenDeDeudores,
  type Venta
} from '@kiosco/core'
import type { BaseLocal } from './db'
import { turnoAbierto } from './turno'
import type { EstadoDeSubida } from './ventas'

/*
 * La cuenta corriente en la base local. Como las ventas, todo pasa acá sin red: dar de alta un cliente, fiarle y
 * cobrarle. Clientes y pagos quedan `pendiente` hasta que la nube los confirma. Las deudas de las ventas fiadas
 * se anotan al guardar la venta, con el id del pago, y suben con la venta (en esta tabla quedan como `subida`).
 * Cada pasada de sincronización baja además lo que cargaron las otras cajas del comercio.
 */

export type ClienteGuardado = Cliente & { subida: EstadoDeSubida }
export type MovimientoDeCuentaGuardado = MovimientoDeCuenta & { subida: EstadoDeSubida }

type Resultado<T> = ({ ok: true } & T) | { ok: false; error: string }

export async function crearCliente(
  db: BaseLocal,
  datos: { nombre: string; telefono?: string | null },
  opciones: OpcionesDeCuenta = {}
): Promise<Resultado<{ cliente: Cliente }>> {
  const r = nuevoCliente(datos, opciones)
  if (!r.ok) return r
  return db.transaction('rw', db.clientes, async () => {
    const repetido = await clientePorNombre(db, r.cliente.nombre)
    if (repetido) return { ok: false as const, error: `Ya hay un cliente que se llama ${repetido.nombre}.` }
    await db.clientes.add({ ...r.cliente, subida: 'pendiente' })
    return r
  })
}

async function clientePorNombre(db: BaseLocal, nombre: string, salvo?: string) {
  const buscado = normalizarTexto(nombre)
  return db.clientes.filter((c) => c.activo && c.id !== salvo && normalizarTexto(c.nombre) === buscado).first()
}

export async function editarClienteGuardado(
  db: BaseLocal,
  id: string,
  cambios: { nombre?: string; telefono?: string | null; activo?: boolean },
  opciones: Pick<OpcionesDeCuenta, 'ahora'> = {}
): Promise<Resultado<{ cliente: Cliente }>> {
  return db.transaction('rw', [db.clientes, db.cuentas], async () => {
    const guardado = await db.clientes.get(id)
    if (!guardado) return { ok: false as const, error: 'No se encontró el cliente.' }
    const { subida: _, ...cliente } = guardado
    const r = editarCliente(cliente, cambios, opciones)
    if (!r.ok) return r
    if (cambios.nombre !== undefined && (await clientePorNombre(db, r.cliente.nombre, id))) {
      return { ok: false as const, error: `Ya hay un cliente que se llama ${r.cliente.nombre}.` }
    }
    if (cambios.activo === false && saldoDeCuenta(await db.cuentas.where('clienteId').equals(id).toArray()) !== 0) {
      return { ok: false as const, error: `${cliente.nombre} tiene saldo: cobrale antes de darlo de baja.` }
    }
    await db.clientes.put({ ...r.cliente, subida: 'pendiente' })
    return r
  })
}

/** Clientes activos cuyo nombre tiene todas las palabras tipeadas, los que empiezan con el texto primero. */
export async function buscarClientes(db: BaseLocal, consulta: string, limite: number): Promise<ClienteGuardado[]> {
  const palabras = normalizarTexto(consulta).split(/\s+/).filter(Boolean)
  const activos = await db.clientes.filter((c) => c.activo).toArray()
  const coinciden = activos.filter((c) => {
    const nombre = normalizarTexto(c.nombre)
    return palabras.every((p) => nombre.includes(p))
  })
  const inicio = palabras.join(' ')
  return coinciden
    .sort((a, b) => {
      const empiezaA = normalizarTexto(a.nombre).startsWith(inicio) ? 0 : 1
      const empiezaB = normalizarTexto(b.nombre).startsWith(inicio) ? 0 : 1
      return empiezaA - empiezaB || a.nombre.localeCompare(b.nombre, 'es')
    })
    .slice(0, limite)
}

export async function saldoDe(db: BaseLocal, clienteId: string): Promise<Centavos> {
  return saldoDeCuenta(await db.cuentas.where('clienteId').equals(clienteId).toArray())
}

/** Los movimientos de un cliente del más viejo al más nuevo, con el saldo después de cada uno. */
export async function historialDe(db: BaseLocal, clienteId: string) {
  return historialDeCuenta(await db.cuentas.where('clienteId').equals(clienteId).toArray())
}

export async function listarDeudores(db: BaseLocal, orden: OrdenDeDeudores): Promise<Deudor[]> {
  const [clientes, movimientos] = await Promise.all([db.clientes.toArray(), db.cuentas.toArray()])
  return deudores(clientes, movimientos, orden)
}

/**
 * Un pago a cuenta. Si la caja está abierta, el pago queda en ese turno y suma al arqueo con su medio. No se
 * paga más de lo que debe según esta caja.
 */
export async function registrarPagoDeCuenta(
  db: BaseLocal,
  clienteId: string,
  datos: { montoCentavos: Centavos; medio: MedioDeArqueo; nota?: string | null },
  opciones: OpcionesDeCuenta = {}
): Promise<Resultado<{ movimiento: MovimientoDeCuenta }>> {
  return db.transaction('rw', [db.clientes, db.cuentas, db.turnos], async () => {
    const guardado = await db.clientes.get(clienteId)
    if (!guardado) return { ok: false as const, error: 'No se encontró el cliente.' }
    const { subida: _, ...cliente } = guardado
    const turno = await turnoAbierto(db)
    const r = nuevoPagoDeCuenta(cliente, { ...datos, saldoCentavos: await saldoDe(db, clienteId), turnoId: turno?.id ?? null }, opciones)
    if (r.ok) await db.cuentas.add({ ...r.movimiento, subida: 'pendiente' })
    return r
  })
}

/** Anota en la cuenta del cliente lo fiado en una venta (o lo que devuelve su anulación). Se llama dentro de la transacción que guarda la venta. */
export async function anotarVentaEnCuenta(db: BaseLocal, venta: Venta): Promise<void> {
  const movimientos = movimientosDeVenta(venta)
  if (movimientos.length > 0) await db.cuentas.bulkPut(movimientos.map((m) => ({ ...m, subida: 'subida' as const })))
}

/** Los pagos de cuenta cobrados en un turno, para el arqueo. */
export function pagosDeCuentaDelTurno(db: BaseLocal, turnoId: string): Promise<MovimientoDeCuentaGuardado[]> {
  return db.cuentas.where('turnoId').equals(turnoId).toArray()
}

/* Subir y bajar. */

/** Lo que responde `POST /api/cuentas`. */
export interface RespuestaDeSubidaDeCuentas {
  guardados: string[]
  rechazados: { id: string; motivo: string }[]
}

export type SubirCuentas = (lote: { clientes: Cliente[]; pagos: MovimientoDeCuenta[] }) => Promise<RespuestaDeSubidaDeCuentas>

export async function contarCuentasPendientes(db: BaseLocal): Promise<number> {
  const [clientes, pagos] = await Promise.all([
    db.clientes.where('subida').equals('pendiente').count(),
    db.cuentas.where('subida').equals('pendiente').count()
  ])
  return clientes + pagos
}

/**
 * Sube clientes y pagos pendientes, por lotes: primero todos los clientes, después los pagos, así un pago nunca
 * llega antes que su cliente. Va antes que las ventas, que también necesitan a su cliente en la nube.
 * Lanza si un pedido no tuvo respuesta.
 */
export async function subirCuentasPendientes(db: BaseLocal, subir: SubirCuentas): Promise<RespuestaDeSubidaDeCuentas['rechazados']> {
  const clientes = (await db.clientes.where('subida').equals('pendiente').sortBy('actualizadoEn')).map(({ subida: _, ...c }) => c)
  const pagos = (await db.cuentas.where('subida').equals('pendiente').sortBy('fecha')).map(({ subida: _, ...m }) => m)
  const rechazados: RespuestaDeSubidaDeCuentas['rechazados'] = []
  const todo = [...clientes, ...pagos]
  for (let i = 0; i < todo.length; i += MAXIMO_POR_LOTE_DE_CUENTAS) {
    const lote = todo.slice(i, i + MAXIMO_POR_LOTE_DE_CUENTAS)
    const deClientes = lote.filter((x): x is Cliente => 'nombre' in x)
    const dePagos = lote.filter((x): x is MovimientoDeCuenta => 'clienteId' in x)
    const respuesta = await subir({ clientes: deClientes, pagos: dePagos })
    const confirmados = new Set(respuesta.guardados)
    await db.transaction('rw', [db.clientes, db.cuentas], async () => {
      for (const c of deClientes) {
        // Si se volvió a editar mientras subía, sigue pendiente: falta subir la edición nueva.
        if (confirmados.has(c.id)) await db.clientes.where('id').equals(c.id).and((x) => x.actualizadoEn === c.actualizadoEn).modify({ subida: 'subida' })
      }
      const marcar = dePagos.filter((p) => confirmados.has(p.id)).map((p) => ({ key: p.id, changes: { subida: 'subida' as const } }))
      if (marcar.length > 0) await db.cuentas.bulkUpdate(marcar)
    })
    rechazados.push(...respuesta.rechazados)
  }
  return rechazados
}

/** Lo que devuelve `GET /api/cuentas`. */
export interface CambiosDeCuentas {
  clientes: Cliente[]
  movimientos: MovimientoDeCuenta[]
  hasta: string
}

export type PedirCuentas = (desde: string | undefined) => Promise<CambiosDeCuentas>

const CLAVE_HASTA = 'cuentas.hasta'

/**
 * Baja lo que cambió en las cuentas del comercio (lo de las otras cajas también) y lo guarda. Un cliente con una
 * edición local más nueva, todavía sin subir, no se pisa. Todo o nada, como el catálogo.
 */
export async function sincronizarCuentas(db: BaseLocal, pedir: PedirCuentas): Promise<void> {
  const anterior = await db.meta.get(CLAVE_HASTA)
  const cambios = await pedir(typeof anterior?.valor === 'string' ? anterior.valor : undefined)
  await db.transaction('rw', [db.clientes, db.cuentas, db.meta], async () => {
    const locales = new Map((await db.clientes.bulkGet(cambios.clientes.map((c) => c.id))).flatMap((c) => (c ? [[c.id, c]] : [])))
    const clientes = cambios.clientes.filter((c) => {
      const local = locales.get(c.id)
      return !local || local.subida === 'subida' || Date.parse(local.actualizadoEn) <= Date.parse(c.actualizadoEn)
    })
    if (clientes.length > 0) await db.clientes.bulkPut(clientes.map((c) => ({ ...c, subida: 'subida' as const })))
    if (cambios.movimientos.length > 0) await db.cuentas.bulkPut(cambios.movimientos.map((m) => ({ ...m, subida: 'subida' as const })))
    await db.meta.put({ clave: CLAVE_HASTA, valor: cambios.hasta })
  })
}
