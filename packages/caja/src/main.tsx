import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { iniciarSincronizacion } from './estado/sincronizacion'
import { iniciarTema } from './estado/tema'
import './estilos.css'

iniciarTema()

// Sube las ventas pendientes y baja el catálogo de fondo. Sin red, la caja sigue con lo que ya tiene.
iniciarSincronizacion()

const raiz = document.getElementById('raiz')
if (!raiz) throw new Error('Falta el elemento #raiz en index.html')

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>
)
