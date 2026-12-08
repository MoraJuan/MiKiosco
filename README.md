<div align="center">

<img src="packages/caja/public/icono.svg" alt="" width="72" height="72">

# MiKiosco

**Punto de venta para kioscos y almacenes de barrio que sigue cobrando aunque se corte internet.**

![TypeScript](https://img.shields.io/badge/TypeScript-estricto-3178C6?logo=typescript&logoColor=white) ![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white) ![Hono](https://img.shields.io/badge/API-Hono-E36002?logo=hono&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Drizzle-4169E1?logo=postgresql&logoColor=white) ![PWA](https://img.shields.io/badge/PWA-offline--first-5A0FC8?logo=pwa&logoColor=white)

[Qué hace](#qué-hace) · [Cómo funciona sin internet](#cómo-funciona-sin-internet) · [Probarlo](#probarlo-en-local) · [Arquitectura](docs/ARQUITECTURA.md) · [Estado](#estado)

</div>

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/capturas/cobro-oscuro.png">
  <img src="docs/capturas/cobro.png" alt="La pantalla de venta de MiKiosco: cinco productos escaneados, total de $ 11.030 y el panel de cobro con los medios de pago y sus teclas">
</picture>

<p align="center"><sub>La venta completa se hace con el teclado: código, Enter, Enter, Enter y está cobrada.</sub></p>

## Por qué existe

En un kiosco quien cobra tiene cola, una PC vieja y un lector de códigos. Si el sistema tarda, se cuelga o depende de que ande el wifi, vuelve el cuaderno. MiKiosco está pensado alrededor de tres reglas:

1. **Cobrar en menos de 3 segundos.** Todo se maneja con el teclado y el lector; el mouse es opcional.
2. **Vender aunque se corte internet.** La caja tiene su propia base y sube lo vendido cuando vuelve la red.
3. **Actualizar todos los precios en minutos.** Con la inflación, los precios cambian todas las semanas: un aumento por porcentaje o la lista del proveedor actualizan el catálogo entero de una vez.

## Qué hace

| | |
| --- | --- |
| <img src="docs/capturas/vuelto.png" alt="Venta guardada con el vuelto a la vista"> | <img src="docs/capturas/sin-conexion.png" alt="La caja vendiendo sin internet, con una venta pendiente de subir"> |
| **Venta y cobro.** Escaneo, búsqueda por nombre, cantidades con `3*`, accesos directos para lo que no tiene código (pan, hielo) y cobro con efectivo, débito, crédito, QR, transferencia o varios medios a la vez. El vuelto queda a la vista. | **Sin internet.** Si se corta la red, la caja avisa y sigue vendiendo. Las ventas quedan en la base local y se suben solas cuando vuelve la conexión, sin duplicarse. |
| <img src="docs/capturas/fiado-cliente.png" alt="Cobro fiado: se elige o da de alta el cliente"> | <img src="docs/capturas/clientes.png" alt="Lista de clientes que deben, con el total fiado"> |
| **Fiado.** Con `F` en el cobro la venta queda en la cuenta del cliente; si no existe, se da de alta ahí mismo. | **Cuenta corriente.** Quién debe, cuánto y desde cuándo, ordenado por monto o por antigüedad. Los pagos entran al arqueo del turno. |
| <img src="docs/capturas/precios.png" alt="Vista previa de un aumento del 8 % sobre el costo"> | <img src="docs/capturas/caja.png" alt="Caja abierta con lo esperado por medio de pago y un retiro"> |
| **Precios.** Aumento por porcentaje (sobre costo o precio, por rubro o proveedor, con redondeo) o la lista del proveedor en Excel o CSV. Antes de aplicar se ve el antes y el después de cada producto. | **Caja y arqueo.** Apertura con efectivo inicial, retiros e ingresos con motivo, lo que tendría que haber con cada medio y el cierre con las diferencias. |

Además: stock con faltantes por proveedor y carga de mercadería escaneando ([captura](docs/capturas/faltantes.png)), roles de dueño y empleado (el empleado no ve costos ni puede anular), historial de cambios de precio, tema claro y oscuro, y la caja se instala como app desde el navegador.

## Cómo funciona sin internet

La decisión que ordena todo: **la caja tiene su propia base, y la nube es donde se juntan los datos, no un requisito para vender.**

```mermaid
flowchart LR
    subgraph Caja["Caja (PWA en el navegador)"]
        UI["React<br/>venta, cobro, caja"] --> Local[("IndexedDB<br/>(Dexie)")]
        Local --> Cola["Cola de sincronización<br/>cada 30 s, con reintentos"]
    end
    Core["@kiosco/core<br/>reglas de negocio + zod"] -.-> UI
    Core -.-> API
    Cola -- "sube ventas, turnos, pagos<br/>(idempotente por UUID v7)" --> API["API Hono"]
    API -- "baja catálogo, precios,<br/>stock y cuentas" --> Cola
    API --> PG[("PostgreSQL<br/>multi-comercio")]
```

Cómo se resuelven los problemas de trabajar offline:

- **Las ventas solo se agregan.** Nunca se editan ni se borran: una anulación es una venta nueva en negativo. Así dos cajas sin red nunca generan conflictos al subir.
- **Cada venta nace con un UUID v7 generado en la caja.** Subir el mismo lote dos veces no duplica nada; si la conexión se corta a mitad de camino, se reintenta lo que la API no confirmó.
- **El stock se calcula, no se pisa.** Es el último conteo más los ingresos menos lo vendido después, ordenado por la fecha en que se vendió. Dos cajas que vendieron sin red terminan con el número correcto, suban en el orden que suban.
- **La plata va en centavos enteros.** Ningún monto pasa por un `float`.
- **Una sola fuente de reglas.** Precios, cobro, arqueo, stock y cuenta corriente viven en `@kiosco/core`, TypeScript puro sin React ni Node, con los mismos esquemas zod validando en la caja y en la API.

El detalle de cada paquete, el esquema de la base y las rutas de la API están en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Stack

| Parte | Tecnología |
| --- | --- |
| Caja | React 19, Vite, zustand, Dexie (IndexedDB), `vite-plugin-pwa` |
| API | Hono sobre Node, Drizzle ORM, PostgreSQL (PGlite embebido en desarrollo) |
| Dominio compartido | `@kiosco/core`: TypeScript estricto y zod |
| Tests | vitest: el dominio, la API contra PostgreSQL en memoria y la base local de la caja |
| Monorepo | npm workspaces, sin pasos de build entre paquetes |

## Probarlo en local

Hace falta Node 22.9 o más nuevo. No hace falta instalar PostgreSQL: en desarrollo la API usa [PGlite](https://pglite.dev).

```bash
git clone https://github.com/MoraJuan/kiosco.git
cd kiosco
cp .env.example .env
npm install
npm run dev
```

Abrí http://localhost:5173 y entrá con `dueno` / `dueno123` (ve todo) o `empleado` / `empleado123`. La semilla crea el comercio y la caja de prueba; los productos se cargan desde **Productos** (`F2`).

```bash
npm test            # tests de todos los paquetes
npm run typecheck   # chequeo de tipos
```

Variables de entorno, migraciones y el build de la PWA: [docs/DESARROLLO.md](docs/DESARROLLO.md).

## Estructura

```
packages/
├── core/   Dominio puro: centavos, precios, carrito, cobro, venta, turno, stock, cuenta corriente
├── api/    API en Hono: rutas, esquema de Drizzle, migraciones y tests contra PostgreSQL en memoria
└── caja/   App de mostrador en React: pantallas, base local en IndexedDB y sincronización
```

## Estado

MiKiosco está en su primera etapa, el piloto web: todo lo de las capturas funciona hoy. Las etapas siguientes (la caja como app de escritorio con Tauri y ticketera, Mercado Pago y factura electrónica de ARCA, el panel del dueño para el celular y multi-sucursal) están planificadas como [milestones](https://github.com/MoraJuan/kiosco/milestones), con cada tarea como issue en el [tablero del proyecto](https://github.com/users/MoraJuan/projects/1).

## Contribuir

Cada cambio arranca en un issue y llega a `main` por un pull request que lo cierra. Antes de abrir un PR corré `npm test` y `npm run typecheck`. Código, commits e issues van en español. El flujo completo está en [AGENTS.md](AGENTS.md).

## Autor

Hecho por [Juan Cruz Mora](https://github.com/MoraJuan).
