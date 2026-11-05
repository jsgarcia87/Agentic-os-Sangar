import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { config } from '../config.js';
import { listMissions, projectPaths } from './missions.js';
import { chartSeries } from './registry.js';

// Consumo de Claude Code a partir de los transcripts locales (~/.claude/projects/**/*.jsonl).
// Cada respuesta del asistente trae `message.usage` y `message.model`; se suma por día,
// proyecto, agente y modelo.
//
// "Tokens nuevos" = input + escritura de caché + output: el trabajo real de cada respuesta.
// Las lecturas de caché se cuentan aparte porque multiplican la cifra sin ser trabajo nuevo.

const TRANSCRIPTS_DIR = process.env.CLAUDE_PROJECTS_DIR || join(homedir(), '.claude', 'projects');
const fileCache = new Map(); // path → { mtimeMs, size, buckets }

async function walkJsonl(dir, minMtimeMs, out = []) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walkJsonl(path, minMtimeMs, out);
    else if (entry.name.endsWith('.jsonl')) {
      const info = await stat(path).catch(() => null);
      if (info && info.mtimeMs >= minMtimeMs) out.push({ path, info });
    }
  }
  return out;
}

// Los transcripts de subagentes viven en <sesión>/subagents/agent-*.jsonl con un .meta.json al lado.
async function subagentType(path) {
  if (!path.includes(`${join('subagents', 'agent-')}`)) return null;
  try {
    return JSON.parse(await readFile(path.replace(/\.jsonl$/, '.meta.json'), 'utf8')).agentType ?? 'subagente';
  } catch {
    return 'subagente';
  }
}

const localDay = (ts) => new Date(ts).toLocaleDateString('sv-SE'); // YYYY-MM-DD en hora local

// "claude-opus-4-6" → { family: 'opus', label: 'Opus 4.6' }. Lo que no encaje va a "otros".
const FAMILIES = ['opus', 'sonnet', 'haiku', 'fable'];
function describeModel(model) {
  const m = /^claude-([a-z]+)-(\d+(?:-\d+)?)/.exec(model ?? '');
  if (!m || !FAMILIES.includes(m[1])) return { family: 'otros', label: model || 'desconocido' };
  const name = m[1][0].toUpperCase() + m[1].slice(1);
  return { family: m[1], label: `${name} ${m[2].replace('-', '.')}` };
}

