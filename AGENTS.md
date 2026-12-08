# AGENTS.md

Instrucciones para agentes que trabajan en MiKiosco. Qué es la app está en [README.md](README.md); cómo correrla, en [docs/DESARROLLO.md](docs/DESARROLLO.md), y cómo está organizado el código, en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Dónde vive cada cosa

- **Los Issues de GitHub son el backlog.** Cada bug, funcionalidad, idea o tarea es un issue. Planes, specs, decisiones y discusiones van en el issue y sus comentarios, no en archivos del repo.
- **El tablero de GitHub Project** muestra el estado de cada issue: `Todo` → `In Progress` → `Done`.
- **El repo guarda código y docs que describen cómo están las cosas hoy** (README, `docs/`, este archivo). No guarda planes, pedidos de funcionalidades ni listas de pendientes.

Repo: `MoraJuan/kiosco`. Tablero: "Kiosco", número `1`, owner `MoraJuan` (https://github.com/users/MoraJuan/projects/1). Su id de proyecto (para `item-edit`) es `PVT_kwHOBGJn-M4BucDI`.

Los issues se agrupan en milestones por etapa del plan: `Etapa 1 — Piloto web`, `Etapa 2 — App de caja`, `Etapa 3 — Cobros y facturación`, `Etapa 4 — Panel del dueño`, `Etapa 5 — Escala`.

Todo lo de GitHub se hace con el CLI `gh`. Para el tablero necesita el scope `project` (`gh auth refresh -s project`).

## El flujo

### 1. Surge algo: se abre un issue

Un bug encontrado mientras se trabaja, un plan cerrado en un chat, una idea: se convierte en issue.

1. Revisar que no exista: `gh issue list --state all --search "<palabras>"`.
2. Redactar el issue y **mostrárselo al usuario. Crearlo solo cuando diga que sí.** Nunca abrir issues por iniciativa propia.
3. Crearlo con una etiqueta (`bug`, `feature` o `chore`) y agregarlo al tablero:

   ```bash
   gh issue create --title "..." --label feature --body-file <archivo> --project "Kiosco"
   ```

El issue tiene que poder tomarlo cualquiera sin contexto previo:

- **Título**: qué está mal o qué se quiere, en palabras simples ("El cierre de caja no suma las ventas con QR").
- **Cuerpo**: por qué importa; si es un bug, pasos para reproducirlo, qué se esperaba y qué pasó; si es una funcionalidad, qué tiene que hacer y el plan si ya se acordó; **Listo cuando**: cómo sabemos que está terminado.

### 2. Empezar un issue

El usuario nombra un issue ("hagamos el #12").

1. Leerlo con sus comentarios: `gh issue view 12 --comments`.
2. Asignarlo y pasarlo a `In Progress`: `gh issue edit 12 --add-assignee @me` y mover la tarjeta en el tablero (paso 4).
3. Crear la rama desde `main` actualizado, con el nombre `<número>-<slug-corto>`:

   ```bash
   git switch main && git pull && git switch -c 12-cierre-caja-qr
   ```

4. Para mover la tarjeta por comando hacen falta ids. Los fijos: campo Status `PVTSSF_lAHOBGJn-M4BucDIzhsgi04`, opciones `Todo` = `f75ad846`, `In Progress` = `47fc9ee4`, `Done` = `98236657`. Solo cambia el id del ítem de cada issue:

   ```bash
   gh project item-list 1 --owner MoraJuan --format json      # buscar el id del ítem del issue
   gh project item-edit --project-id PVT_kwHOBGJn-M4BucDI --id <id del ítem> --field-id PVTSSF_lAHOBGJn-M4BucDIzhsgi04 --single-select-option-id 47fc9ee4
   ```

   El tablero mueve solo las tarjetas en la mayoría de los casos: los issues y PRs cerrados o mergeados pasan a `Done`.

### 3. Mientras se trabaja

- **Mantener el issue al día.** Si el plan cambia, se toma una decisión o el trabajo queda a medias, dejar un comentario corto (`gh issue comment 12 --body "..."`). La próxima persona, o el próximo agente, arranca desde el issue.
- **No salirse del alcance.** Otra cosa que aparezca (otro bug, una limpieza) se propone como issue nuevo (paso 1), no entra en esta rama.
- Commits chicos y claros.

### 4. Abrir el pull request

1. Verificar que pasen los tests y los tipos (`npm test`, `npm run typecheck`), que la app levante (`npm run dev`) y que el cambio funcione en ella.
2. Subir la rama y abrir un PR contra `main`. El cuerpo dice qué cambió y cómo se probó, e incluye `Closes #12` para que el issue se cierre al mergear.

   ```bash
   git push -u origin HEAD
   gh pr create --base main --title "..." --body-file <archivo>
   ```

3. Un PR por issue. Si el trabajo resulta mucho más grande que el issue, frenar y proponer dividirlo.

### 5. Merge

- **Nunca pushear directo a `main`.** Todo pasa por un PR, así cada cambio queda ligado a su issue.
- **Mergear solo cuando el usuario lo pide** (`gh pr merge <número> --squash --delete-branch`).
- Los merges son **squash**, así cada issue llega a `main` como un solo commit.

## Reglas del proyecto

- **Vender nunca depende de la red.** Nada en el camino de cobro puede esperar a la API, a ARCA o a Mercado Pago. Cualquier cambio en la caja tiene que seguir funcionando sin conexión.
- **Las ventas solo se agregan.** No se editan ni se borran; una anulación es una venta nueva en negativo. Cada venta lleva un ID generado en la caja.
- **La plata va en centavos enteros.** Nada de decimales de punto flotante para montos.
- **`core` no importa React, DOM ni Node.** Ahí va la lógica de negocio, con sus tests.
- **Idioma.** Código, nombres de dominio, commits, issues y PRs en español (`venta`, `caja`, `cuentaCorriente`). Se mantienen en inglés los términos técnicos de las librerías.

## Sin CI por ahora

- **No usamos GitHub Actions** por ahora: ni workflows, ni checks automáticos. No agregar archivos en `.github/workflows/`. Las verificaciones se corren en local: `npm test` y `npm run typecheck` antes de abrir cada PR.
