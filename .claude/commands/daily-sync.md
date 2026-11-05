---
description: Briefing diario de todos los proyectos de Sangar Studio
---

Genera el briefing de hoy:

1. Lee el último log de `data/daily-logs/` (sus "Siguientes pasos" y "Bloqueos").
2. Para cada ficha de `data/projects/`, resume en una línea el estado y el próximo paso.
   Si el repo del proyecto es git, mira `git -C <ruta> status --short` y el último commit.
3. Lee `data/inbox.md` y propone a qué proyecto o agente va cada entrada (no la muevas sin confirmación).
4. Presenta: **Prioridades de hoy (máx. 3)**, **Bloqueos**, **Inbox por triar**.
5. Crea `data/daily-logs/<YYYY-MM-DD>.md` desde `data/templates/daily-log.md` si no existe,
   y rellena la sección "Briefing". Si ya existe, añade el briefing al final; nunca borres nada.
