import Dexie, { type EntityTable } from 'dexie'

/** Un valor suelto que la caja guarda entre sesiones (por ejemplo, la fecha de la última sincronización). */
export interface Meta {
  clave: string
  valor: unknown
}

/** La base local de la caja, en IndexedDB. La caja vende con estos datos aunque no haya red. */
export const db = new Dexie('kiosco') as Dexie & {
  meta: EntityTable<Meta, 'clave'>
}

db.version(1).stores({
  meta: '&clave'
})
