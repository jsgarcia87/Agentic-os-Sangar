---
description: Añade un proyecto nuevo al Agentic OS (ficha, kernel, edificio en el panel)
argument-hint: [nombre o carpeta]
---

Da de alta un proyecto en el Agentic OS. Pista del usuario: $ARGUMENTS

1. Ejecuta `node scripts/os-new.mjs candidates` y, si la pista no deja claro el repo, enseña
   los candidatos (nombre, si tiene git, resumen) y pregunta cuál.
2. Confirma con Jesús, en un solo mensaje: nombre visible, ruta y agente principal
   (los agentes están en `.claude/agents/`). Propón valores razonables para no hacer preguntas de más.
3. Ejecuta `node scripts/os-new.mjs project '<json>'` con `{ name, path, agent, description? }`.
4. Resume lo creado: ficha `data/projects/<id>.md`, fila en `CLAUDE.md`, color del edificio
   y si tiene hueco propio en la gráfica de consumo o cuenta dentro de "Otros". Si el repo
   no está bajo git, dilo.
