import type { ReactNode, SVGProps } from 'react'

/**
 * Los íconos de la caja, dibujados en SVG dentro del código: no dependen de la red ni de una librería, y
 * toman el color del texto (`currentColor`). Todos son decorativos (`aria-hidden`): el texto de al lado dice qué hacen.
 */
type Props = SVGProps<SVGSVGElement> & { tamano?: number }

function Icono({ tamano = 20, children, ...resto }: Props & { children: ReactNode }) {
  return (
    <svg
      width={tamano}
      height={tamano}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...resto}
    >
      {children}
    </svg>
  )
}

export const IconoBolsa = (p: Props) => (
  <Icono {...p}>
    <path d="M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z" />
    <path d="M9 8V6a3 3 0 0 1 6 0v2" />
    <path d="M9.5 13.5a3 3 0 0 0 5 0" />
  </Icono>
)

export const IconoCarrito = (p: Props) => (
  <Icono {...p}>
    <circle cx="9" cy="20" r="1.4" />
    <circle cx="18" cy="20" r="1.4" />
    <path d="M2.5 3h2.6l2.4 12.2a1.5 1.5 0 0 0 1.5 1.3h8.6a1.5 1.5 0 0 0 1.5-1.2L21 7H6" />
  </Icono>
)

export const IconoPaquete = (p: Props) => (
  <Icono {...p}>
    <path d="M12 2.8 20.5 7.3v9.4L12 21.2l-8.5-4.5V7.3z" />
    <path d="m3.5 7.3 8.5 4.5 8.5-4.5" />
    <path d="M12 11.8v9.4" />
    <path d="m7.8 5 8.4 4.6" />
  </Icono>
)

export const IconoCajaRegistradora = (p: Props) => (
  <Icono {...p}>
    <rect x="3" y="13" width="18" height="8" rx="1.5" />
    <path d="M5 13 6.5 8h11L19 13" />
    <rect x="8" y="3" width="8" height="5" rx="1" />
    <path d="M7 17h2M11 17h2M15 17h2" />
  </Icono>
)

export const IconoCodigoDeBarras = (p: Props) => (
  <Icono {...p}>
    <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
    <path d="M7.5 8v8M10.5 8v8M13.5 8v8M16.5 8v8" />
  </Icono>
)

export const IconoTeclado = (p: Props) => (
  <Icono {...p}>
    <rect x="2" y="5" width="20" height="14" rx="2" />
    <path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 12.5h.01M10 12.5h.01M14 12.5h.01M18 12.5h.01M7 16h10" />
  </Icono>
)

export const IconoRayo = (p: Props) => (
  <Icono {...p} fill="currentColor">
    <path d="M13 2 4 14h7l-1 8 9-12h-7z" />
  </Icono>
)

export const IconoSol = (p: Props) => (
  <Icono {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </Icono>
)

export const IconoLuna = (p: Props) => (
  <Icono {...p}>
    <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z" />
  </Icono>
)

export const IconoCheck = (p: Props) => (
  <Icono {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icono>
)

export const IconoTarjeta = (p: Props) => (
  <Icono {...p}>
    <rect x="2" y="5" width="20" height="14" rx="2.5" />
    <path d="M2 10h20M6 15h4" />
  </Icono>
)

export const IconoRecibo = (p: Props) => (
  <Icono {...p}>
    <path d="M5 2.5h14v19l-2.5-1.5-2.3 1.5-2.2-1.5-2.2 1.5-2.3-1.5L5 21.5z" />
    <path d="M9 8h6M9 12h6M9 16h4" />
  </Icono>
)

export const IconoEstrella = (p: Props) => (
  <Icono {...p} fill="currentColor">
    <path d="m12 2.8 2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3-4.6-4.4 6.3-.9z" />
  </Icono>
)

export const IconoFlecha = (p: Props) => (
  <Icono {...p}>
    <path d="m9 6 6 6-6 6" />
  </Icono>
)

export const IconoPersonas = (p: Props) => (
  <Icono {...p}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
    <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" />
    <path d="M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />
  </Icono>
)

export const IconoEtiqueta = (p: Props) => (
  <Icono {...p}>
    <path d="M3 12.6V4a1 1 0 0 1 1-1h8.6a1 1 0 0 1 .7.3l7.4 7.4a1 1 0 0 1 0 1.4l-8.6 8.6a1 1 0 0 1-1.4 0l-7.4-7.4a1 1 0 0 1-.3-.7z" />
    <circle cx="8" cy="8" r="1.5" />
  </Icono>
)

export const IconoSalir = (p: Props) => (
  <Icono {...p}>
    <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
    <path d="M9 16l-4-4 4-4" />
    <path d="M5 12h11" />
  </Icono>
)

/** Un camión de reparto: la mercadería que llega. */
export const IconoCamion = (p: Props) => (
  <Icono {...p}>
    <path d="M2 6h11v10H2z" />
    <path d="M13 9h4l3 3.5V16h-7" />
    <circle cx="6" cy="17.5" r="1.8" />
    <circle cx="16.5" cy="17.5" r="1.8" />
  </Icono>
)

export const IconoCuaderno = (p: Props) => (
  <Icono {...p}>
    <path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6z" />
    <path d="M6 3v18" />
    <path d="M3.5 7H6M3.5 12H6M3.5 17H6" />
    <path d="M10 8h5M10 12h5" />
  </Icono>
)
