# Montar el Agentic OS dentro del repo del motor de workflows

- **Fecha**: 2026-09-25
- **Proyecto**: sistema
- **Estado**: aceptada

## Contexto
Se instaló la skill `agentic-os`. El repo `Agentic-os-Sangar` contenía (y contiene)
el código del motor de workflows estilo n8n, y su `CLAUDE.md` era el contexto técnico de ese motor.

## Opciones consideradas
1. OS dentro de este repo; el contexto del motor pasa a `data/projects/workflow-engine.md`.
2. OS en un repo aparte, separado del motor.
3. Solo añadir comandos sueltos sin kernel.

## Decisión
Opción 1, con tres agentes: `dev`, `taskoria` y `writer`.

## Por qué
Decisión de Jesús. Un único punto de entrada para gestionar todos los proyectos
(Taskoria, Eonara, Sangar Studio, Facturación y el motor).

## Consecuencias
- `CLAUDE.md` ahora es el kernel; el contexto técnico del motor está en su ficha.
- Los agentes son subagentes nativos de Claude Code (`.claude/agents/`), no ficheros
  `agents/` cargados a mano: tienen contexto propio y se invocan con la herramienta Agent.
- Si el motor crece, se puede sacar a su propio repo sin tocar el OS.
