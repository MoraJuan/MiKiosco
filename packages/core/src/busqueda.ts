/** Lo mínimo que hace falta de un producto para buscarlo. */
export interface Buscable {
  nombre: string
  codigos: readonly string[]
}

/** Minúsculas y sin acentos, para comparar lo que se tipea con lo que está cargado. */
export function normalizarTexto(texto: string): string {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

/**
 * Busca en el catálogo como se busca en el mostrador: un código exacto va primero; después, los productos
 * cuyo nombre empieza con lo tipeado, y después los que tienen todas las palabras en el nombre o en sus códigos.
 * Sin texto devuelve todo. Dentro de cada grupo, por nombre.
 */
export function buscarProductos<P extends Buscable>(productos: readonly P[], consulta: string): P[] {
  const texto = normalizarTexto(consulta)
  const porNombre = (a: P, b: P) => a.nombre.localeCompare(b.nombre, 'es')
  if (texto === '') return [...productos].sort(porNombre)

  const palabras = texto.split(/\s+/)
  const puntaje = (p: P): number => {
    if (p.codigos.includes(consulta.trim())) return 3
    const nombre = normalizarTexto(p.nombre)
    const dondeBuscar = `${nombre} ${p.codigos.join(' ')}`
    if (!palabras.every((palabra) => dondeBuscar.includes(palabra))) return 0
    return nombre.startsWith(texto) ? 2 : 1
  }
  return productos
    .map((p) => ({ p, puntos: puntaje(p) }))
    .filter((r) => r.puntos > 0)
    .sort((a, b) => b.puntos - a.puntos || porNombre(a.p, b.p))
    .map((r) => r.p)
}
