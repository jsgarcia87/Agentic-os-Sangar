# Auditoría UX/UI · eonara

- **Agente**: dev
- **Fecha**: 2026-09-25T20:00:54.248Z

---

# Auditoría UX/UI — Eonara

## Resumen
El simulador cósmico tiene una identidad visual sólida (estética "sci-fi HUD"), pero el análisis del código revela que el propio **panel de accesibilidad no cumple lo que promete**: un error de sintaxis CSS anula tanto el toggle "Reducir movimiento" como el `prefers-reduced-motion` del sistema. A eso se suma un **patrón sistémico de controles icon-only sin nombre ni estado accesible** (HUD del observatorio, navegación superior, interruptores de accesibilidad), que afecta justo a las zonas más usadas de la app. También hay contraste insuficiente en textos secundarios, indicadores de foco débiles y algunos desajustes de microcopy/marca. Nada de esto es grave a nivel de arquitectura, pero sí compromete la promesa "diseño para todos" que la propia interfaz declara.

## Hallazgos

### Prioridad alta
1. **El toggle "Reducir movimiento" no funciona por un error de sintaxis CSS** — `src/styles/index.css:224-231`. La regla mezcla un selector con una `@media` dentro de la misma lista de selectores:
   ```css
   body.a11y-reduce-motion *,
   @media (prefers-reduced-motion: reduce) { ... }
   ```
   Esto es CSS inválido: el navegador descarta toda la regla. Consecuencia doble: (a) el interruptor "Reducir Movimiento / Cinematismo" del `AccessibilityController.tsx:133-152` no tiene ningún efecto real, y (b) la app tampoco respeta la preferencia `prefers-reduced-motion` del sistema operativo. Contradice directamente el propio pie del panel, que afirma "Accesible por teclado y lectores de pantalla" (`AccessibilityController.tsx:159`). Riesgo real para personas con trastornos vestibulares (WCAG 2.3.3).

2. **Controles icon-only sin nombre accesible ni estado expuesto (patrón repetido, WCAG 4.1.2)**:
   - `src/components/ObservatoryHUD.tsx:221-237` (`ToolbarButton`): toda la barra inferior del observatorio (constelaciones, cuadrículas, modo noche, pantalla completa…) usa solo `title`, sin `aria-label` ni `aria-pressed`, pese a ser botones de estado on/off.
   - `src/components/TopNavigation.tsx:174-180, 184-194, 222-236`: botón de silencio, "Centro de Mando" y menú hamburguesa solo llevan `title`; el desplegable tampoco expone `aria-expanded`/`aria-haspopup`.
   - `src/components/AccessibilityController.tsx:75-87, 139-151`: los interruptores "Alto Contraste" y "Reducir Movimiento" tienen `aria-label` pero no `aria-pressed` → un lector de pantalla no anuncia si están activados.
   - `src/components/FeedbackModal.tsx:46`: botón de cerrar (X) sin `aria-label` ni texto — carece por completo de nombre accesible.
   Efecto conjunto: un usuario de lector de pantalla no puede identificar el propósito ni el estado de la mayoría de mandos de la interfaz principal.

3. **Funciones "en desarrollo" indistinguibles de las reales** — `src/components/ObservatoryHUD.tsx:172-173`. Los botones "Etiquetas" y "Arte" tienen idéntico estilo interactivo (mismo hover, mismo estado "activo") que el resto; la única pista de que no hacen nada es el texto "(En desarrollo)" dentro del `title`, que no se ve en pantallas táctiles ni con teclado. El usuario cree haber activado algo que no ocurre.

### Prioridad media
4. **Contraste insuficiente en texto secundario, patrón repetido**. `--foreground-muted: rgba(255,255,255,0.30)` (`src/styles/index.css:54`) y clases como `text-white/20|30|40` o `text-[rgba(237,233,228,0.4|0.5)]` aparecen en 10+ archivos (login, registro, landing, gamificación…) sobre fondos casi negros (`#030303`, `rgba(8,8,12,0.98)`). Blanco al 30-40% de opacidad sobre ese fondo ronda 2.5:1–3.5:1, por debajo del 4.5:1 que exige WCAG 2.1 AA para texto normal. Ejemplos: `src/pages/LoginPage.tsx:82` (texto explicativo `text-white/40`), `src/components/GamificationModal.tsx:129` (descripciones de hitos bloqueados a 10px con opacidad 0.4).

5. **Indicador de foco de teclado débil** en los formularios de acceso: `focus:outline-none` sustituido por un simple cambio de color de borde de 1px (`focus:border-accent`/`focus:border-primary`) — `src/pages/LoginPage.tsx:106,125`, `src/pages/RegisterPage.tsx:96,113,125,137`. Insuficiente contraste/grosor para cumplir con un foco claramente visible (WCAG 2.4.7).

6. **Mensajes de error y éxito no anunciados a lectores de pantalla**: el bloque de error de login (`src/pages/LoginPage.tsx:89-93`) y la confirmación de envío del feedback, que además se autocierra a los 2.5s sin control del usuario (`src/components/FeedbackModal.tsx:61-68`), no usan `role="alert"` ni `aria-live`. Un usuario de lector de pantalla no se entera de si el login falló o el feedback se envió.

7. **Inconsistencia de marca en microcopy**: los placeholders de email siguen usando el dominio antiguo "explorador@cosmos.edu" (`src/pages/LoginPage.tsx:107`, `src/pages/RegisterPage.tsx:126`) mientras el resto de la interfaz ya usa la marca "Eonara" (`src/components/TopNavigation.tsx:65`, `src/pages/LoginPage.tsx:65`). Coincide con lo que ya señala la ficha del proyecto sobre el README pendiente de actualizar.

### Prioridad baja
8. **Registro tonal desajustado**: `src/components/FeedbackModal.tsx:67` — "El equipo técnico ha recibido tu telemetría." usa jerga técnica en un mensaje de agradecimiento simple, rompe la cercanía esperada en un mensaje de confirmación.
9. **Etiqueta engañosa**: el botón "Buscador" del observatorio (`src/components/ObservatoryHUD.tsx:122-130`) abre un listado completo del catálogo Messier sin ningún campo de texto para filtrar; la etiqueta promete búsqueda pero el comportamiento es el de un selector/lista.

## Próximos pasos recomendados
- [ ] Corregir el selector CSS roto en `src/styles/index.css:224-231` para que "Reducir movimiento" y `prefers-reduced-motion` funcionen de verdad.
- [ ] Añadir `aria-label` + `aria-pressed`/`aria-expanded` a los botones icon-only del HUD y la navegación (ObservatoryHUD, TopNavigation, AccessibilityController, FeedbackModal).
- [ ] Marcar visualmente como deshabilitadas/"Próximamente" las funciones en desarrollo del Observatorio, en vez de dejarlas clicables como si funcionaran.
- [ ] Subir el contraste de los textos secundarios (opacidades ≤40% sobre fondo casi negro) hasta el mínimo 4.5:1 de WCAG AA.
- [ ] Sustituir `focus:outline-none` por un anillo de foco visible y con contraste suficiente en los formularios de acceso.
- [ ] Anunciar errores y confirmaciones con `role="alert"`/`aria-live` en login y feedback.
- [ ] Unificar el dominio de ejemplo de los placeholders de email con la marca Eonara.
