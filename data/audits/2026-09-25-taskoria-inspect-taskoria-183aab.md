# Inspección general · taskoria

- **Agente**: taskoria
- **Fecha**: 2026-09-25T20:53:58.880Z
- **Instrucciones**: recupera el informe anterior

---

He recuperado el informe de inspección general anterior (`data/audits/2026-09-25-taskoria-inspect-taskoria-263540.md`, generado el 2026-09-25 11:27 UTC por el agente `taskoria`, sin modificar ningún archivo). Aquí está tal cual:

## 1. Resumen
Taskoria es un gestor de tareas gamificado tipo RPG: un frontend React con Vite y Tailwind (~34.000 líneas en `src/`) y una API PHP con MySQL en `api/` (30 endpoints), desplegado a mano subiendo `dist/`. El producto está vivo y con mucho alcance (mundo jugable, mascotas, gremios, PvP, estudio de creación, panel de admin), pero hay **dos problemas críticos**: las credenciales de producción (BD y Gmail) están versionadas en git, y la API no autentica a nadie — se fía del `user_id` que manda el navegador. Por eso no se cumple la regla de oro: cualquiera puede darse recompensas sin hacer tareas. Además, el historial de commits no dice nada (todos se llaman "update") y no hay ningún test.

## 2. Hallazgos

### Prioridad alta
- **Credenciales versionadas en git.** `api/config.php:6` (contraseña MySQL en claro) y `api/config.php:18` (contraseña de app Gmail/SMTP). El archivo está en el índice de git y `.gitignore:1-12` no lo excluye. Hay que rotarlas aunque se deje de versionar, porque siguen en el historial.
- **La API no tiene sesión ni tokens.** No hay `session_start`, `$_SESSION` ni `Bearer` en `api/`. Cada endpoint se cree el `user_id`/`admin_id` que le llega:
  - `api/save_game.php:10-16` sobrescribe la partida de cualquier `user_id`.
  - `api/me.php:7` devuelve datos de cualquier usuario por `user_id` en la URL.
  - `api/admin.php:132-167` y `api/game_master.php:166-172` validan admin con un `admin_id` enviado por el cliente (ids consecutivos, `admin.php:224`), permitiendo crear admins (`admin.php:236-247`) o alterar enemigos/recompensas (`game_master.php:218-237`).
- **Las recompensas se calculan solo en el navegador.** XP/oro/loot salen del reducer del cliente (`src/context/reducers/taskReducer.js:190-219`) y se guardan tal cual (`GameContext.jsx:128`); el servidor no valida nada.
- **Se puede completar la misma tarea varias veces.** `COMPLETE_TASK` solo comprueba que la tarea exista, no que siga pendiente (`taskReducer.js:169`, `225-238`). `GameContext.jsx:206` además daña al jefe mundial aunque la tarea no exista.
- **Archivos de desarrollo en producción.** `test.php:2-4` (versionado, escribe `test.json` con `admin_designs`), `scripts/database.sqlite` versionado, y `vite.config.js:11-21` copia toda `api/` a `dist/`, publicando cualquier script suelto.

### Prioridad media
- **Historial de git inútil.** Todos los commits recientes se llaman "update" (`.git/logs/HEAD`); rama `claude` y worktrees en `.claude/worktrees/` (~434 MB, con `node_modules` propio).
- **Carpetas generadas versionadas**: `dist/` (10 MB) y `dev-dist/sw.js`.
- **Esquema de BD no versionado.** `database.sql` son 504 bytes; el esquema real se crea con `ALTER TABLE` en cada petición (`api/login.php:16-27`, `api/admin.php:7-21`, este último con un `UPDATE` en cada llamada de admin).
- **Dos acciones de juego rotas.** `GuildView.jsx:88` y `PartyView.jsx:160` mandan `COMPLETE_TASK` con texto en vez de `{id}`; el coste de gremio no se cobra (comentario propio en `GuildView.jsx:89-91`) y la victoria PvP no da nada.
- **Contraseñas en claro por email.** `api/register.php:70`, `api/waitlist.php:80`; mínimo de 6 caracteres (`change_password.php:17`) y sin límite de intentos en `login.php`.
- **`CLAUDE.md` desactualizado.** Dice React 18 (`package.json:16-17` usa React 19), habla de "postbuild" (lo hace un plugin Vite, `vite.config.js:11`), y marca `GardenView` como legacy cuando ya usa `ModernPixel*` (`GardenView.jsx:2-3`).

### Prioridad baja
- **Dependencia sin uso**: `sqlite3` (`package.json:18`) no aparece en `src/`, `api/` ni `scripts/`.
- **Archivos sueltos en la raíz**: `maps.json` (40 KB), `migrate.js`, `migrate_blueprints.js`, `export_maps.js`, `.DS_Store`, nombre de paquete antiguo `productividad-rpg` (`package.json:2`).
- **Componentes muy grandes**: `MapEditor.jsx` (1516 líneas), `PlayableWorld.jsx` (1475), `sprite-registry.js` (1513), `LandingPage.jsx` (1055), `CharacterSheet.jsx` (1046).
- **Sin tests**: ningún `*.test.*`/`*.spec.*`, ni siquiera para `taskReducer` o `gameUtils`.
- **Caché de la API.** `vite.config.js:121-128` guarda respuestas de `api/*.php` 5 min con `NetworkFirst`; puede servir datos viejos de partida/login sin conexión.

## 3. Próximos pasos recomendados
- [ ] **Hoy:** rotar contraseña de MySQL y de Gmail, sacar `api/config.php` a `.env`/`config.local.php` fuera de git, y confirmar si el repo de GitHub es público.
- [ ] Añadir autenticación real (sesión PHP o token firmado) y sacar `user_id`/`admin_id` de la sesión, empezando por `save_game.php`, `admin.php` y `game_master.php`.
- [ ] Cerrar el exploit de recompensas: bloquear completar una tarea ya hecha (`taskReducer.js:169`) y validar en servidor el XP/oro guardado (mínimo, tope diario).
- [ ] Limpiar el repo: quitar `test.php`, `scripts/database.sqlite`, `dist/` y `dev-dist/` del índice y añadirlos a `.gitignore`; retirar worktrees/rama `claude` si no se usan.
- [ ] Versionar el esquema en `database.sql` (o migraciones) y eliminar los `ALTER TABLE` en cada petición.
- [ ] Arreglar `GuildView.jsx:88` y `PartyView.jsx:160` con acciones propias (`SPEND_GOLD`/`PVP_WIN`), y actualizar el `CLAUDE.md` del repo.
- [ ] Usar commits descriptivos y añadir tests mínimos con Vitest para `taskReducer` y `gameUtils`.

---

**Nota para el kernel**: no he tocado ningún archivo (solo lectura del informe existente). La ficha `data/projects/taskoria.md` ya recoge el estado general y el hecho de que los commits no son descriptivos, pero **no** menciona todavía el hallazgo crítico de seguridad (credenciales en git + API sin autenticación) de este informe. Si Jesús lo confirma, valdría la pena:
- Añadirlo como bloqueo prioritario en la ficha.
- Registrarlo con `/decision` (p. ej. "estrategia de autenticación de la API").

Si quieres, puedo lanzar una inspección **nueva** (en vez de recuperar esta) para ver si algo cambió desde el 25/09 a las 11:27 UTC — dime y la hago.
