import { formatearPesos } from '@kiosco/core'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Producto } from '../../datos/catalogo'
import { db } from '../../datos/db'
import { buscarPorNombre } from '../../datos/ventas'
import { elegirRenglon, procesarLinea, quitarElegido, sumarAlElegido, useVenta } from '../../estado/venta'
import { IconoCodigoDeBarras, IconoTeclado } from '../../Iconos'
import { campos } from './foco'

/** Cuántos resultados de búsqueda se muestran: más no se leen de un vistazo. */
const RESULTADOS = 8
const TIENE_LETRA = /\p{L}/u

/**
 * El campo de la venta, siempre listo para el lector: el lector tipea el código y manda Enter. También busca
 * por nombre al tipear (solo cuando hay letras: un código no dispara búsquedas) y se elige con flechas y Enter.
 * Con el campo vacío: Enter cobra, + y − cambian una unidad y Supr quita el renglón elegido.
 * Lo tipeado es estado de este componente, así cada tecla no vuelve a dibujar la lista de la venta.
 */
export function CampoDeEscaneo() {
  const [texto, setTexto] = useState('')
  const [resultados, setResultados] = useState<Producto[]>([])
  const [resultadoElegido, setResultadoElegido] = useState(0)
  const busqueda = useRef(0)
  // Durante el cobro, los avisos se muestran en el panel de cobro.
  const aviso = useVenta((s) => (s.cobro ? null : s.aviso))

  // Busca por nombre. Si llega una respuesta vieja (se siguió tipeando), se descarta.
  useEffect(() => {
    const n = ++busqueda.current
    const consulta = texto.replace(/^\s*\d+\s*\*/, '').trim()
    if (!TIENE_LETRA.test(consulta) || consulta.length < 2) {
      setResultados([])
      return
    }
    void buscarPorNombre(db, consulta, RESULTADOS).then((encontrados) => {
      if (n !== busqueda.current) return
      setResultados(encontrados)
      setResultadoElegido(0)
    })
  }, [texto])

  const abiertos = resultados.length > 0

  const alApretar = (e: KeyboardEvent<HTMLInputElement>) => {
    const vacio = texto === ''
    switch (e.key) {
      case 'Enter': {
        e.preventDefault()
        // El campo se vacía en el acto: lo próximo que mande el lector empieza limpio.
        const elegido = abiertos ? resultados[resultadoElegido] : undefined
        setTexto('')
        setResultados([])
        void procesarLinea(texto, elegido)
        return
      }
      case 'ArrowDown':
      case 'ArrowUp': {
        e.preventDefault()
        const paso = e.key === 'ArrowDown' ? 1 : -1
        if (abiertos) setResultadoElegido((i) => Math.max(0, Math.min(resultados.length - 1, i + paso)))
        else elegirRenglon(paso)
        return
      }
      case 'Escape':
        if (!vacio) {
          e.preventDefault()
          setTexto('')
        }
        return
      case '+':
      case '-':
        if (vacio) {
          e.preventDefault()
          sumarAlElegido(e.key === '+' ? 1 : -1)
        }
        return
      case 'Delete':
        if (vacio) {
          e.preventDefault()
          quitarElegido()
        }
        return
    }
  }

  const idResultado = (p: Producto) => `resultado-${p.id}`

  return (
    <div className="escaneo">
      <label className="visualmente-oculto" htmlFor="campo-venta">
        Código o nombre
      </label>
      <div className="escaneo__caja">
        <IconoCodigoDeBarras tamano={30} className="escaneo__icono" />
        <input
          ref={(el) => {
            campos.escaneo = el
          }}
          id="campo-venta"
          className="escaneo__entrada"
          type="text"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          placeholder="Escaneá o escribí el nombre…"
          role="combobox"
          aria-expanded={abiertos}
          aria-controls="resultados-venta"
          aria-activedescendant={
            abiertos && resultados[resultadoElegido] ? idResultado(resultados[resultadoElegido]) : undefined
          }
          aria-describedby="aviso-venta"
          aria-invalid={aviso?.tipo === 'error' ? true : undefined}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={alApretar}
        />
        <span className="escaneo__teclado" aria-hidden="true">
          <IconoTeclado tamano={24} />
        </span>
      </div>
      <ul
        className="resultados"
        id="resultados-venta"
        role="listbox"
        aria-label="Productos encontrados"
        hidden={!abiertos}
      >
        {resultados.map((p, i) => (
          <li
            key={p.id}
            id={idResultado(p)}
            role="option"
            aria-selected={i === resultadoElegido}
            className="resultados__opcion"
            onMouseDown={(e) => {
              // mousedown y no click: así el campo no pierde el foco.
              e.preventDefault()
              setTexto('')
              setResultados([])
              void procesarLinea(texto, p)
            }}
          >
            <span>{p.nombre}</span>
            <span className="monto">{formatearPesos(p.precioCentavos)}</span>
          </li>
        ))}
      </ul>
      <p
        id="aviso-venta"
        className={`escaneo__aviso${aviso ? ` escaneo__aviso--${aviso.tipo}` : ''}`}
        role="status"
        aria-live="polite"
      >
        {aviso?.texto ?? ''}
      </p>
    </div>
  )
}
