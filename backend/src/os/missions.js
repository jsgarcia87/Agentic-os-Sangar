import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { getAreas } from './areas.js';
import { relayAgents } from '../../../scripts/homeport-relay.mjs';

// Misiones: el usuario manda un agente (OVNI) a un proyecto (edificio) desde la vista 3D.
// El backend lanza Claude Code en modo headless (`claude -p --agent <agente>`) en SOLO
// LECTURA y guarda el informe en data/audits/. Una misión por agente a la vez.

export const MISSION_TYPES = {
  inspect: {
    label: 'Inspección general',
    brief:
      'Haz una inspección general del proyecto: qué es, cómo está organizado, en qué estado está, ' +
      'qué riesgos ves (código, dependencias, deuda, falta de control de versiones…) y qué harías después.',
  },
  code: {
    label: 'Revisión de código',
    brief:
      'Revisa el código buscando bugs, errores de lógica, problemas de seguridad, código muerto y ' +
      'deuda técnica. Prioriza lo que de verdad puede romper algo.',
  },
  ux: {
    label: 'Auditoría UX/UI',
    brief:
      'Haz una auditoría UX/UI a partir del código de la interfaz: usabilidad, jerarquía visual, ' +
      'accesibilidad (WCAG 2.1 AA), coherencia del sistema de diseño y microcopy. Si la skill ' +
      '`anthropic-skills:sangar-studio` está disponible, sigue su método de auditoría.',
  },
  free: {
    label: 'Misión libre',
    brief: 'Sigue las instrucciones de Jesús.',
  },
};

// Modelo de la misión (alias del CLI, siempre apuntan a la última versión de cada familia).
// Por defecto Sonnet: con un plan Pro, Opus agota el cupo bastante antes.
export const MISSION_MODELS = { sonnet: 'Sonnet · ahorra cupo', opus: 'Opus · más profundo' };
const DEFAULT_MODEL = 'sonnet';

// Herramientas permitidas: solo lectura. En modo -p cualquier otra queda denegada.
const ALLOWED_TOOLS = [
  'Read',
  'Grep',
  'Glob',
  'Skill',
  'Bash(git log:*)',
  'Bash(git status:*)',
  'Bash(git diff:*)',
  'Bash(git show:*)',
  'Bash(ls:*)',
  'Bash(wc:*)',
];
const DISALLOWED_TOOLS = ['Edit', 'Write', 'NotebookEdit', 'Agent'];
const TIMEOUT_MS = 20 * 60 * 1000;

const root = () => config.agenticOsRoot;
const dataPath = (...parts) => join(root(), 'data', ...parts);
export const running = new Map(); // agente → id de misión (inspección o trabajo)

export function claudeBin() {
  if (process.env.CLAUDE_BIN) return process.env.CLAUDE_BIN;
  const local = join(homedir(), '.local', 'bin', 'claude');
  return existsSync(local) ? local : 'claude';
}

async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    return fallback;
  }
}

// Si el backend se arrancó desde una sesión de Claude Code (p. ej. la vista previa de la app),
// hereda sus variables de sesión y el hijo intentaría autenticarse con ellas: se quitan todas
// para que use el login propio del CLI (o ANTHROPIC_API_KEY si está definida).
export function childEnv() {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !key.startsWith('CLAUDE_') && key !== 'CLAUDECODE' && key !== 'ANTHROPIC_BASE_URL',
    ),
  );
}

// Interpreta la salida JSON de `claude -p --output-format json`.
export function parseClaudeOutput(stdout, stderr, exitCode, spawnError) {
  let result = null;
  let error = spawnError?.message ?? null;
  let costUsd = null;
  let sessionId = null;
  try {
    const parsed = JSON.parse(stdout);
    result = parsed.result ?? null;
    costUsd = parsed.total_cost_usd ?? null;
    sessionId = parsed.session_id ?? null;
    if (parsed.is_error) error = result || 'La misión terminó con error';
  } catch {
    if (!error) error = stderr.trim().split('\n').pop() || `claude salió con código ${exitCode}`;
  }
  if (/authenticate|log ?in/i.test(error ?? '')) {
    error = 'El CLI de Claude no tiene sesión iniciada: abre Terminal, ejecuta `claude` y escribe /login.';
  }
  return { result, error, costUsd, sessionId };
}

