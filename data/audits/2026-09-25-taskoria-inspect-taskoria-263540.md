# Inspección general · taskoria

- **Agente**: taskoria
- **Fecha**: 2026-09-25T11:27:18.124Z

---

Tengo lo necesario y cierro el informe. No he modificado ningún archivo. Algunos comandos `git` necesitaban aprobación, así que el estado de git lo he sacado leyendo `.git/` directamente.

# Inspección general: Taskoria

## 1. Resumen
Taskoria es un gestor de tareas gamificado tipo RPG: un frontend React con Vite y Tailwind (unas 34.000 líneas en `src/`) y una API PHP con MySQL en `api/` (30 endpoints). Se despliega a mano subiendo `dist/`. El producto está vivo y con mucho alcance: mundo jugable, mascotas, gremios, PvP, estudio de creación y panel de admin. **Hay dos problemas críticos.** Las credenciales de producción (base de datos y Gmail) están en git. Y la API no autentica a nadie: se fía del `user_id` que manda el navegador. Por eso no se cumple la regla de oro: cualquiera puede darse recompensas sin hacer tareas. Además, el historial no sirve para saber qué cambió (todos los commits se llaman "update") y no hay ningún test propio.

## 2. Hallazgos

### Prioridad alta
- **Credenciales versionadas en git.** En `api/config.php:6` está la contraseña de la base de datos en claro y en `api/config.php:18` la contraseña de aplicación de Gmail (SMTP). `api/config.php` aparece en el índice de git (`.git/index`) y `.gitignore` no lo excluye (`.gitignore:1-12`). Si `github.com/jsgarcia87/Taskoria` es público o se ha compartido, las dos claves están expuestas. Hay que rotarlas aunque se deje de versionar el archivo, porque siguen en el historial.
- **La API no tiene sesión ni tokens.** No aparece `session_start`, `$_SESSION` ni `Bearer` en ningún archivo de `api/`. Cada endpoint se cree el `user_id` que le llega:
  - `api/save_game.php:10-16` sobrescribe la partida del `user_id` que le digan. Cualquiera puede pisar la partida de otro o inventarse XP y oro. Esto rompe directamente la regla de oro.
  - `api/me.php:7` devuelve los datos de cualquier usuario si se le pasa su `user_id` en la URL.
  - `api/admin.php:132-167` y `api/game_master.php:166-172` comprueban el admin con un `admin_id` que envía el cliente. Si alguien adivina el id de un admin (son enteros consecutivos, `admin.php:224`), puede crear usuarios admin (`admin.php:236-247`) o cambiar enemigos y recompensas (`game_master.php:218-237`).
- **Las recompensas se calculan solo en el navegador.** El XP, el oro y el loot salen del reducer del cliente (`src/context/reducers/taskReducer.js:190-219`) y luego se guardan tal cual con `save_game.php` (`src/context/GameContext.jsx:128`). El servidor no valida nada.
- **Se puede completar la misma tarea varias veces.** `COMPLETE_TASK` solo comprueba que la tarea exista (`taskReducer.js:169`), no que siga pendiente. Una tarea recurrente o de proyecto que ya está completada puede volver a dar XP, oro y loot (`taskReducer.js:225-238`). Además, `GameContext.jsx:206` hace daño al jefe mundial aunque la tarea no exista.
- **Archivos de desarrollo que viajan a producción.** `test.php:2-4` está versionado y escribe `test.json` con datos de `admin_designs`. `scripts/database.sqlite` también está versionado. Y como `vite.config.js:11-21` copia `api/` entera a `dist/`, cualquier script suelto que haya ahí acaba publicado.

