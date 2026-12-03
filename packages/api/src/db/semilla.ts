import { hashDeToken } from '../cajas'
import { abrirBase, ubicacionDesdeEntorno } from '.'
import { cajas, comercios } from './esquema'

/*
 * `npm run db:seed`: deja un comercio y una caja para desarrollo. Se puede correr las veces que haga falta.
 * El token es público a propósito (también está en `.env.example` como VITE_TOKEN_CAJA): nunca usar en producción.
 */
const TOKEN_CAJA_DEV = 'dev-caja-kiosco-de-prueba'
const COMERCIO_DEV = '00000000-0000-7000-8000-000000000001'
const CAJA_DEV = '00000000-0000-7000-8000-000000000002'

const base = await abrirBase(ubicacionDesdeEntorno())
await base.db.insert(comercios).values({ id: COMERCIO_DEV, nombre: 'Kiosco de prueba' }).onConflictDoNothing()
await base.db
  .insert(cajas)
  .values({ id: CAJA_DEV, comercioId: COMERCIO_DEV, nombre: 'Caja de desarrollo', tokenHash: await hashDeToken(TOKEN_CAJA_DEV) })
  .onConflictDoNothing()
await base.cerrar()
console.log(`Semilla lista: comercio "Kiosco de prueba", caja con token ${TOKEN_CAJA_DEV}`)
