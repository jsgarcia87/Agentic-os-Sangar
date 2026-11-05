# Revisión de código · taskoria

- **Agente**: taskoria
- **Fecha**: 2026-09-25T15:42:32.938Z

---

## Resumen

Taskoria funciona sobre React 18 + Vite/Tailwind en el frontend y PHP + PDO en `api/`. El código PHP usa consultas parametrizadas correctamente (sin inyección SQL clásica), pero **toda la API carece de autenticación real por sesión**: cada endpoint (`save_game.php`, `load_game.php`, `admin.php`, `cms.php`, `battle_pvp.php`...) se limita a confiar en un `user_id`/`admin_id` que envía el propio cliente en el body/query. Esto rompe de raíz la regla de oro del proyecto, porque el estado de recompensas (XP, oro, nivel, inventario) se puede escribir directamente sin pasar por ninguna tarea real. En el frontend hay además un bug de runtime confirmado en `taskReducer.js` (variable no definida) que rompe el flujo de completar tareas cuando la mascota sube de nivel.

## Hallazgos

### Prioridad alta

- **`api/save_game.php:16` (+ `load_game.php:4`, `battle_pvp.php:5-6`, y prácticamente toda `api/`)** — No existe verificación de sesión/token en ningún endpoint. `save_game.php` acepta cualquier `user_id` + `save_data` arbitrario y lo persiste tal cual como el estado de juego de ese usuario. Cualquiera puede hacer `POST` con `user_id` de otra persona (los ids son enteros secuenciales, triviales de adivinar) y **escribir XP, oro, nivel, inventario o mascotas sin haber completado ninguna tarea real** — viola directamente la regla de oro. `load_game.php` tiene el mismo problema en lectura (IDOR: se puede leer el save completo de cualquier usuario solo sabiendo su id).
- **`api/admin.php:132-134` y `api/cms.php:97-98,276-279`** — El "check de admin" consiste en leer `is_admin` del usuario cuyo id **también envía el propio cliente** (`$admin_id = $data['admin_id'] ?? null`). No hay cookie de sesión, JWT ni token: basta con adivinar el id numérico de un admin (probablemente bajo, p. ej. 1 o 2) para ejecutar cualquier acción del panel (gestión de usuarios, waitlist con `temp_password` en claro, CMS, game master, export CSV de todos los usuarios). `login.php:39-50` tampoco emite ningún token de sesión, confirmando que el diseño entero depende de que el cliente "diga la verdad" sobre quién es.
- **`src/context/reducers/taskReducer.js:329`** — `logMessage += \` Your companion reached level ${newXp._level}!\`;` referencia `newXp`, que no existe en ese scope (la variable real es `pLevel`/`xpResult`). Cuando la mascota activa sube de nivel al completar una quest, esta línea lanza `ReferenceError` dentro del reducer `COMPLETE_TASK`, rompiendo la actualización de estado justo en el momento en que el jugador debería recibir su recompensa.
- **Cadena de XSS almacenado derivada del punto de auth**: `api/cms.php` permite crear/editar posts de blog con HTML libre (`body`) protegido solo por el `admin_id` falsificable de arriba; `src/components/LandingPage.jsx:234` renderiza ese contenido con `dangerouslySetInnerHTML={{ __html: post.htmlContent }}` sin sanitizar. Un atacante que falsifique `admin_id` puede publicar HTML/JS que se sirve sin escapar a todos los visitantes de la landing pública.

### Prioridad media

- **`api/battle_pvp.php:17-49`** — El combate PvP lee y muta el `save_data` completo de atacante y defensor dentro de una transacción `FOR UPDATE`, pero al no haber autenticación (mismo problema de arriba), cualquiera puede iniciar combates como cualquier otro usuario y manipular el resultado (o el estado resultante) sin límite.
- **`api/register.php:70`** — La contraseña (autogenerada o elegida) se envía por email en texto plano dentro del HTML del mensaje; sin rate-limiting visible en el endpoint, es también un vector de spam de registro/envío de correos si `allow_registration` está a `true`.

### Prioridad baja

- **`src/components/dashboard/GardenView.jsx`** — sigue usando los componentes legacy `PixelAvatar`/`PixelPet` en vez de `ModernPixelAvatar`/`ModernPixelPet`, contradiciendo la regla explícita del `CLAUDE.md` del repo. Ya está anotado como deuda conocida en la ficha de arquitectura de la skill, pero sigue sin resolverse.
- Los mapas `taskoriaKeep`, `mysticForest`, `shadowCrypts`, `tavernInterior` siguen sin `tileSprite` real (deuda visual ya documentada, no funcional).

## Próximos pasos recomendados

- [ ] Introducir autenticación real por sesión (cookie de sesión PHP firmada o JWT) en `login.php` y validar ese token —no un id enviado por el cliente— en **todos** los endpoints de `api/` que hoy confían en `user_id`/`admin_id`.
- [ ] Añadir una capa de validación server-side de `save_data` en `save_game.php` (o mover el cálculo de XP/oro/nivel al servidor) para que ningún cliente pueda escribir recompensas que no haya ganado.
- [ ] Restringir `load_game.php` para que solo el propietario autenticado (o un admin autenticado) pueda leer un save ajeno.
- [ ] Arreglar `taskReducer.js:329` cambiando `newXp._level` por `pLevel` (o el valor correcto de `xpResult`/`petLeveledUp`).
- [ ] Sanitizar `post.htmlContent` antes de `dangerouslySetInnerHTML` en `LandingPage.jsx` (p. ej. con DOMPurify) como defensa en profundidad, independientemente del fix de auth en `cms.php`.
- [ ] Una vez arreglada la auth, auditar `battle_pvp.php` para confirmar que el resultado del combate no se pueda forzar manipulando el propio save antes de la llamada.
