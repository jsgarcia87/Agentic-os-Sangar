import { Router } from 'express';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { MISSION_MODELS, MISSION_TYPES, listMissions, readReport, startMission } from '../os/missions.js';
import { getUsage } from '../os/usage.js';
import { getBudgetStatus, saveBudget } from '../os/budget.js';
import { createAgent, createProject, listRepoCandidates, readColors } from '../os/registry.js';
import { getWorkDiff, keepWork, startWork, undoWork, workableRepo } from '../os/work.js';
import { claim, lockBoard } from '../os/locks.js';
import { detectAreas, getAreas, saveAreas } from '../os/areas.js';

export const osRouter = Router();

// Un agente "working" sin noticias en este tiempo se da por terminado
// (p. ej. si la sesión se cerró antes de que saltara el hook SubagentStop).
const STALE_MS = 30 * 60 * 1000;

const readText = (path) => readFile(path, 'utf8').catch(() => null);

async function listMarkdown(dir) {
  const files = await readdir(dir).catch(() => []);
  return files.filter((f) => f.endsWith('.md')).sort();
}

// Devuelve el cuerpo de la primera sección "## <prefix>…" de un markdown.
function section(md, prefix) {
  const lines = md.split('\n');
  const start = lines.findIndex((l) => l.startsWith(`## ${prefix}`));
  if (start === -1) return '';
  const end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  return lines.slice(start + 1, end === -1 ? undefined : end).join('\n').trim();
}

// Tareas pendientes: "- [ ] algo" o "1. algo", uniendo las líneas de continuación.
function pendingItems(text) {
  const items = [];
  let open = false;
  for (const line of text.split('\n')) {
    const item = line.match(/^\s*(?:- \[ \]|\d+\.)\s+(.+)/)?.[1];
    if (item) {
      items.push(item.trim());
      open = true;
    } else if (open && /^\s+\S/.test(line)) {
      items[items.length - 1] += ` ${line.trim()}`;
    } else {
      open = false;
    }
  }
  return items;
}

function frontmatter(md) {
  const block = md.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
  return Object.fromEntries(
    block.split('\n').map((l) => l.match(/^(\w+):\s*(.*)$/)).filter(Boolean).map((m) => [m[1], m[2]]),
  );
}

async function loadAgents(root) {
  const dir = join(root, '.claude', 'agents');
  const status = JSON.parse((await readText(join(root, 'data', 'agents-status.json'))) || '{"agents":{}}');
  const now = Date.now();

  return Promise.all(
    (await listMarkdown(dir)).map(async (file) => {
      const meta = frontmatter((await readText(join(dir, file))) || '');
      const id = meta.name || file.slice(0, -3);
      const s = status.agents?.[id] ?? {};
      const stale = s.status === 'working' && now - Date.parse(s.updatedAt) > STALE_MS;
      return {
        id,
        description: meta.description || '',
        status: s.status === 'working' && !stale ? 'working' : 'idle',
        project: stale ? null : s.project ?? null,
        task: s.task ?? s.lastTask ?? null,
        mode: s.status === 'working' && !stale ? s.mode ?? 'inspect' : null, // 'work' = misión de trabajo
        area: s.status === 'working' && !stale ? s.area ?? null : null, // casa en la que está
        waitingOn: s.status === 'working' && !stale ? s.waitingOn ?? null : null, // { agent, file } si espera turno
        lastProject: s.lastProject ?? (stale ? s.project : null) ?? null,
        updatedAt: s.updatedAt ?? null,
      };
    }),
  );
}

