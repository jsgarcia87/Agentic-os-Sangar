---
description: Registra una decisión en formato ADR
argument-hint: <tema>
---

Registra una decisión sobre: $ARGUMENTS

1. Si falta alguno de estos datos en la conversación, pregunta: contexto, opciones
   consideradas, opción elegida y el porqué.
2. Crea `data/decisions/<YYYY-MM-DD>-<slug>.md` a partir de `data/templates/decision.md`.
3. Si afecta a un proyecto, añade un enlace en la sección "Decisiones" de su ficha
   en `data/projects/`.
4. Añade una línea a la sección "Decisiones" del log de hoy.
