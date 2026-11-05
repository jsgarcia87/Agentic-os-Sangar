---
description: Abre el panel visual del Agentic OS (vista 3D) dentro de la app de Claude
---

Abre el panel del Agentic OS:

1. Llama a `preview_start` con `name: "panel"` (definido en `.claude/launch.json`: arranca
   backend y frontend con `scripts/panel.mjs --no-open`).
2. Navega la pestaña que se abre a `http://localhost:5180/?view=os`.
3. Confirma en una línea que el panel está abierto y cuántos agentes están trabajando
   (léelo de `GET http://localhost:3001/api/os/state`).