// ---- Registro de misiones (data/missions.json) ----------------------------------

export async function listMissions(limit = 15) {
  const { missions } = await readJson(dataPath('missions.json'), { missions: [] });
  return missions.slice(0, limit);
}

export async function saveMission(mission) {
  const store = await readJson(dataPath('missions.json'), { missions: [] });
  const i = store.missions.findIndex((m) => m.id === mission.id);
  if (i === -1) store.missions.unshift(mission);
  else store.missions[i] = mission;
  store.missions = store.missions.slice(0, 100);
  await writeFile(dataPath('missions.json'), `${JSON.stringify(store, null, 2)}\n`);
}

// ---- Estado de los OVNIs (mismo fichero que usa el hook scripts/agent-status.mjs) ----

export async function setAgentStatus(agent, entry) {
  const path = dataPath('agents-status.json');
  const state = await readJson(path, { agents: {} });
  state.agents[agent] = { ...entry, updatedAt: new Date().toISOString() };
  await writeFile(path, `${JSON.stringify(state, null, 2)}\n`);
  relayAgents(state); // Homeport (servidor), si HOMEPORT_URL está en .env; no espera ni falla
}

// ---- Proyecto: rutas del repo según su ficha ---------------------------------------

export async function projectPaths(projectId) {
  const md = await readFile(dataPath('projects', `${projectId}.md`), 'utf8');
  const repoLine = md.split('\n').find((l) => /\*\*Repos?\*\*/.test(l)) ?? '';
  const paths = [...repoLine.matchAll(/`([~/][^`]+)`/g)]
    .map((m) => m[1].replace(/^~/, homedir()))
    .filter((p) => existsSync(p));
  // Fichas sin "Repo" (p. ej. el motor de workflows) viven en este mismo repo.
  return paths.length > 0 ? paths : [root()];
}

function buildPrompt({ project, type, notes, paths, area }) {
  return [
    `Proyecto: ${project}`,
    '',
    `## Misión: ${MISSION_TYPES[type].label}`,
    MISSION_TYPES[type].brief,
    notes ? `\n## Instrucciones de Jesús\n${notes}` : '',
    '',
    '## Contexto',
    `- Ficha del proyecto: data/projects/${project}.md (léela primero).`,
    `- Código: ${paths.map((p) => `\`${p}\``).join(', ')}. Si hay un CLAUDE.md, AGENTS.md o agent.md en la raíz, léelo primero.`,
    ...(area
      ? [`- Casa a inspeccionar: ${area.icon} ${area.label} → céntrate en ${area.paths.map((p) => `\`${p}\``).join(', ')}.`]
      : []),
    '',
    '## Reglas',
    '- Misión de SOLO LECTURA: no modifiques, crees ni borres ningún archivo.',
    '- Sé concreto: cita archivo:línea en cada hallazgo.',
    '',
    '## Formato de respuesta (markdown, en español)',
    '1. **Resumen**: 3–5 líneas.',
    '2. **Hallazgos**: agrupados en Prioridad alta / media / baja.',
    '3. **Próximos pasos recomendados**: checklist con "- [ ] …", máximo 7.',
  ].join('\n');
}

// ---- Log del día --------------------------------------------------------------------

export async function appendToDailyLog(line) {
  const today = new Date().toISOString().slice(0, 10);
  const path = dataPath('daily-logs', `${today}.md`);
  let md = await readFile(path, 'utf8').catch(async () => {
    const template = await readFile(dataPath('templates', 'daily-log.md'), 'utf8');
    return template.replace('YYYY-MM-DD', today);
  });
  md = md.includes('## Sesiones\n') ? md.replace('## Sesiones\n', `## Sesiones\n${line}\n`) : `${md}\n${line}\n`;
  await writeFile(path, md);
}

// ---- Lanzar una misión ------------------------------------------------------------

