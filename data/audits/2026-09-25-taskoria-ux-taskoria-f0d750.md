# Auditoría UX/UI · taskoria

- **Agente**: taskoria
- **Fecha**: 2026-09-25T19:58:36.805Z

---

# Auditoría UX/UI de Taskoria

## 1. Resumen
Taskoria tiene una personalidad clara y cuida algunas cosas: respeta `prefers-reduced-motion` y tiene foco visible global (`index.css`), usa confirmaciones propias en lugar de `window.confirm` y sus estados vacíos tienen voz propia. El problema más grave no es visual. La interfaz enseña al usuario una XP y un oro que no son los que recibe, y eso rompe la regla de oro de la honestidad. En accesibilidad hay fallos sistemáticos: no se puede hacer zoom, los modales no son accesibles, los formularios no tienen etiquetas asociadas, los botones de solo icono no tienen nombre y hay 443 tamaños de texto fijos de 8–11 px. El microcopy está íntegramente en inglés y sin sistema de traducción, y mezcla tonos.

He revisado el código de la interfaz principal (layout, navegación, lista de tareas, formularios, modales y CSS base) de forma estática. No he probado la app en vivo, así que los contrastes son estimaciones y conviene medirlos en el navegador. La guía de auditoría de la skill `sangar-studio` (`references/auditoria-ux-ui.md`) no está en disco, así que he seguido su método general: diagnóstico, priorización y solución con su porqué.

## 2. Hallazgos

### Prioridad alta

1. **La recompensa que se muestra no es la que se recibe.**
   - **Dónde:** `TaskList.jsx:104-105`, `TaskList.jsx:326`, `Missions.jsx:50`, `Missions.jsx:260` y `Questbook.jsx:87` muestran fijo "+20/+40 XP" y "+10/+20 G".
   - **Qué pasa de verdad:** el reducer (`taskReducer.js:190-195`) da `difficulty × 15` (o × 20 si es diaria) de XP, con multiplicadores, y `difficulty × 5` de oro. Es decir, una tarea normal da unos 15 XP y 5 G, y una difícil unos 45 XP y 15 G.
   - **Además:** en `TaskForm.jsx:110` la opción dice "Hard (x2 XP)", pero Hard vale 3 (`gameUtils.js:8`), así que multiplica por 3.
   - **Por qué importa:** son tres cifras distintas para lo mismo. Va contra la regla de oro de Taskoria y contra la heurística de Nielsen de "estado visible del sistema". Si el usuario ve prometido algo que no llega, deja de fiarse del juego entero.
   - **Solución:** una sola función `previewReward(task, character)` en `gameUtils` que usen tanto el reducer como la interfaz.

2. **No se puede hacer zoom.** `index.html:6` declara `maximum-scale=1.0, user-scalable=no`. Incumple WCAG 1.4.4 (cambiar el tamaño del texto). Sumado al texto diminuto (punto 5), deja fuera a quien tiene baja visión.

3. **Los modales no son accesibles.** En `common/Modal.jsx:42-60` no hay `role="dialog"`, ni `aria-modal`, ni `aria-labelledby`. Tampoco se encierra el foco dentro del modal ni se devuelve al botón que lo abrió. En todo `src/components` no aparece ni un `role="dialog"`. Un usuario de teclado o de lector de pantalla sigue navegando por lo que hay detrás. Incumple WCAG 2.4.3 y 4.1.2.

4. **Controles sin nombre accesible o que no son botones** (WCAG 4.1.2 y 2.1.1):
   - **Navegación móvil:** la etiqueta de cada pestaña solo se pinta cuando está activa (`BottomNav.jsx:39-50`). Las inactivas son iconos sin nombre y sin `aria-current`.
   - **Botón central de crear:** no tiene nombre. El texto "Add Quest" está fuera del botón (`BottomNav.jsx:83-92`) y usa el mismo icono `checkSquare` que la pestaña "Quests", así que crear y ver se confunden.
   - **Campana y mensajes:** son `<div onClick>` (`Layout_v2.jsx:186` y `Layout_v2.jsx:220`). No se pueden abrir con el teclado y no tienen nombre.
   - **Otros botones de solo icono:** el menú (`Layout_v2.jsx:240-245`), el cierre "✕" del formulario (`TaskForm.jsx:70-72`) y el "+" de hábito (`TaskList.jsx:400-409`).
   - **Cifra global:** en todo `components/` solo hay 16 `aria-label`.

