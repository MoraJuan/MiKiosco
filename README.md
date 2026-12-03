# Kiosco

Sistema de punto de venta (POS) por suscripción para kioscos, almacenes, despensas y comercios de barrio. Tres reglas mandan sobre todo lo demás:

- Cobrar en menos de 3 segundos.
- Seguir vendiendo aunque se corte internet.
- Actualizar todos los precios en minutos.

El usuario principal es quien atiende el mostrador: no es técnico, tiene cola y usa una PC vieja. El secundario es el dueño, que mira ventas y faltantes desde el celular.

## Correr

```bash
npm install
npm run dev
```

`npm run dev` levanta la caja (`packages/caja`) y la API (`packages/api`). La API necesita una base PostgreSQL: copiá `.env.example` a `.env` y completá `DATABASE_URL`.

## Test

```bash
npm test
npm run typecheck
```

Corre los tests (vitest) y el chequeo de tipos de todos los paquetes.

## Stack

La decisión que ordena todo es el modo offline: **la caja tiene su propia base local y la nube es donde se juntan los datos, no un requisito para vender.**

| Capa | Tecnología | Por qué |
| --- | --- | --- |
| Lenguaje | TypeScript estricto en todos los paquetes | Un solo lenguaje y tipos compartidos entre caja, API y panel |
| Monorepo | npm workspaces | Igual que pixelholder: sin herramientas extra |
| Dominio | `@kiosco/core`, TypeScript puro | Precios, márgenes, totales, arqueo y reglas de sincronización, testeables sin navegador ni Node |
| Caja (piloto) | React + Vite + zustand, instalable como PWA (`vite-plugin-pwa`) | Se instala desde el navegador, sin instalador. Es una app de una sola pantalla: no necesita render en servidor, por eso Vite y no Next.js |
| Base local (piloto) | IndexedDB con Dexie | Ventas, catálogo y cola de sincronización en el navegador |
| Caja (etapa 2) | Tauri envolviendo **la misma** app React, con SQLite | Ticketera y balanza por puerto serie, liviana en PCs viejas. La interfaz no se reescribe |
| API | Hono sobre Node | Liviana, tipada, corre igual en Railway y en tests |
| Validación | zod, con los esquemas en `core` | El mismo esquema valida en la caja y en la API |
| Base en la nube | PostgreSQL, multi-tenant por comercio (`comercio_id` en cada tabla) | Sólida para reportes |
| ORM y migraciones | Drizzle | Sirve para PostgreSQL y para SQLite, así la etapa Tauri reutiliza el esquema |
| Panel del dueño (etapa 4) | React + Vite, responsive | Mismo stack que la caja; se suma a Next.js solo si aparece una necesidad real de SSR |
| Hosting | Railway (API + PostgreSQL) | Ya probado en producción en otros proyectos |
| Tests | vitest | Igual que pixelholder |

### Reglas del modelo

- **La plata va en centavos enteros** (`number` entero), nunca en decimales de punto flotante. El redondeo vive en `core`.
- **Las ventas solo se agregan.** Cada venta lleva un ID generado en la caja (UUID v7, ordenable por fecha). Una anulación es una venta nueva en negativo, nunca una edición ni un borrado. Así subirlas nunca genera conflictos.
- **Catálogo, precios y stock base bajan de la nube**, que es la fuente de verdad. La caja descuenta stock localmente y la nube recalcula con las ventas que recibe.
- **Las integraciones externas** (ARCA, Mercado Pago) viven en módulos propios de la API, detrás de una cola con reintentos. La caja nunca espera a un servicio externo para cobrar.

## Estructura

npm workspaces en `packages/`:

- `packages/core`: el dominio, sin React, DOM ni Node. Tipos del modelo, cálculo de precios y márgenes, totales de venta, arqueo de caja, cuenta corriente, esquemas zod compartidos y las reglas de sincronización.
- `packages/caja`: la app de mostrador en React. Venta rápida, productos, stock, caja y fiado, con su base local y su cola de sincronización.
- `packages/api`: la API en Hono. Autenticación, comercios y usuarios, recepción de ventas, catálogo, reportes y, más adelante, ARCA y Mercado Pago.
