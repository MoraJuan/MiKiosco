import { create } from 'zustand'
import type { Producto } from '../../datos/catalogo'
import { formularioDesdeProducto, formularioVacio, type CampoDelFormulario, type FormularioProducto } from './formulario'

/**
 * El formulario de carga de productos vive en un store y no en el componente: así cambiar de pantalla
 * con F1/F2 no pierde lo tipeado, y la lista puede pedirle que edite un producto.
 */
interface EstadoDelFormulario {
  valores: FormularioProducto
  /** El producto que se está editando; null es un alta. */
  editando: Producto | null
  errores: Partial<Record<CampoDelFormulario, string>>
  /** Pide al formulario que ponga el foco en un campo; `n` cambia en cada pedido. */
  foco: { campo: 'codigo' | 'nombre' | 'precio'; n: number }
}

export const useFormularioProducto = create<EstadoDelFormulario>(() => ({
  valores: formularioVacio,
  editando: null,
  errores: {},
  foco: { campo: 'codigo', n: 0 }
}))

const set = useFormularioProducto.setState

export function cambiarCampo<C extends CampoDelFormulario>(campo: C, valor: FormularioProducto[C]) {
  set((s) => ({ valores: { ...s.valores, [campo]: valor }, errores: { ...s.errores, [campo]: undefined } }))
}

export function cambiarCampos(cambios: Partial<FormularioProducto>) {
  set((s) => ({ valores: { ...s.valores, ...cambios } }))
}

export function mostrarErrores(errores: EstadoDelFormulario['errores']) {
  set({ errores })
}

export function enfocar(campo: EstadoDelFormulario['foco']['campo']) {
  set((s) => ({ foco: { campo, n: s.foco.n + 1 } }))
}

/** Carga un producto en el formulario para editarlo y lleva el foco al precio, que es lo que más se cambia. */
export function editarProducto(producto: Producto) {
  set((s) => ({
    valores: formularioDesdeProducto(producto),
    editando: producto,
    errores: {},
    foco: { campo: 'precio', n: s.foco.n + 1 }
  }))
}

/** Vuelve a un alta vacía, con el foco en el código para escanear el próximo. */
export function limpiarFormulario() {
  set((s) => ({ valores: formularioVacio, editando: null, errores: {}, foco: { campo: 'codigo', n: s.foco.n + 1 } }))
}