export async function startMission({ agent, project, type, notes = '', model = DEFAULT_MODEL, area: areaId }) {
  if (!MISSION_TYPES[type]) throw Object.assign(new Error(`Tipo de misión desconocido: ${type}`), { status: 400 });
  if (!MISSION_MODELS[model]) throw Object.assign(new Error(`Modelo no permitido: ${model}`), { status: 400 });
  if (!existsSync(join(root(), '.claude', 'agents', `${agent}.md`))) {
    throw Object.assign(new Error(`Agente desconocido: ${agent}`), { status: 400 });
  }
  if (!existsSync(dataPath('projects', `${project}.md`))) {
    throw Object.assign(new Error(`Proyecto desconocido: ${project}`), { status: 400 });
  }
  if (running.has(agent)) {
    throw Object.assign(new Error(`${agent} ya está en una misión`), { status: 409 });
  }

  const paths = await projectPaths(project);
  const area = areaId ? (await getAreas(project)).find((a) => a.id === areaId) : null;
  const startedAt = new Date();
  const mission = {
    id: randomUUID(),
    agent,
    project,
    area: area?.id ?? null,
    areaLabel: area ? `${area.icon} ${area.label}` : null,
    type,
    model,
    notes,
    status: 'running',
    startedAt: startedAt.toISOString(),
  };
  running.set(agent, mission.id);
  await saveMission(mission);
  await setAgentStatus(agent, { status: 'working', project, area: area?.id ?? null, task: `Misión: ${MISSION_TYPES[type].label}` });

  const args = [
    '-p',
    buildPrompt({ project, type, notes, paths, area }),
    '--agent',
    agent,
    '--model',
    model,
    '--output-format',
    'json',
    '--allowedTools',
    ...ALLOWED_TOOLS,
    '--disallowedTools',
    ...DISALLOWED_TOOLS,
    '--add-dir',
    ...paths,
  ];
  const child = spawn(claudeBin(), args, { cwd: root(), env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] });

  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => (stdout += d));
  child.stderr.on('data', (d) => (stderr += d));
  const timer = setTimeout(() => child.kill('SIGTERM'), TIMEOUT_MS);

  let finished = false; // 'error' y 'close' pueden llegar los dos
  const finish = async (exitCode, spawnError) => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    running.delete(agent);
    const { result, error, costUsd, sessionId } = parseClaudeOutput(stdout, stderr, exitCode, spawnError);
    mission.costUsd = costUsd;
    mission.sessionId = sessionId; // para atribuir su consumo al proyecto (usage.js)

    mission.finishedAt = new Date().toISOString();
    if (result && !error) {
      const file = `${startedAt.toISOString().slice(0, 10)}-${project}-${type}-${agent}-${mission.id.slice(0, 6)}.md`;
      await mkdir(dataPath('audits'), { recursive: true });
      const header =
        `# ${MISSION_TYPES[type].label} · ${project}\n\n` +
        `- **Agente**: ${agent}\n- **Fecha**: ${mission.startedAt}\n` +
        (notes ? `- **Instrucciones**: ${notes}\n` : '') +
        '\n---\n\n';
      await writeFile(dataPath('audits', file), header + result + '\n');
      mission.status = 'done';
      mission.report = `data/audits/${file}`;
      const time = startedAt.toTimeString().slice(0, 5);
      await appendToDailyLog(`- ${time} — Misión "${MISSION_TYPES[type].label}" en ${project} (${agent}) → \`${mission.report}\``);
    } else {
      mission.status = 'error';
      mission.error = error;
    }
    await saveMission(mission);
    await setAgentStatus(agent, { status: 'idle', project: null, lastProject: project, lastTask: `Misión: ${MISSION_TYPES[type].label}` });
  };

  child.on('error', (err) => finish(null, err).catch(console.error));
  child.on('close', (code) => finish(code).catch(console.error));
  return mission;
}

export async function readReport(missionId) {
  const mission = (await listMissions(100)).find((m) => m.id === missionId);
  if (!mission?.report) return null;
  return readFile(join(root(), mission.report), 'utf8');
}