### Prioridad media
- **El historial de git no cuenta nada.** Todos los commits recientes se llaman "update" (`.git/logs/HEAD`). Además existe una rama `claude` y dos worktrees en `.claude/worktrees/` que ocupan unos 434 MB y tienen su propio `node_modules`.
- **Carpetas generadas dentro del repo.** `dist/` (10 MB) y `dev-dist/sw.js` están versionados. Eso llena los diffs de ruido y provoca conflictos en cada build.
- **El esquema de la base de datos no está versionado.** `database.sql` pesa solo 504 bytes. El esquema real se va creando con `ALTER TABLE` en cada petición: `api/login.php:16-27` y `api/admin.php:7-21`, incluido un `UPDATE` de datos en cada llamada a admin. Sale caro y no se puede reproducir en otro entorno.
- **Dos acciones de juego no hacen nada.** `GuildView.jsx:88` y `PartyView.jsx:160` mandan `COMPLETE_TASK` con un texto en lugar de `{id}`, así que el reducer las ignora. El coste del gremio no se cobra (el propio comentario de `GuildView.jsx:89-91` lo reconoce) y la victoria PvP no da nada.
- **Contraseñas por email en texto plano.** `api/register.php:70` y `api/waitlist.php:80` envían la contraseña en claro. El mínimo es de 6 caracteres (`change_password.php:17`) y no hay límite de intentos en `login.php`.
- **El `CLAUDE.md` del repo está desactualizado.** Dice React 18, pero `package.json:16-17` usa React 19. Habla de un "postbuild", pero la copia la hace un plugin de Vite (`vite.config.js:11`). Y marca `GardenView` como legacy, cuando ya usa `ModernPixel*` (`GardenView.jsx:2-3`).

### Prioridad baja
- **Dependencia sin uso.** `sqlite3` (`package.json:18`) no aparece en `src/`, `api/` ni `scripts/`. Es una dependencia nativa que sobra.
- **Archivos sueltos en la raíz**: `maps.json` (40 KB), `migrate.js`, `migrate_blueprints.js`, `export_maps.js`, `.DS_Store` (ignorado pero presente) y el nombre de paquete antiguo `productividad-rpg` (`package.json:2`).
- **Componentes muy grandes**: `MapEditor.jsx` (1516 líneas), `PlayableWorld.jsx` (1475), `sprite-registry.js` (1513), `LandingPage.jsx` (1055), `CharacterSheet.jsx` (1046).
- **Sin tests**: no hay ni uno (`*.test.*` / `*.spec.*` fuera de `node_modules`). Ni siquiera para `taskReducer` o `gameUtils`, que son justo donde se decide el balance.
- **Caché de la API.** `vite.config.js:121-128` guarda las respuestas de `api/*.php` durante 5 minutos con `NetworkFirst`. Con partidas y login, eso puede servir datos viejos cuando no hay conexión.

## 3. Próximos pasos recomendados
- [ ] **Hoy:** rotar la contraseña de MySQL y la de Gmail, pasar `api/config.php` a un `config.local.php` o `.env` fuera de git, y confirmar si el repo de GitHub es público.
- [ ] Añadir autenticación real (sesión PHP o token firmado) y sacar `user_id` y `admin_id` de la sesión en todos los endpoints, empezando por `save_game.php`, `admin.php` y `game_master.php`.
- [ ] Cerrar el exploit de las recompensas: no dejar completar una tarea ya completada (`taskReducer.js:169`) y validar en el servidor el XP y el oro que se guardan (como mínimo, un tope por día).
- [ ] Limpiar el repo: borrar `test.php`, `scripts/database.sqlite`, `dist/` y `dev-dist/` del índice y del `.gitignore`, y quitar los worktrees y la rama `claude` si ya no se usan.
- [ ] Guardar el esquema en `database.sql` (o en migraciones) y quitar los `ALTER TABLE` que se ejecutan en cada petición.
- [ ] Arreglar `GuildView.jsx:88` y `PartyView.jsx:160` con acciones propias (`SPEND_GOLD` / `PVP_WIN`), y actualizar el `CLAUDE.md` del repo.
- [ ] Usar commits descriptivos a partir de ahora y añadir tests mínimos con Vitest para `taskReducer` y `gameUtils`.

**Para el kernel.** Archivos tocados: ninguno. Hay que apuntar en la ficha `data/projects/taskoria.md` el incidente de seguridad (credenciales en git y API sin autenticación) como bloqueo prioritario. Es un buen candidato para registrarlo con `/decision`, por ejemplo "estrategia de autenticación de la API".
