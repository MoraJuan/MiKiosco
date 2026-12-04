import { crearApp } from '../src/app'
import { registrarCaja } from '../src/cajas'
import { abrirBase, type Base } from '../src/db'
import { comercios } from '../src/db/esquema'
import { registrarUsuario } from '../src/usuarios'

/** Las contraseñas de los usuarios de prueba. */
export const CONTRASENA_DUENO = 'clave-del-dueno'
export const CONTRASENA_EMPLEADO = 'clave-del-empleado'
/** Un hash rápido para los usuarios de los tests (el de verdad tarda a propósito). */
const ITERACIONES_DE_PRUEBA = 1_000

/**
 * Una API sobre PGlite en memoria con dos comercios, cada uno con su caja y su dueño. El almacén tiene además un
 * empleado. `pedir` va como la caja del almacén con el dueño adentro, que puede todo.
 */
export async function prepararApi() {
  const base: Base = await abrirBase({ enMemoria: true })
  const app = crearApp({ db: base.db })
  const [almacen, kiosco] = await base.db
    .insert(comercios)
    .values([{ nombre: 'Almacén Don Pepe' }, { nombre: 'Kiosco La Esquina' }])
    .returning()
  const cajaAlmacen = await registrarCaja(base.db, { comercioId: almacen!.id, nombre: 'Caja 1' })
  const cajaKiosco = await registrarCaja(base.db, { comercioId: kiosco!.id, nombre: 'Caja 1' })

  const dueno = await registrarUsuario(base.db, {
    comercioId: almacen!.id,
    nombre: 'Pepe',
    usuario: 'pepe',
    contrasena: CONTRASENA_DUENO,
    rol: 'dueno'
  }, ITERACIONES_DE_PRUEBA)
  const empleado = await registrarUsuario(base.db, {
    comercioId: almacen!.id,
    nombre: 'Lucía',
    usuario: 'lucia',
    contrasena: CONTRASENA_EMPLEADO,
    rol: 'empleado'
  }, ITERACIONES_DE_PRUEBA)
  await registrarUsuario(base.db, { comercioId: kiosco!.id, nombre: 'Ana', usuario: 'ana', contrasena: CONTRASENA_DUENO, rol: 'dueno' }, ITERACIONES_DE_PRUEBA)

  /** Un pedido a la API como lo hace una caja: con su token, el de la sesión si hay, y el cuerpo en JSON. */
  const pedirCon =
    (token: string, sesion?: string) =>
    async (metodo: string, ruta: string, cuerpo?: unknown): Promise<{ status: number; json: any }> => {
      const res = await app.request(ruta, {
        method: metodo,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...(sesion ? { 'X-Sesion': sesion } : {})
        },
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
      })
      return { status: res.status, json: await res.json() }
    }

  /** Entra en una caja y devuelve el token de la sesión. */
  const entrar = async (tokenDeCaja: string, usuario: string, contrasena: string) => {
    const res = await pedirCon(tokenDeCaja)('POST', '/api/sesion', { usuario, contrasena })
    if (res.status !== 201) throw new Error(`No se pudo entrar como ${usuario}: ${res.json.error}`)
    return res.json.token as string
  }
  const sesionDueno = await entrar(cajaAlmacen.token, 'pepe', CONTRASENA_DUENO)
  const sesionOtroComercio = await entrar(cajaKiosco.token, 'ana', CONTRASENA_DUENO)

  return {
    base,
    app,
    dueno: dueno!,
    empleado: empleado!,
    tokens: { cajaAlmacen: cajaAlmacen.token, cajaKiosco: cajaKiosco.token, sesionDueno },
    /** La caja del almacén con el dueño adentro: la que usan casi todos los tests. */
    pedir: pedirCon(cajaAlmacen.token, sesionDueno),
    /** La caja del almacén sin nadie adentro, como cuando sube ventas de fondo. */
    pedirSinSesion: pedirCon(cajaAlmacen.token),
    /** La caja del almacén con una sesión cualquiera (`entrar`). */
    pedirConSesion: (sesion: string) => pedirCon(cajaAlmacen.token, sesion),
    /** Entra en la caja del almacén. */
    entrar: (usuario: string, contrasena: string) => entrar(cajaAlmacen.token, usuario, contrasena),
    /** La caja de otro comercio (con su dueño adentro), para probar el aislamiento. */
    pedirOtroComercio: pedirCon(cajaKiosco.token, sesionOtroComercio),
    cerrar: () => base.cerrar()
  }
}

export type Api = Awaited<ReturnType<typeof prepararApi>>
