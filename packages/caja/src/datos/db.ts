import Dexie, { type EntityTable } from 'dexie'
import type { Producto, Proveedor, Rubro } from './catalogo'
import type { ClienteGuardado, MovimientoDeCuentaGuardado } from './cuentas'
import type { MovimientoGuardado, TurnoGuardado } from './turno'
import type { VentaGuardada } from './ventas'

/** Un valor suelto que la caja guarda entre sesiones (por ejemplo, la fecha de la última sincronización). */
export interface Meta {
  clave: string
  valor: unknown
}

export type BaseLocal = Dexie & {
  meta: EntityTable<Meta, 'clave'>
  /** El catálogo como lo bajó de la API. La venta lee solo de acá: no espera a la red. */
  productos: EntityTable<Producto, 'id'>
  rubros: EntityTable<Rubro, 'id'>
  proveedores: EntityTable<Proveedor, 'id'>
  /** Las ventas de esta caja. Solo se agregan; `subida` dice si ya llegaron a la nube. */
  ventas: EntityTable<VentaGuardada, 'id'>
  /** Los turnos de caja (apertura y cierre con arqueo) y los movimientos de efectivo. Solo se agregan, salvo el cierre. */
  turnos: EntityTable<TurnoGuardado, 'id'>
  movimientos: EntityTable<MovimientoGuardado, 'id'>
  /** La cuenta corriente: los clientes y sus movimientos (deudas de ventas fiadas y pagos), de todas las cajas. */
  clientes: EntityTable<ClienteGuardado, 'id'>
  cuentas: EntityTable<MovimientoDeCuentaGuardado, 'id'>
}

/** Abre la base local de la caja, en IndexedDB. Los tests le pasan otro nombre para empezar de cero. */
export function crearBaseLocal(nombre = 'kiosco'): BaseLocal {
  const db = new Dexie(nombre) as BaseLocal
  db.version(1).stores({
    meta: '&clave'
  })
  // `*codigos` indexa cada código de barras del producto: el lector encuentra el producto con un `where`.
  db.version(2).stores({
    productos: '&id, *codigos, nombre',
    rubros: '&id, nombre',
    proveedores: '&id, nombre'
  })
  // Las ventas, por fecha para listar las últimas, por la que anulan y por si falta subirlas.
  db.version(3).stores({
    ventas: '&id, fecha, anulaVentaId, subida'
  })
  // La caja: turnos por apertura (el último es el abierto, si no tiene cierre) y movimientos por turno.
  db.version(4).stores({
    turnos: '&id, abiertoEn, subida',
    movimientos: '&id, turnoId, fecha, subida'
  })
  // Los productos ahora traen el stock: se olvida la última sincronización para bajar el catálogo entero.
  db.version(5)
    .stores({})
    .upgrade((tx) => tx.table('meta').delete('catalogo.hasta'))
  // La cuenta corriente: clientes por nombre y movimientos por cliente, por turno (pagos que entran al arqueo) y por si falta subirlos.
  db.version(6).stores({
    clientes: '&id, nombre, subida',
    cuentas: '&id, clienteId, fecha, turnoId, subida'
  })
  return db
}

/** La base local de la caja. La caja vende con estos datos aunque no haya red. */
export const db = crearBaseLocal()