5. **Texto demasiado pequeño y con poco contraste.**
   - Hay **443** tamaños fijos `text-[Npx]` en 53 archivos. Ejemplos: 8 px en el HUD (`Layout_v2.jsx:138`, `Layout_v2.jsx:144`, `Layout_v2.jsx:198`) y 9–10 px en la información clave de cada tarea: dificultad, XP, fecha y "Assigned by" (`TaskList.jsx:69-116`).
   - Los textos secundarios usan `text-gray-500` (#6b7280) sobre #1c1622 (`TaskList.jsx:258`, `TaskList.jsx:353`, `TaskList.jsx:321`), lo que da un contraste estimado de unos 3,6:1. No llega al 4,5:1 que pide WCAG 1.4.3.
   - **Por qué importa:** el producto se presenta como "ADHD-friendly" (`index.html:10`). Si la información de recompensa, que es lo que motiva, es la más difícil de leer, la jerarquía está al revés.

### Prioridad media

6. **Las etiquetas de los formularios no están asociadas a sus campos.** Hay 66 `<label>` y ningún `htmlFor`. Por ejemplo, en `TaskForm.jsx:78` y `TaskForm.jsx:92-146` se pierde el nombre del campo en el lector de pantalla y el clic sobre la etiqueta no hace nada.
   - Los `<select>` quitan la flecha nativa (`appearance-none`) sin poner otra (`TaskForm.jsx:96` y `TaskForm.jsx:107`), así que no parecen desplegables.
   - Varios campos quitan el contorno de foco (`outline-none`) y solo cambian un poco el color del borde (`TaskForm.jsx:96`), lo que deja un foco casi invisible.

7. **Completar una tarea es irreversible y va sin confirmación.** Un solo toque en una casilla de 20×20 px (`TaskList.jsx:44-51`) completa la tarea, tira el d20 y da la recompensa. No se puede deshacer; no existe ninguna acción de deshacer para tareas.
   - En móvil, un toque accidental da una recompensa no ganada (regla de oro de nuevo) y el usuario no puede corregirlo.
   - Además, 20 px está por debajo del tamaño de toque recomendado de 44 px (WCAG 2.5.5, criterio AAA), así que el toque accidental es probable.
   - **Solución:** un aviso de "Deshacer" durante unos 5 s antes de consolidar la recompensa, y un área de toque mayor.

8. **Las acciones de cada fila solo aparecen al pasar el ratón en escritorio.** Iniciar, editar y borrar usan `md:opacity-0 md:group-hover:opacity-100` (`TaskList.jsx:72` y `TaskList.jsx:381`). Con teclado no aparecen, porque falta `focus-within`. Y solo tienen `title`, que no sirve como nombre accesible.

9. **El cierre de sesión es confuso.**
   - "SWITCH HERO" ejecuta `onLogout` (`Layout_v2.jsx:296`).
   - "Logout Domain" pide una confirmación ("SURE TO QUIT?") que solo hace `window.location.reload()` (`Layout_v2.jsx:307`).
   - La confirmación desaparece con `onMouseLeave` (`Layout_v2.jsx:309`), lo que no funciona con teclado ni en táctil.
   - **Por qué importa:** el usuario no sabe qué acción cierra de verdad la sesión.

10. **Idioma e internacionalización.** La etiqueta es `lang="en"` (`index.html:2`) y todo el texto está fijo en inglés. No hay sistema de traducción, y el dominio es `.es` con `es_ES` como idioma alternativo (`index.html:29`).
    - El microcopy mezcla tonos: épico ("Strike from the Book?"), técnico ("Super-User Admin", `Layout_v2.jsx:273`; "Logout Domain", `Layout_v2.jsx:321`) y mayúsculas gritadas ("NEW QUEST", "SURE TO QUIT?").
    - El botón repite la misma cadena en las dos ramas (`TaskList.jsx:248`: `isSidebar ? 'NEW QUEST' : 'NEW QUEST'`).

11. **Consentimiento de cookies.** Google Tag Manager se carga siempre (`index.html:85-89`). Si el usuario rechaza, solo se guarda la preferencia en `localStorage` (`CookieBanner.jsx:23`) y nada lo bloquea. Es un riesgo RGPD que además socava la confianza.

### Prioridad baja

12. **Colores de marca sin fuente única.** El sistema de diseño está duplicado entre `tailwind.config.js` y las variables de `index.css:9-24`, y hay colores fijos dispersos por el código. Por ejemplo, `#fbbf24` o `rgba(251,191,36,…)` (`BottomNav.jsx:88`, `Layout_v2.jsx:148`), que no coinciden con el dorado de marca `#fddf8c`. El dorado de marca debería salir de un solo token.

13. **La sombra de `.glass-btn` sale del color del texto.** Al pasar el ratón hace `box-shadow: 0 0 15px currentColor` (`index.css`, `.glass-btn:hover`), y se aplica incluso a filas enteras de hábitos que no son botones (`TaskList.jsx:364`). El resultado es un brillo excesivo y la fila parece un botón cuando no lo es.

14. **El estado de sincronización es invisible para lector de pantalla.** Los iconos de nube usan `title` sobre SVG de lucide (`Layout_v2.jsx:170-181`), que no se anuncia. Falta una región `aria-live` que avise de "Guardado" o "Sin conexión".

15. **Los contadores de notificaciones parpadean sin parar.** Usan `animate-ping` de forma continua (`Layout_v2.jsx:197` y `Layout_v2.jsx:231`). En un producto pensado para personas con TDAH, un estímulo que nunca se detiene compite con el foco. Mejor un solo pulso al llegar la notificación.

## 3. Próximos pasos recomendados
- [ ] Crear `previewReward()` en `gameUtils` y usarlo en `TaskList`, `Missions`, `Questbook` y `TaskForm`, con "Hard" mostrando ×3 en vez de ×2, para que lo que se ve coincida con lo que se recibe.
- [ ] Quitar `maximum-scale=1.0, user-scalable=no` de `index.html:6`.
- [ ] Dar a `Modal.jsx` `role="dialog"`, `aria-modal`, `aria-labelledby`, foco encerrado dentro y foco devuelto al cerrar.
- [ ] Poner `aria-label` a los botones de solo icono, convertir la campana y los mensajes en `<button>`, añadir `aria-current` en la navegación y usar etiquetas visibles o accesibles en todas las pestañas.
- [ ] Definir una escala tipográfica mínima de 12 px en la app, sustituir `text-gray-500` por un token con contraste de al menos 4,5:1 y empezar por `TaskList` y `Layout_v2`.
- [ ] Añadir "Deshacer" al completar tareas y ampliar la casilla a 44 px de área táctil; asociar las etiquetas con `htmlFor`/`id`.
- [ ] Decidir la estrategia de idioma (añadir traducción al español), unificar el tono del microcopy y cargar GTM solo tras el consentimiento.

No he tocado ningún archivo. Solo he leído código.
