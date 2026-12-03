import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { vigilarConexion } from './estado/conexion'
import { actualizarCatalogo } from './estado/catalogo'
import './estilos.css'

vigilarConexion()
// Al arrancar, la caja baja lo que cambió en el catálogo. Si no hay red, sigue con lo que ya tenía.
void actualizarCatalogo()

const raiz = document.getElementById('raiz')
if (!raiz) throw new Error('Falta el elemento #raiz en index.html')

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>
)