async function loadProjects(root) {
  const dir = join(root, 'data', 'projects');
  return Promise.all(
    (await listMarkdown(dir)).map(async (file) => {
      const md = (await readText(join(dir, file))) || '';
      const statusText = section(md, 'Estado')
        .split('\n')
        .find((l) => l.trim())
        ?.replace(/^_([^_]*)_/, '$1') // "_Por completar._ …" → "Por completar. …"
        .trim();
      return {
        id: file.slice(0, -3),
        name: md.match(/^# (.+)$/m)?.[1]?.trim() || file.slice(0, -3),
        agent: md.match(/Agentes?[^`\n]*`([\w-]+)`/)?.[1] ?? null,
        status: statusText || null,
        nextSteps: pendingItems(section(md, 'Próximos pasos')),
      };
    }),
  );
}

async function loadLatestLog(root) {
  const dir = join(root, 'data', 'daily-logs');
  const files = await listMarkdown(dir);
  if (files.length === 0) return null;
  const file = files[files.length - 1];
  const md = (await readText(join(dir, file))) || '';
  return {
    date: file.slice(0, -3),
    sessions: section(md, 'Sesiones')
      .split('\n')
      .filter((l) => l.startsWith('- '))
      .map((l) => l.slice(2)),
    nextSteps: pendingItems(section(md, 'Siguientes pasos')),
  };
}

// GET /api/os/state — foto del Agentic OS para la vista 3D
osRouter.get('/state', asyncHandler(async (req, res) => {
  const root = config.agenticOsRoot;
  try {
    const [agents, projects, log, inbox] = await Promise.all([
      loadAgents(root),
      loadProjects(root),
      loadLatestLog(root),
      readText(join(root, 'data', 'inbox.md')),
    ]);
    // Colores asignados (data/colors.json): el frontend ya no los lleva escritos.
    const colors = await readColors();
    // Se puede trabajar (editar) en proyectos de un solo repo que no sean el propio OS. No hace falta
    // git: "Deshacer" usa las instantáneas del tablón.
    const workable = Object.fromEntries(await Promise.all(projects.map(async (p) => [p.id, Boolean(await workableRepo(p.id))])));
    const areas = Object.fromEntries(await Promise.all(projects.map(async (p) => [p.id, await getAreas(p.id)])));
    const locks = await lockBoard();
    res.json({
      agents: agents.map((a) => ({ ...a, color: colors.agents[a.id] ?? null })),
      projects: projects.map((p) => ({
        ...p,
        color: colors.projects[p.id]?.building ?? null,
        inChart: colors.chartOrder.includes(p.id),
        workable: workable[p.id] ?? false,
        areas: areas[p.id] ?? [],
      })),
      locks, // [{ missionId, agent, project, area, files }]: casas reservadas en el tablón
      log,
      inboxCount: pendingItems(inbox || '').length,
      missions: await listMissions(),
      missionTypes: Object.fromEntries(Object.entries(MISSION_TYPES).map(([id, t]) => [id, t.label])),
      missionModels: MISSION_MODELS,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}));

// POST /api/os/missions — manda un agente (OVNI) a un proyecto (edificio). Solo lectura.
// body: { agent, project, type: 'inspect' | 'code' | 'ux' | 'free', notes? }
osRouter.post('/missions', asyncHandler(async (req, res) => {
  const { agent, project, type, notes, model, area } = req.body ?? {};
  const status = await getBudgetStatus();
  if (status.exceeded && status.budget.blockMissions) {
    return res.status(429).json({ error: status.reason });
  }
  try {
    res.status(202).json(await startMission({ agent, project, type, model, area, notes: String(notes ?? '').slice(0, 2000) }));
  } catch (err) {
    if (!err.status) throw err;
    res.status(err.status).json({ error: err.message });
  }
}));

// GET /api/os/missions/:id/report — informe en markdown de una misión terminada
osRouter.get('/missions/:id/report', asyncHandler(async (req, res) => {
  const report = await readReport(req.params.id);
  if (report === null) return res.status(404).json({ error: 'Informe no encontrado' });
  res.type('text/markdown').send(report);
}));

// GET /api/os/usage?days=14 — consumo de tokens por día, proyecto y agente (transcripts locales)
osRouter.get('/usage', asyncHandler(async (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days) || 14, 1), 90);
  res.json(await getUsage(days));
}));

// GET /api/os/budget — límite propio de consumo y cuánto se ha gastado de él
osRouter.get('/budget', asyncHandler(async (req, res) => {
  res.json(await getBudgetStatus());
}));

// PUT /api/os/budget — body: { dailyTokens?, weeklyTokens?, blockMissions?, blockSessions? } (null = sin límite)
osRouter.put('/budget', asyncHandler(async (req, res) => {
  await saveBudget(req.body ?? {});
  res.json(await getBudgetStatus());
}));

// GET /api/os/registry/candidates — carpetas de ~/Github que aún no son proyecto del OS
osRouter.get('/registry/candidates', asyncHandler(async (req, res) => {
  res.json(await listRepoCandidates());
}));

// Altas: 400 = datos inválidos, 409 = ya existe. El mensaje se muestra tal cual en el panel.
const sendCreated = (create) =>
  asyncHandler(async (req, res) => {
    try {
      res.status(201).json(await create(req.body ?? {}));
    } catch (err) {
      if (!err.status) throw err;
      res.status(err.status).json({ error: err.message });
    }
  });

// POST /api/os/projects — body: { name, path, agent, description? }
osRouter.post('/projects', sendCreated(createProject));

// POST /api/os/agents — body: { name, role, triggers?, projects?: string[], model?: 'sonnet'|'opus'|'inherit', skills? }
osRouter.post('/agents', sendCreated(createAgent));

// ---- Misiones de trabajo: el agente edita la carpeta local, pasando por el tablón ----

const sendResult = (action) =>
  asyncHandler(async (req, res) => {
    try {
      res.json(await action(req));
    } catch (err) {
      if (!err.status) throw err;
      res.status(err.status).json({ error: err.message, ...(err.touched && { touched: err.touched }) });
    }
  });

// POST /api/os/work — body: { agent?, project?, area?, steps?, notes?, sourceMissionId?, model? }
// Desde un informe basta con sourceMissionId + steps; desde una casa, agent + project + area + notes.
osRouter.post('/work', asyncHandler(async (req, res, next) => {
  const status = await getBudgetStatus();
  if (status.exceeded && status.budget.blockMissions) return res.status(429).json({ error: status.reason });
  return sendResult((r) => startWork(r.body ?? {}))(req, res, next);
}));

// GET /api/os/work/:id/diff — archivos cambiados y diff completo
osRouter.get('/work/:id/diff', sendResult((r) => getWorkDiff(r.params.id)));

// POST /api/os/work/:id/keep — conserva los cambios (sin commit) y suelta las reservas. body: { doneSteps? }
osRouter.post('/work/:id/keep', sendResult((r) => keepWork(r.params.id, r.body ?? {})));

// POST /api/os/work/:id/undo — devuelve cada archivo a su estado previo. body: { force? }
osRouter.post('/work/:id/undo', sendResult((r) => undoWork(r.params.id, r.body ?? {})));

// ---- Tablón de reservas (lo usa el hook scripts/lock-guard.mjs de cada misión de trabajo) ----

// POST /api/os/locks/claim — body: { missionId, file } → { status: 'granted' | 'busy' | 'denied', reason? }
osRouter.post('/locks/claim', asyncHandler(async (req, res) => {
  res.json(await claim(req.body ?? {}));
}));

// ---- Casas de cada ciudad ----

// GET /api/os/areas/:project — casas (se detectan la primera vez)
osRouter.get('/areas/:project', sendResult((r) => getAreas(r.params.project)));

// PUT /api/os/areas/:project — body: { areas: [{ id?, label, icon, paths: string[] }] }
osRouter.put('/areas/:project', sendResult((r) => saveAreas(r.params.project, r.body?.areas)));

// POST /api/os/areas/:project/detect — propone casas de nuevo a partir de las carpetas (no guarda)
osRouter.post('/areas/:project/detect', sendResult((r) => detectAreas(r.params.project)));
