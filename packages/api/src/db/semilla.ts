import { hashDeToken } from '../cajas'
import { registrarUsuario } from '../usuarios'
import { abrirBase, ubicacionDesdeEntorno } from '.'
import { cajas, comercios } from './esquema'

/*
 * `npm run db:seed`: deja un comercio, una caja y dos usuarios para desarrollo. Se puede correr las veces que haga falta.
 * El token y las contraseñas son públicos a propósito (el token también está en `.env.example` como VITE_TOKEN_CAJA):
 * nunca usar en producción.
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
await registrarUsuario(base.db, {
  id: '00000000-0000-7000-8000-000000000003',
  comercioId: COMERCIO_DEV,
  nombre: 'Dueño de prueba',
  usuario: 'dueno',
  contrasena: 'dueno123',
  rol: 'dueno'
})
await registrarUsuario(base.db, {
  id: '00000000-0000-7000-8000-000000000004',
  comercioId: COMERCIO_DEV,
  nombre: 'Empleado de prueba',
  usuario: 'empleado',
  contrasena: 'empleado123',
  rol: 'empleado'
})
await base.cerrar()
console.log(`Semilla lista: comercio "Kiosco de prueba", caja con token ${TOKEN_CAJA_DEV}`)
console.log('Usuarios: dueno / dueno123 y empleado / empleado123')
