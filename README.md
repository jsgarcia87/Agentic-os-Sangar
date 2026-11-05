# Workflow Automation (propio, estilo n8n)

Motor de automatización de workflows con editor visual drag-and-drop, construido
para uso interno de Sangar Studio con visión de evolucionar a producto.

> Si vas a continuar este proyecto con Claude Code, lee primero **`CLAUDE.md`** —
> tiene el contexto, las decisiones de arquitectura ya tomadas y los próximos pasos.

## Arquitectura

```
frontend/   React + Vite + Tailwind + React Flow  → editor visual de nodos
backend/    Node + Express + BullMQ + Postgres    → API + motor de ejecución
```

- Un **workflow** es un grafo de nodos guardado como JSON (`{ nodes, edges }`) en
  Postgres.
- Cada **nodo** es un módulo autocontenido (`backend/src/nodes/*.js`) con su propia
  lógica de ejecución — añadir nodos nuevos no toca el motor.
- La **ejecución** se encola en BullMQ/Redis y corre de forma asíncrona; el resultado
  y el estado se guardan en la tabla `executions`.
- El **frontend** es solo el editor visual: crea/edita la definición del workflow y
  llama a la API para guardar o disparar ejecuciones manuales.

## Requisitos

- Node.js 20+
- Docker (para Postgres + Redis en local)

## Puesta en marcha

```bash
# 1. Levantar Postgres + Redis
docker-compose up -d

# 2. Instalar dependencias (frontend + backend)
npm install

# 3. Copiar variables de entorno
cp backend/.env.example backend/.env

# 4. Crear las tablas
npm run db:migrate --workspace=backend

# 5. Arrancar backend (puerto 3001) y frontend (puerto 5180) en dos terminales
npm run dev --workspace=backend
npm run dev --workspace=frontend
```

Abre `http://localhost:5180`.

## Estructura de carpetas

```
backend/
  src/
    index.js              punto de entrada del servidor
    config.js              variables de entorno centralizadas
    db/
      client.js            conexión a Postgres (pg)
      schema.sql            definición de tablas
    engine/
      nodeRegistry.js       registro central de tipos de nodo
      executor.js           motor: recorre el grafo y ejecuta cada nodo
      queue.js               cola BullMQ + worker
    nodes/
      webhookTrigger.js
      httpRequest.js
      ifCondition.js
      notionAction.js        (mock — pendiente integración real)
      slackAction.js          (mock — pendiente integración real)
    routes/
      workflows.js           CRUD de workflows
      executions.js          consultar estado/resultado de ejecuciones
      webhooks.js             endpoint público que dispara un workflow

frontend/
  src/
    App.jsx
    main.jsx
    components/
      Topbar.jsx
      Sidebar.jsx
      Inspector.jsx
      Canvas.jsx
      nodes/BaseNode.jsx      nodo custom de React Flow, mismo look que el mockup
    nodeDefinitions/
      registry.js             paleta de nodos disponibles (espejo del backend)
    lib/
      api.js                  cliente fetch hacia el backend
```

## Nodo de referencia visual

El mockup interactivo (`workflow-editor-mockup.html`, entregado antes de este
scaffold) define el lenguaje visual: paleta oscura, un color por categoría de nodo
(disparador/lógica/acción/datos), y el pulso animado sobre las conexiones al
ejecutar. `tailwind.config.js` ya trae esos colores como tokens (`bg-canvas`,
`trigger`, `logic`, `action`, `data`) para mantener consistencia.

## Estado

Scaffold inicial funcional, no producto terminado. Ver "Próximos pasos" en
`CLAUDE.md`.

Para consultar ideas y conceptos en exploración para fases futuras (módulo de publicación en redes sociales con Brand Kit y Modo OVNIs 3D), ver **`docs/ideacion-modulo-social-ovnis.md`**.