// Agrega un transcript en cubetas { day|cwd|sessionId|agentType|model → tokens }. Se cachea por mtime+size.
async function parseFile({ path, info }) {
  const cached = fileCache.get(path);
  if (cached && cached.mtimeMs === info.mtimeMs && cached.size === info.size) return cached.buckets;

  const agentType = await subagentType(path);
  const text = await readFile(path, 'utf8');
  const seen = new Set();
  const buckets = new Map();

  for (const line of text.split('\n')) {
    if (!line.includes('"usage"')) continue;
    let d;
    try {
      d = JSON.parse(line);
    } catch {
      continue;
    }
    const usage = d.type === 'assistant' && d.message?.usage;
    // "<synthetic>" son mensajes generados por el propio cliente, no llamadas al modelo.
    if (!usage || !d.timestamp || d.message.model === '<synthetic>') continue;
    // Una misma respuesta se escribe en varias líneas (una por bloque) con el mismo usage.
    const id = d.message.id ?? d.requestId ?? d.uuid;
    if (seen.has(id)) continue;
    seen.add(id);

    const key = [localDay(d.timestamp), d.cwd ?? '', d.sessionId ?? '', agentType ?? '', d.message.model ?? ''].join('|');
    const b = buckets.get(key) ?? { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
    b.input += usage.input_tokens ?? 0;
    b.cacheWrite += usage.cache_creation_input_tokens ?? 0;
    b.cacheRead += usage.cache_read_input_tokens ?? 0;
    b.output += usage.output_tokens ?? 0;
    buckets.set(key, b);
  }

  fileCache.set(path, { mtimeMs: info.mtimeMs, size: info.size, buckets });
  return buckets;
}

// Proyecto de una carpeta de trabajo según las rutas de las fichas (la más específica gana).
async function buildProjectMatcher(root) {
  const files = (await readdir(join(root, 'data', 'projects')).catch(() => [])).filter((f) => f.endsWith('.md'));
  const prefixes = [];
  const names = {};
  for (const file of files) {
    const id = file.slice(0, -3);
    const ficha = await readFile(join(root, 'data', 'projects', file), 'utf8').catch(() => '');
    names[id] = ficha.match(/^# (.+)$/m)?.[1]?.replace(/\s*\(.*\)$/, '') ?? id;
    for (const path of (await projectPaths(id)).map((p) => resolve(p))) {
      // La raíz del OS es también el repo del motor, pero ahí se trabaja sobre todo en el OS.
      if (path !== root) prefixes.push({ path, id });
    }
  }
  prefixes.push({ path: root, id: 'agentic-os' });
  prefixes.sort((a, b) => b.path.length - a.path.length);
  const projectOf = (cwd) => prefixes.find((p) => cwd === p.path || cwd.startsWith(`${p.path}/`))?.id ?? 'otros';
  return { projectOf, names };
}

export async function getUsage(days = 14) {
  const root = resolve(config.agenticOsRoot); // sin barra final, para comparar con los cwd
  const today = new Date();
  const dayList = Array.from({ length: days }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() - (days - 1 - i));
    return d.toLocaleDateString('sv-SE');
  });
  const since = new Date(`${dayList[0]}T00:00:00`).getTime();

  const [files, { projectOf, names }, missions] = await Promise.all([
    walkJsonl(TRANSCRIPTS_DIR, since),
    buildProjectMatcher(root),
    listMissions(100),
  ]);
  // Proyectos sin hueco de color en la gráfica se suman a "otros" (ver registry.js).
  const { series, fold } = await chartSeries(names);
  const missionBySession = new Map(missions.filter((m) => m.sessionId).map((m) => [m.sessionId, m]));
  const agentIds = new Set(
    (await readdir(join(root, '.claude', 'agents')).catch(() => [])).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)),
  );

  // día → { byProject: {proyecto → tokens nuevos}, byFamily: {familia → tokens nuevos} }
  const byDay = Object.fromEntries(dayList.map((d) => [d, { byProject: {}, byFamily: {} }]));
  const byAgent = {};
  const byModel = {}; // "Opus 4.6" → { family, fresh }
  const totals = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };

  for (const file of files) {
    for (const [key, t] of await parseFile(file)) {
      const [day, cwd, sessionId, agentType, model] = key.split('|');
      if (!byDay[day]) continue;
      const mission = missionBySession.get(sessionId);
      const project = fold(mission?.project ?? projectOf(cwd));
      const agent = mission?.agent ?? (!agentType ? 'sesion' : agentIds.has(agentType) ? agentType : 'otros-subagentes');
      const fresh = t.input + t.cacheWrite + t.output;

      const { family, label } = describeModel(model);

      byDay[day].byProject[project] = (byDay[day].byProject[project] ?? 0) + fresh;
      byDay[day].byFamily[family] = (byDay[day].byFamily[family] ?? 0) + fresh;
      byAgent[agent] = (byAgent[agent] ?? 0) + fresh;
      byModel[label] = { family, fresh: (byModel[label]?.fresh ?? 0) + fresh };
      for (const k of Object.keys(totals)) totals[k] += t[k];
    }
  }

  const missionCost = missions
    .filter((m) => m.costUsd != null && new Date(m.startedAt).getTime() >= since)
    .reduce((sum, m) => sum + m.costUsd, 0);

  return {
    series,
    days: dayList.map((day) => ({ day, ...byDay[day] })),
    byAgent,
    byModel,
    totals: { ...totals, fresh: totals.input + totals.cacheWrite + totals.output },
    missionCostUsd: Math.round(missionCost * 100) / 100,
  };
}
