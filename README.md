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

`npm run dev` prepara la base de desarrollo (`npm run db:seed`), y después levanta la caja en http://localhost:5173 y la API en http://localhost:3000/api. En desarrollo, Vite le pasa a la API todo lo que va a `/api`.

La configuración va en un `.env` en la raíz (copiá `.env.example`); la leen la API y la caja:

- `DATABASE_URL`: la base PostgreSQL. Sin ella la API usa [PGlite](https://pglite.dev) (PostgreSQL embebido) guardado en `.datos/pglite`, así no hace falta instalar nada para desarrollar. Para empezar de cero, borrá `.datos/`.
- `API_PORT`: el puerto de la API (3000 por defecto). La API no lee `PORT` a propósito: muchas herramientas lo setean y choca con Vite.
- `VITE_TOKEN_CAJA`: el token con el que la caja se identifica ante la API. El de `.env.example` es el de la caja de desarrollo que crea la semilla.

### Base de datos

```bash
npm run db:migrate   # aplica las migraciones pendientes (sobre una base vacía crea el esquema)
npm run db:seed      # crea el comercio "Kiosco de prueba", su caja de desarrollo y dos usuarios; se puede repetir
npm run db:generate -w @kiosco/api   # genera una migración nueva después de cambiar el esquema
```

La semilla deja dos usuarios para entrar en la caja: `dueno` / `dueno123` (ve todo) y `empleado` / `empleado123`.

La API aplica las migraciones pendientes al arrancar. PGlite en disco admite un solo proceso a la vez: con la API levantada sin `DATABASE_URL`, `db:migrate` y `db:seed` no pueden abrir la base.

`npm run build` genera la caja lista para instalar como PWA en `packages/caja/dist` (con su `manifest.webmanifest` y su service worker). El service worker solo existe en el build, no en `npm run dev`: precachea la caja entera, fuentes incluidas, y sin red cualquier navegación abre `index.html` desde ahí, así la caja instalada abre sin internet.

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

npm workspaces en `packages/`. Los paquetes se importan entre sí desde su código fuente en TypeScript (no hay paso de build intermedio); `tsconfig.base.json` tiene la configuración estricta que comparten.

- `packages/core`: el dominio, sin React, DOM ni Node (su `tsconfig` no carga esas librerías). Los montos en centavos enteros, su formato en pesos y la lectura de montos tipeados (`centavos.ts`); el precio de venta a partir del costo y el margen, con redondeo (`precios.ts`); los esquemas zod del catálogo (producto, rubro, proveedor) que validan igual en la caja y en la API (`catalogo.ts`); la búsqueda de productos por nombre o código (`busqueda.ts`); el UUID v7 con el que la caja identifica lo que genera (`uuid.ts`); el carrito de la venta en curso, que suma unidades si se escanea de nuevo un producto y congela el precio al agregarlo (`carrito.ts`); el cobro con uno o varios medios de pago, donde el vuelto solo sale del efectivo (`cobro.ts`), y la venta cerrada, inmutable y lista para guardar, con su anulación como venta nueva en negativo que apunta a la original (`venta.ts`). Los usuarios (`usuarios.ts`): los roles `dueno` y `empleado`, qué permite cada uno (`puede(rol, permiso)`: ver costos, anular ventas, retirar efectivo, administrar usuarios, ver reportes; el empleado no tiene ninguno) y los esquemas zod para entrar y para el alta y la edición de usuarios. El turno de caja (`turno.ts`): apertura con el efectivo inicial, retiros e ingresos con motivo, el arqueo por medio de pago y el cierre, con sus esquemas zod. Lo esperado es el efectivo inicial más lo cobrado con cada medio en las ventas del turno (las de la caja entre la apertura y el cierre), más los ingresos y menos los retiros; el fiado no entra porque no es plata en la caja. Carrito, cobro y venta nunca se modifican: cada operación devuelve uno nuevo.
- `packages/api`: la API en Hono. `app.ts` arma las rutas con `crearApp(dependencias)` y exporta `AppType`; no importa Node ni el driver de la base, así la caja puede importar el tipo sin arrastrarlos. `index.ts` abre la base, conecta las dependencias reales y levanta el servidor con `@hono/node-server`.
  - `db/esquema.ts`: el esquema de Drizzle. Tablas: `comercios`, `cajas` (con el hash del token de cada caja), `usuarios` (con `usuario`, único en el comercio, y el hash PBKDF2 de la contraseña), `sesiones` (quién entró en qué caja, con el hash del token; se cierra al salir o al dar de baja al usuario), `rubros`, `proveedores`, `productos`, `codigos_de_barra` (uno o varios por producto, únicos por comercio), `turnos`, `movimientos_de_caja`, `ventas`, `items_de_venta`, `pagos_de_venta` (cuánto con cada medio de pago), `clientes` y `movimientos_de_cuenta_corriente`. Toda tabla con datos de un comercio lleva `comercio_id` con índice; los montos son centavos enteros (`bigint`); lo que nace en la caja (ventas, ítems, pagos, turnos, movimientos) usa como clave el UUID v7 que genera la caja. Las migraciones generadas por drizzle-kit están en `drizzle/`.
  - `db/index.ts`: `abrirBase(ubicacion)` abre PostgreSQL (`postgres`), PGlite en disco o PGlite en memoria, y aplica las migraciones. `db/tipos.ts` tiene el tipo del cliente sin importar drivers, para que `app.ts` no los arrastre.
  - `cajas.ts`: cada caja se identifica con `Authorization: Bearer <token>`. El middleware `autenticarCaja` resuelve el token a la caja y su `comercio_id` y lo deja en `c.get('caja')`; sin token válido responde 401 con `codigo: 'caja'`. Si viene `X-Sesion`, deja en `c.get('usuario')` a quien entró en esa caja; una sesión cerrada, de otra caja o de un usuario dado de baja responde 401 con `codigo: 'sesion'`. `exigir(permiso)` responde 403 si no entró nadie o su rol no tiene el permiso. Subir ventas y turnos no pide sesión: se suben aunque quien vendió ya haya salido. Las rutas filtran siempre por ese `comercio_id`, nunca por uno que mande el cliente.
  - `usuarios.ts`: entrar, salir y el ABM de usuarios. La sesión no vence sola, así quien ya entró sigue vendiendo sin red. Las contraseñas se guardan con PBKDF2-SHA256 (WebCrypto, sin dependencias). La baja, el cambio de rol y el de contraseña cierran las sesiones del usuario; el dueño no puede darse de baja ni sacarse el rol a sí mismo.
  - `ventas.ts`: las ventas que suben las cajas. Solo se agregan; subir es idempotente porque la clave es el UUID v7 de la caja. El comercio y la caja salen del token, nunca del cuerpo. Una venta con el id de otra de otro comercio, que nombra un producto ajeno o que anula una venta que todavía no llegó se rechaza sola, sin frenar al resto del lote.
  - `turnos.ts`: los turnos de caja y sus movimientos, como los sube cada caja, con la misma idempotencia que las ventas. Un turno sube al abrirlo y otra vez al cerrarlo; el cierre (hora, efectivo contado y el arqueo por medio en `arqueos_de_turno`) se guarda una sola vez. Un movimiento cuyo turno todavía no llegó se rechaza y se reintenta.
  - `catalogo.ts`: productos, rubros y proveedores. Nada se borra: la baja es `activo: false`, así las cajas se enteran al sincronizar. Cada cambio toca `actualizado_en`. El costo y el margen solo van al dueño: a cualquier otro le llegan en null, y cargar o cambiar costo o margen sin ese permiso responde 403.
  - Rutas: `GET /api/salud` (pública; informa si la base responde). Con token: `GET /api/comercio` (el comercio de la caja); `POST /api/sesion` (entrar con `usuario` y `contrasena`; responde el token de la sesión y quién entró, o 401), `GET /api/sesion` y `DELETE /api/sesion` (salir); solo el dueño: `GET`, `POST` y `PATCH /api/usuarios`; `GET /api/catalogo?desde=<iso>` (productos con sus códigos, rubros y proveedores cambiados desde esa fecha, y `hasta` para pedir la próxima vez; `hasta` va 30 segundos atrás a propósito, para no perder cambios guardados mientras se armaba la respuesta); `POST /api/productos` y `PATCH /api/productos/:id` (un código de barras repetido en el comercio responde 409); `POST` y `PATCH` de `/api/rubros` y `/api/proveedores`; `POST /api/ventas` (un lote de hasta 100 ventas; responde qué ids quedaron `guardadas`, incluidas las que ya estaban, y cuáles `rechazadas` con el motivo; un lote mal formado se rechaza entero con 400); `GET /api/ventas?desde=&hasta=` (solo el dueño: las ventas del comercio en ese rango, con ítems y pagos); `POST /api/caja` (turnos y movimientos de caja; responde `guardados` y `rechazados`) y `GET /api/turnos?desde=&hasta=` (solo el dueño: los turnos abiertos en ese rango, con su cierre, el arqueo y los movimientos).
  - Tests: cada test arma la app con `crearApp({ db })` sobre PGlite en memoria con las migraciones aplicadas, y la prueba con `app.request(...)`. `test/ayudas.ts` arma dos comercios con su caja y su dueño (el almacén, también con un empleado); `pedir` va como el dueño del almacén.
- `packages/caja`: la app de mostrador en React + Vite, instalable como PWA (`vite-plugin-pwa`). `api.ts` es el cliente tipado de la API (`hc<AppType>`). La caja se identifica con el token de `VITE_TOKEN_CAJA` y, si alguien entró, manda el token de su sesión en `X-Sesion`.
  - `datos/db.ts` es la base local en IndexedDB con Dexie: `productos` (indexados por cada código de barras y por nombre), `rubros`, `proveedores`, `ventas` (por fecha, por la venta que anulan y por `subida`) y `meta`. La venta lee solo de acá y guarda acá; cada venta queda con `subida: 'pendiente'` hasta que se suba a la nube. `datos/ventas.ts` busca productos por código (índice de códigos) y por nombre (índice por nombre primero), guarda ventas, lista las últimas y anula una sin dejar anularla dos veces. `datos/catalogo.ts` baja de `/api/catalogo` lo que cambió desde la última vez y lo guarda todo junto o nada. `datos/sincronizacion.ts` es la cola de salida: sube las ventas pendientes por lotes, en orden de fecha (una anulación llega después de su original), y marca como subidas solo las que la API confirmó; si se corta en el medio, lo no confirmado se vuelve a mandar y la API no lo duplica. `datos/turno.ts` es la caja en la base local (tablas `turnos` y `movimientos`): abrir, registrar movimientos, el arqueo en curso, cerrar (el arqueo se calcula con las ventas guardadas en la caja desde la apertura) y los últimos cierres; turnos y movimientos suben igual que las ventas, y un turno vuelve a quedar pendiente al cerrarlo.
  - `estado/` guarda el estado de la interfaz en zustand: `sesion.ts` es quién atiende. Sin sesión la caja muestra la pantalla para entrar (necesita red: la contraseña la verifica la API); la sesión queda en `localStorage`, así sobrevive a recargar y a cortes de internet. Cuando la API avisa que se cerró (`codigo: 'sesion'`), la caja vuelve a pedir que entre alguien. Al cambiar el rol de quien atiende se baja el catálogo entero de nuevo, así la base local no guarda costos mientras atiende un empleado. `usePuede(permiso)` oculta lo que el rol no puede hacer; `conexion.ts` sabe si la caja llega a la API y lo muestra arriba, sin frenar nunca la venta; `sincronizacion.ts` corre de fondo una pasada que verifica la conexión, sube las ventas pendientes, los turnos y movimientos de caja pendientes y baja el catálogo (`ciclo.ts`: cada 30 segundos si anda; si falla, reintenta a los 2 segundos y duplica la espera hasta 60; cada venta nueva, anulación o vuelta de la red la dispara enseguida); la barra muestra cuántas ventas faltan subir y avisa si la caja no está abierta; `navegacion.ts` lleva de pantalla en pantalla con teclas de función; `venta.ts` es la venta en curso (carrito, cobro, avisos): todo lo que la cambia pasa por una cola en el orden de las teclas, así un Supr apretado justo después de escanear actúa sobre lo recién escaneado.
  - `pantallas/`: `F1` Venta, `F2` Productos, `F3` Caja y, solo para el dueño, `F4` Usuarios (alta de empleados, cambio de contraseña, baja y reactivación; necesita conexión). El empleado no ve el costo ni el margen en Productos, no tiene la opción de anular en F9 y en Caja solo registra ingresos. `entrada/` es la pantalla para entrar. Venta es la pantalla principal y se usa sin mouse: un campo siempre con el foco donde el lector escanea (o se escribe un nombre, con resultados al tipear, flechas y Enter); `3*` antes del código agrega 3 unidades y `3*` solo cambia la cantidad del renglón elegido; flechas eligen el renglón, `+` y `−` suman o restan una unidad, Supr lo quita; Enter con el campo vacío o F12 cobra (y con el cobro abierto, paga justo: código, Enter, Enter, Enter cierra una venta en efectivo). En el cobro, E, D, C, Q y T eligen efectivo, débito, crédito, QR o transferencia, se tipea el monto y Enter lo registra (sin monto, paga lo que falta); cuando lo pagado cubre el total la venta se guarda sola y queda el vuelto a la vista. Los productos marcados como acceso directo son botones con Alt+1 a Alt+9. F9 muestra las últimas ventas y anula la elegida, con confirmación. Productos tiene el alta rápida pensada para el lector (el foco arranca en el código; Enter pasa de campo y guarda en el precio), costo y margen opcionales que recalculan el precio en vivo, acceso directo para productos sin código, búsqueda al tipear, edición, baja y el ABM de rubros y proveedores. Guardar cambios del catálogo necesita conexión; sin ella se avisa y lo tipeado queda en el formulario. Caja abre el turno con el efectivo inicial; con la caja abierta registra retiros e ingresos (monto, Enter, motivo, Enter; `−` o `+` en el monto eligen retiro o ingreso), muestra lo que tendría que haber con cada medio y los movimientos del turno; `F10` cierra: se carga lo contado con cada medio, se ve lo esperado y la diferencia, y Enter en el último medio pide confirmación. Abajo, los cierres anteriores con su arqueo. Todo funciona sin conexión.
  - `estilos.css` es el sistema de diseño (hecho con la skill hallmark): todos los colores (OKLCH), fuentes (Atkinson Hyperlegible, la mono solo para precios y códigos), espacios y radios salen de tokens en `:root`; las pantallas nuevas los reutilizan. `vite.config.ts` tiene su propio `tsconfig.node.json` para que el resto de la caja no vea los tipos de Node.
