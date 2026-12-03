import { crearApp } from '../src/app'
import { registrarCaja } from '../src/cajas'
import { abrirBase, type Base } from '../src/db'
import { comercios } from '../src/db/esquema'

/** Una API sobre PGlite en memoria con dos comercios, cada uno con su caja. */
export async function prepararApi() {
  const base: Base = await abrirBase({ enMemoria: true })
  const app = crearApp({ db: base.db })
  const [almacen, kiosco] = await base.db
    .insert(comercios)
    .values([{ nombre: 'Almacén Don Pepe' }, { nombre: 'Kiosco La Esquina' }])
    .returning()
  const cajaAlmacen = await registrarCaja(base.db, { comercioId: almacen!.id, nombre: 'Caja 1' })
  const cajaKiosco = await registrarCaja(base.db, { comercioId: kiosco!.id, nombre: 'Caja 1' })

  /** Un pedido a la API como lo hace una caja: con su token y el cuerpo en JSON. */
  const pedirCon =
    (token: string) =>
    async (metodo: string, ruta: string, cuerpo?: unknown): Promise<{ status: number; json: any }> => {
      const res = await app.request(ruta, {
        method: metodo,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
      })
      return { status: res.status, json: await res.json() }
    }

  return {
    base,
    app,
    /** La caja del almacén: la que usan casi todos los tests. */
    pedir: pedirCon(cajaAlmacen.token),
    /** La caja de otro comercio, para probar el aislamiento. */
    pedirOtroComercio: pedirCon(cajaKiosco.token),
    cerrar: () => base.cerrar()
  }
}

export type Api = Awaited<ReturnType<typeof prepararApi>>
