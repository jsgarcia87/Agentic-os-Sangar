import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from './config.js';
import { readJson, writeJson } from './store.js';
import { crew } from './guardian.js';

// Agentes del Agentic OS (dev, taskoria, writer…) como OVNIs.
// · Quiénes son: .claude/agents/*.md del repo del OS (montado en solo lectura).
// · Qué hacen: el Agentic OS del Mac envía su data/agents-status.json a POST /api/agents cada vez que
//   un agente empieza o termina (scripts/homeport-relay.mjs). Homeport solo lo muestra: no ejecuta nada.

const FILE = 'agents.json';
const STALE_MS = 45 * 60000; // un "trabajando" sin noticias en 45 min se da por terminado
let state = null;

async function load() {
  state ??= await readJson(FILE, { agents: {}, receivedAt: null });
  return state;
}

const clip = (v, n) => (v == null ? null : String(v).slice(0, n));

export async function receiveAgents(body) {
  await load();
  const incoming = body?.agents && typeof body.agents === 'object' ? body.agents : {};
  const agents = {};
  for (const [name, a] of Object.entries(incoming).slice(0, 20)) {
    if (!/^[\w-]{1,40}$/.test(name) || typeof a !== 'object') continue;
    agents[name] = {
      status: a.status === 'working' ? 'working' : 'idle',
      project: clip(a.project, 60),
      lastProject: clip(a.lastProject, 60),
      task: clip(a.task, 200),
      lastTask: clip(a.lastTask, 200),
      mode: a.mode === 'work' ? 'work' : a.status === 'working' ? 'inspect' : null,
      area: clip(a.area, 60),
      updatedAt: clip(a.updatedAt, 40),
    };
  }
  state = { agents, receivedAt: Date.now() };
  await writeJson(FILE, state);
  return { ok: true, agents: Object.keys(agents).length };
}

async function definitions() {
  const dir = join(config.osDir, '.claude', 'agents');
  const out = [];
  for (const f of (await readdir(dir).catch(() => [])).filter((x) => x.endsWith('.md'))) {
    const text = await readFile(join(dir, f), 'utf8').catch(() => '');
    const description = text.match(/^description:\s*(.+)$/m)?.[1]?.trim() ?? '';
    out.push({ id: f.replace(/\.md$/, ''), description: description.split('. ')[0].slice(0, 140) });
  }
  return out;
}

async function projectsOfOs() {
  const dir = join(config.osDataDir, 'projects');
  const out = [];
  for (const f of (await readdir(dir).catch(() => [])).filter((x) => x.endsWith('.md'))) {
    const text = await readFile(join(dir, f), 'utf8').catch(() => '');
    out.push({ id: f.replace(/\.md$/, ''), title: text.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? f.replace(/\.md$/, '') });
  }
  return out;
}

// En demo, los agentes salen y vuelven solos para que se vea el movimiento.
function demoAgents(defs) {
  const slot = Math.floor(Date.now() / 45000);
  const plan = [
    { dev: ['working', 'taskoria', 'inspect', 'Revisar el endpoint de recompensas'], writer: ['working', 'sangar-studio', 'work', 'Post: auditorías UX con IA'] },
    { dev: ['working', 'eonara', 'work', 'Arreglar el login'], taskoria: ['working', 'taskoria', 'work', 'Nueva mazmorra del Keep'] },
    { writer: ['working', 'habitmon', 'inspect', 'Revisar textos del onboarding'] },
  ][slot % 3];
  const agents = {};
  for (const d of defs) {
    const p = plan[d.id];
    agents[d.id] = p
      ? { status: p[0], project: p[1], mode: p[2], task: p[3], updatedAt: new Date(slot * 45000).toISOString() }
      : { status: 'idle', project: null, updatedAt: new Date().toISOString() };
  }
  return agents;
}

export async function listAgents() {
  await load();
  const [defs, projects] = await Promise.all([definitions(), projectsOfOs()]);
  const live = config.demo && !state.receivedAt ? demoAgents(defs) : state.agents;
  const names = [...new Set([...defs.map((d) => d.id), ...Object.keys(live)])];
  const now = Date.now();
  const agents = names.map((id) => {
    const s = live[id] ?? { status: 'idle' };
    const stale = s.status === 'working' && s.updatedAt && now - Date.parse(s.updatedAt) > STALE_MS;
    const working = s.status === 'working' && !stale;
    return {
      id,
      description: defs.find((d) => d.id === id)?.description ?? '',
      status: working ? 'working' : 'idle',
      project: working ? s.project : null,
      task: working ? s.task : null,
      mode: working ? s.mode ?? 'inspect' : null,
      area: working ? s.area : null,
      lastProject: s.lastProject ?? null,
      lastTask: s.lastTask ?? null,
      since: s.updatedAt ?? null,
    };
  });
  // Los del servidor (vigía, médico, mecánico) van detrás: viven aquí y no dependen del Mac.
  const own = crew();
  const ids = new Set(own.map((a) => a.id));
  return { agents: [...agents.filter((a) => !ids.has(a.id)), ...own], projects, connected: Boolean(state.receivedAt), receivedAt: state.receivedAt, demo: config.demo && !state.receivedAt };
}
