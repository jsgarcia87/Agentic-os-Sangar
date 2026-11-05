---
description: Añade un agente nuevo al Agentic OS (archivo del agente, kernel, OVNI en el panel)
argument-hint: [nombre y rol]
---

Da de alta un agente en el Agentic OS. Pista del usuario: $ARGUMENTS

1. Reúne, proponiendo valores por defecto razonables y preguntando solo lo que falte:
   nombre (una palabra en minúsculas), rol, palabras que lo activan, proyectos a su cargo
   (ids de `data/projects/`), modelo por defecto (`sonnet` salvo que necesite razonar a fondo)
   y skills que debe usar (mira las disponibles en esta sesión).
2. Comprueba que no solapa con un agente existente en la tabla de `CLAUDE.md`; si solapa, dilo.
3. Ejecuta `node scripts/os-new.mjs agent '<json>'` con
   `{ name, role, triggers, projects, model, skills }`.
4. Enseña el archivo creado en `.claude/agents/<id>.md` y recuerda que en el chat estará
   disponible al abrir una sesión nueva (en el panel ya aparece como OVNI).
