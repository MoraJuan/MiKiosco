# Desarrollo

Cómo levantar MiKiosco en tu máquina, configurar la base y correr las verificaciones. Para la arquitectura y la organización del código, ver [ARQUITECTURA.md](ARQUITECTURA.md).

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

La API aplica las migraciones pendientes al arrancar. PGlite en disco admite un solo proceso a la vez: dos procesos sobre `.datos/pglite` se pisan y pierden datos o rompen la base. Por eso quien la abre deja su pid en `.datos/pglite.lock`, y cualquier otro proceso (una segunda API, `db:migrate`, `db:seed`) falla con un mensaje que dice qué pid la tiene. En Windows, Ctrl+C a veces deja un `node` suelto con la base abierta: cerralo con `taskkill /pid <pid> /f`. Un candado de un proceso que ya no existe se descarta solo.

`npm run build` genera la caja lista para instalar como PWA en `packages/caja/dist` (con su `manifest.webmanifest` y su service worker). El service worker solo existe en el build, no en `npm run dev`: precachea la caja entera, fuentes incluidas, y sin red cualquier navegación abre `index.html` desde ahí, así la caja instalada abre sin internet.

## Test

```bash
npm test
npm run typecheck
```

Corre los tests (vitest) y el chequeo de tipos de todos los paquetes.
