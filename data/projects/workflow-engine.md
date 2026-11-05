# Motor de workflows (estilo n8n)

> Ficha de proyecto del Agentic OS. Código en este mismo repo (`frontend/`, `backend/`).
> Agente principal: `dev`. Era el `CLAUDE.md` original del repo, movido aquí el 2026-09-25.
>
> ⚠️ **Hay dos copias (sync 2026-09-25):** `~/Github/workflow-automation-Sangar` (sin tocar
> desde el 2026-07-28) y este repo, que es igual más la vista 3D del Agentic OS. Ninguna está bajo git.
> Hay que decidir cuál es la buena.

## Qué es esto
Motor de automatización de workflows propio, estilo n8n. Editor visual drag-and-drop
de nodos (React Flow) + motor de ejecución en backend (Node + BullMQ + Postgres).

Construido para Sangar Studio: uso interno (automatizar leads, tareas de TaSkoria,
publicación de blog), con visión de convertirlo en producto más adelante.

## Estado actual (scaffold inicial)
Esto es un esqueleto funcional mínimo, NO un producto terminado. Ya existe:

- Estructura de monorepo (`frontend/`, `backend/`) con npm workspaces.
- Backend: Express + rutas CRUD de workflows + motor de ejecución que recorre el
  grafo de nodos respetando condiciones IF (ramas `true`/`false`) + cola BullMQ/Redis
  para ejecutar de forma asíncrona + Postgres para persistir workflows y ejecuciones.
- 5 nodos de ejemplo implementados en `backend/src/nodes/`: webhook trigger, HTTP
  request, condición IF, Notion (mock), Slack (mock).
- Frontend: React + Vite + Tailwind + React Flow, con el mismo lenguaje visual que
  el mockup HTML de referencia (paleta oscura, colores por categoría de nodo).
- `docker-compose.yml` con Postgres + Redis para desarrollo local.

Lo que NO existe todavía (deliberadamente, para no sobre-construir sin validar):
- Integraciones reales (Notion/Slack están mockeadas — devuelven datos falsos,
  marcadas con `// TODO: integración real`).
- Autenticación / multi-usuario.
- Drag-and-drop real desde la sidebar al canvas (la paleta está pintada pero sin
  lógica de drop todavía — es el siguiente paso lógico del frontend).
- Editor de conexiones nuevas en el canvas (crear/eliminar edges a mano).
- Guardado incremental / autosave (por ahora, botón "Guardar" explícito).
- Zoom / pan / minimap en el canvas.
- Tests.

## Decisiones de arquitectura ya tomadas (no las reabras sin razón)
- **Node.js, no PHP**, para el backend de este proyecto específicamente. Motivo:
  necesita procesos long-running (workers de cola, webhooks activos) que encajan mal
  en request/response de PHP en shared hosting. El resto del stack de Sangar Studio
  (Facturación Sangar) sigue en PHP/Slim — eso no cambia, es un proyecto aparte.
- **Definición de workflow como JSON** guardado en una columna `jsonb` de Postgres:
  `{ nodes: [{id, type, position, data}], edges: [{id, source, sourceHandle, target}] }`.
  Mismo formato conceptual que exporta n8n, para poder migrar/importar en el futuro.
- **Node registry pattern**: cada tipo de nodo es un módulo con `{ type, category,
  execute(params, input, context) }`. Añadir un nodo nuevo = crear un archivo en
  `backend/src/nodes/` + registrarlo en `nodeRegistry.js`. No hay lógica de nodos
  hardcodeada en el motor de ejecución.
- **Rama condicional (IF)**: el motor solo sigue la edge cuyo `sourceHandle` coincide
  con el resultado booleano (`'true'` o `'false'`) que devuelve el nodo IF.
- **Paleta de color por categoría** (definida en `frontend/tailwind.config.js` y
  espejada en `backend`... no, el backend no necesita colores — solo el frontend):
  trigger=verde, logic=ámbar, action=azul, data=terracota (guiño al acento editorial
  de Sangar Studio, sin mezclar con la identidad de marca B/N).

## Convenciones
- Español para nombres de workflows/nodos visibles al usuario final; inglés para
  código, variables, nombres de archivo.
- Cada nodo backend exporta también `label`, `category` y `defaultData` para que el
  frontend pueda pintar la paleta sin duplicar esa información — ver
  `backend/src/engine/nodeRegistry.js` y cómo `frontend/src/nodeDefinitions/registry.js`
  la refleja (por ahora a mano; sería mejor exponerla vía un endpoint
  `GET /api/node-types` — pendiente).

## Próximos pasos sugeridos (en orden)
1. Endpoint `GET /api/node-types` que sirva el registro desde el backend, para que
   el frontend deje de tener una copia manual.
2. Drag-and-drop real: arrastrar de la sidebar y soltar en el canvas crea el nodo
   con `defaultData` del registro.
3. Crear/borrar edges a mano en el canvas (React Flow ya lo soporta con `onConnect`,
   falta conectarlo a `PUT /api/workflows/:id`).
4. Integración real de al menos un nodo (Notion es buen candidato — ya se usa en
   el workspace de Sangar Studio, credenciales vía Application/Integration token).
5. Vista de "ejecuciones" (historial, estado, payload de entrada/salida por nodo) —
   la tabla `executions` ya existe, falta la UI.

## Ideación y visión futura
- **[Módulo de automatización social + Modo OVNIs](file:///Users/sangar/Github/workflow-automation-Sangar/docs/ideacion-modulo-social-ovnis.md)** (`docs/ideacion-modulo-social-ovnis.md`): Documento de trabajo para futuras fases. Contiene el concepto de "Brand Kit" como objeto de datos de primera clase, nuevos tipos de nodo (`ai` para copy con contexto de marca, nodos de aprobación humana con pausa indeterminada, publicación por red y métricas post-publicación), y la propuesta conceptual y técnica para el "Modo OVNIs" (capa visual ambiental en 3D/Three.js sincronizada con la ejecución de nodos e integraciones en tiempo real).


## Cómo levantar el proyecto
```bash
docker-compose up -d          # Postgres + Redis
npm install                   # instala frontend y backend (workspaces)
npm run db:migrate --workspace=backend
npm run dev --workspace=backend    # http://localhost:3001
npm run dev --workspace=frontend   # http://localhost:5173
```

Ver `README.md` para más detalle.
