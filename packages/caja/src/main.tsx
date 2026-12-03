import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { vigilarConexion } from './estado/conexion'
import './estilos.css'

vigilarConexion()

const raiz = document.getElementById('raiz')
if (!raiz) throw new Error('Falta el elemento #raiz en index.html')

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>
)
