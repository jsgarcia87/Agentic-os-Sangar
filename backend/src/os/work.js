import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { config } from '../config.js';
import { getAreas } from './areas.js';
import { deleteSnapshots, readSnapshotIndex, releaseFiles, releaseMission, snapshotContent } from './locks.js';
import {
  appendToDailyLog,
  childEnv,
  claudeBin,
  listMissions,
  parseClaudeOutput,
  projectPaths,
  readReport,
  running,
  saveMission,
  setAgentStatus,
} from './missions.js';

// Misiones de TRABAJO: el agente edita directamente la carpeta local del proyecto (sin copias
// ni commits). Cada edición pasa por el tablón (locks.js + hook scripts/lock-guard.mjs), que
// reserva el archivo y guarda su estado original. Varias naves pueden trabajar a la vez en la
// misma ciudad sin pisarse: si un archivo está reservado, la otra espera su turno.
// Al terminar, Jesús revisa el diff en el panel y decide:
//   Conservar → se sueltan las reservas; los cambios se quedan tal cual (sin commit ni push).
//   Deshacer  → cada archivo vuelve exactamente a su estado de antes de la misión.

const execFileP = promisify(execFile);
const root = () => resolve(config.agenticOsRoot);
const TIMEOUT_MS = 30 * 60 * 1000;
const MAX_DIFF_CHARS = 400_000;

const ALLOWED_TOOLS = [
  'Read',
  'Edit',
  'Write',
  'MultiEdit',
  'Grep',
  'Glob',
  'Skill',
  'Bash(git status:*)',
  'Bash(git diff:*)',
  'Bash(git log:*)',
  'Bash(ls:*)',
  'Bash(npm run build:*)',
  'Bash(npm run lint:*)',
  'Bash(npm test:*)',
  'Bash(npm run test:*)',
  'Bash(node --check:*)',
  'Bash(php -l:*)',
];
// Todo lo que cambiaría archivos sin pasar por el tablón, o tocaría git, queda fuera.
const DISALLOWED_TOOLS = [
  'Agent',
  'NotebookEdit',
  'WebFetch',
  'WebSearch',
  'Bash(git commit:*)',
  'Bash(git push:*)',
  'Bash(git checkout:*)',
  'Bash(git switch:*)',
  'Bash(git reset:*)',
  'Bash(git stash:*)',
  'Bash(git merge:*)',
  'Bash(git restore:*)',
  'Bash(rm:*)',
  'Bash(mv:*)',
];

const fail = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra });
const sha = (buf) => (buf ? createHash('sha1').update(buf).digest('hex') : null);
const readOrNull = (path) => readFile(path).catch(() => null);

async function findMission(id) {
  const mission = (await listMissions(100)).find((m) => m.id === id);
  if (!mission) throw fail(404, 'Misión no encontrada');
  if (mission.kind !== 'work') throw fail(400, 'Esa misión no es de trabajo');
  return mission;
}

// Desde la carpeta del proyecto, Claude no ve los agentes del OS (.claude/agents/ de este repo):
// se le pasa la definición con --agents.
async function agentDefinition(agent) {
  const md = await readFile(join(root(), '.claude', 'agents', `${agent}.md`), 'utf8');
  const [, front = '', body = md] = md.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/) ?? [];
  const raw = front.match(/^description:\s*(.*)$/m)?.[1]?.trim();
  let description = raw || agent;
  if (raw?.startsWith('"')) {
    try {
      description = JSON.parse(raw);
    } catch {
      // se queda el texto tal cual
    }
  }
  return { [agent]: { description, prompt: body.trim() } };
}

function buildPrompt({ project, area, steps, notes, ficha, report }) {
  return [
    `Proyecto: ${project}`,
    '',
    '## Encargo',
    ...(steps.length
      ? ['Aplica en el código estos pasos, aprobados por Jesús a partir de un informe previo:', ...steps.map((s, i) => `${i + 1}. ${s}`)]
      : []),
    ...(notes ? ['', '### Instrucciones de Jesús', notes] : []),
    '',
    `## Tu casa: ${area.icon} ${area.label}`,
    `Céntrate en: ${area.paths.map((p) => `\`${p}\``).join(', ')}. Sal de ahí solo si es imprescindible para el encargo.`,
    '',
    '## Cómo trabajas',
    '- Editas DIRECTAMENTE la carpeta local del proyecto (tu directorio actual). Lee antes el CLAUDE.md, AGENTS.md o agent.md de la raíz, si existe.',
    '- Otros agentes pueden estar trabajando a la vez en otras casas de este proyecto. Antes de cada edición el',
    '  Agentic OS reserva el archivo por ti; si está reservado por otro agente, espera tu turno o sigue con otra',
    '  parte y explícalo en tu informe. No intentes rodear la reserva (nada de copiar o recrear archivos ajenos).',
    '- No hagas commit, ni cambies de rama, ni push, ni borres archivos: Jesús revisará el diff y decidirá.',
    '- Cambios mínimos y enfocados; nada de refactors no pedidos.',
    '- Si hay build o tests (npm run build / npm test), ejecútalos para comprobar que no rompes nada.',
    '- Si algo no se puede hacer con seguridad, no lo hagas y explica por qué.',
    '',
    '## Ficha del proyecto',
    ficha.slice(0, 6000),
    ...(report ? ['', '## Informe de origen (extracto)', report.slice(0, 12000)] : []),
    '',
    '## Formato de respuesta (markdown, en español)',
    '1. **Resumen**: 2–4 líneas.',
    '2. **Por paso**: hecho / no hecho, qué archivos tocaste y por qué.',
    '3. **Cómo comprobarlo**: qué mirar o ejecutar para verificar los cambios.',
  ].join('\n');
}

// Repo en el que se puede trabajar: uno solo por proyecto y que no sea el propio Agentic OS.
export async function workableRepo(project) {
  const paths = await projectPaths(project).catch(() => []);
  if (paths.length !== 1) return null;
  const repo = resolve(paths[0]);
  return repo === root() ? null : repo;
}

export async function startWork({ agent, project, area: areaId, steps, notes, sourceMissionId, model = 'sonnet' }) {
  if (!['sonnet', 'opus'].includes(model)) throw fail(400, `Modelo no permitido: ${model}`);
  steps = [].concat(steps ?? []).map((s) => String(s).trim().slice(0, 500)).filter(Boolean);
  notes = String(notes ?? '').trim().slice(0, 2000);
  if (steps.length > 10) throw fail(400, 'Como mucho 10 pasos por misión de trabajo');

  let source = null;
  if (sourceMissionId) {
    source = (await listMissions(100)).find((m) => m.id === sourceMissionId);
    if (!source || source.status !== 'done' || !source.report) throw fail(400, 'El informe de origen no está terminado');
    agent ??= source.agent;
    project ??= source.project;
    areaId ??= source.area;
  }
  if (!steps.length && !notes) throw fail(400, 'Marca algún paso o escribe qué tiene que hacer');
  if (!agent || !existsSync(join(root(), '.claude', 'agents', `${agent}.md`))) throw fail(400, `Agente desconocido: ${agent}`);
  if (running.has(agent)) throw fail(409, `${agent} ya está en una misión`);

  const repo = await workableRepo(project);
  if (!repo) throw fail(400, 'En este proyecto no se puede trabajar desde el panel (tiene varios repos o es el propio Agentic OS)');
  const areas = await getAreas(project);
  const area = areas.find((a) => a.id === areaId) ?? areas[0];

  const id = randomUUID();
  const startedAt = new Date();
  const mission = {
    id,
    kind: 'work',
    type: 'work',
    agent,
    project,
    area: area.id,
    areaLabel: `${area.icon} ${area.label}`,
    model,
    steps,
    notes,
    sourceMissionId: source?.id ?? null,
    repo,
    status: 'running',
    startedAt: startedAt.toISOString(),
  };
  running.set(agent, id);
  await saveMission(mission);
  await setAgentStatus(agent, { status: 'working', mode: 'work', project, area: area.id, task: `Trabajo en ${area.label}` });

  const ficha = await readFile(join(root(), 'data', 'projects', `${project}.md`), 'utf8').catch(() => '');
  const report = source ? ((await readReport(source.id)) ?? '') : '';
  const hookSettings = {
    hooks: {
      PreToolUse: [
        {
          matcher: 'Edit|Write|MultiEdit|NotebookEdit',
          hooks: [{ type: 'command', command: `node "${join(root(), 'scripts', 'lock-guard.mjs')}" ${id}`, timeout: 540 }],
        },
      ],
    },
  };
  const args = [
    '-p',
    buildPrompt({ project, area, steps, notes, ficha, report }),
    '--agents',
    JSON.stringify(await agentDefinition(agent)),
    '--agent',
    agent,
    '--model',
    model,
    '--settings',
    JSON.stringify(hookSettings),
    '--output-format',
    'json',
    '--permission-mode',
    'acceptEdits',
    '--allowedTools',
    ...ALLOWED_TOOLS,
    '--disallowedTools',
    ...DISALLOWED_TOOLS,
  ];
  const child = spawn(claudeBin(), args, { cwd: repo, env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] });

  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => (stdout += d));
  child.stderr.on('data', (d) => (stderr += d));
  const timer = setTimeout(() => child.kill('SIGTERM'), TIMEOUT_MS);

  let finished = false;
  const finish = async (exitCode, spawnError) => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    const { result, error, costUsd, sessionId } = parseClaudeOutput(stdout, stderr, exitCode, spawnError);
    Object.assign(mission, { costUsd, sessionId, finishedAt: new Date().toISOString() });

    try {
      if (result) {
        const file = `${startedAt.toISOString().slice(0, 10)}-${project}-work-${agent}-${id.slice(0, 6)}.md`;
        const header =
          `# Trabajo · ${project} · ${area.icon} ${area.label}\n\n- **Agente**: ${agent}\n` +
          (steps.length ? `- **Pasos**:\n${steps.map((s) => `  - ${s}`).join('\n')}\n` : '') +
          (notes ? `- **Instrucciones**: ${notes}\n` : '') +
          '\n---\n\n';
        await mkdir(join(root(), 'data', 'audits'), { recursive: true });
        await writeFile(join(root(), 'data', 'audits', file), `${header}${result}\n`);
        mission.report = `data/audits/${file}`;
      }

      // Qué ha cambiado de verdad: los archivos reservados cuyo contenido difiere de la instantánea.
      const index = await readSnapshotIndex(id);
      const unchanged = [];
      mission.afterHashes = {};
      for (const rel of Object.keys(index.files)) {
        const before = await snapshotContent(id, rel);
        const after = await readOrNull(join(repo, rel));
        if ((before === null && after === null) || (before && after && before.equals(after))) unchanged.push(join(repo, rel));
        else mission.afterHashes[rel] = sha(after);
      }
      if (unchanged.length) await releaseFiles(id, unchanged);

      if (Object.keys(mission.afterHashes).length === 0) {
        throw new Error(error ?? 'El agente no ha cambiado ningún archivo (mira su informe para saber por qué)');
      }
      mission.files = await diffStats(mission);
      mission.status = 'review';
      if (error) mission.warning = `La misión terminó con un error, pero dejó cambios: ${error}`;
      await appendToDailyLog(
        `- ${startedAt.toTimeString().slice(0, 5)} — Trabajo de ${agent} en ${project} (${area.label}): ${mission.files.length} archivo(s) cambiado(s) → en revisión`,
      );
    } catch (err) {
      mission.status = 'error';
      mission.error = err.message;
      await releaseMission(id);
      await deleteSnapshots(id);
    } finally {
      running.delete(agent);
      await saveMission(mission);
      await setAgentStatus(agent, { status: 'idle', project: null, lastProject: project, lastTask: `Trabajo en ${area.label}` });
    }
  };

  child.on('error', (err) => finish(null, err).catch(console.error));
  child.on('close', (code) => finish(code).catch(console.error));
  return mission;
}

// Diff unificado de un archivo: instantánea (antes) contra el archivo actual (después).
async function fileDiff(mission, rel, tmp) {
  const before = await snapshotContent(mission.id, rel);
  const afterPath = join(mission.repo, rel);
  const beforePath = join(tmp, 'before');
  if (before) await writeFile(beforePath, before);
  const args = [
    '-u',
    '--label',
    `a/${rel}`,
    '--label',
    `b/${rel}`,
    before ? beforePath : '/dev/null',
    existsSync(afterPath) ? afterPath : '/dev/null',
  ];
  try {
    await execFileP('diff', args, { maxBuffer: 20 * 1024 * 1024 });
    return '';
  } catch (err) {
    if (err.code === 1) return err.stdout; // 1 = hay diferencias
    throw err;
  } finally {
    await unlink(beforePath).catch(() => {});
  }
}

async function withTmp(fn) {
  const tmp = await mkdtemp(join(tmpdir(), 'agentic-os-diff-'));
  try {
    return await fn(tmp);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

async function diffStats(mission) {
  return withTmp(async (tmp) => {
    const files = [];
    for (const rel of Object.keys(mission.afterHashes ?? {})) {
      const lines = (await fileDiff(mission, rel, tmp)).split('\n').slice(2);
      files.push({
        path: rel,
        additions: lines.filter((l) => l.startsWith('+')).length,
        deletions: lines.filter((l) => l.startsWith('-')).length,
      });
    }
    return files;
  });
}

export async function getWorkDiff(id) {
  const mission = await findMission(id);
  if (mission.status !== 'review') throw fail(400, 'Esta misión no tiene cambios pendientes de revisar');
  const patch = await withTmp(async (tmp) => {
    let out = '';
    for (const rel of Object.keys(mission.afterHashes ?? {})) {
      out += `diff --git a/${rel} b/${rel}\n${await fileDiff(mission, rel, tmp)}`;
    }
    return out;
  });
  const truncated = patch.length > MAX_DIFF_CHARS;
  return { files: await diffStats(mission), patch: truncated ? patch.slice(0, MAX_DIFF_CHARS) : patch, truncated };
}

// Marca como hechos en la ficha los pasos que coincidan con un "- [ ] …".
// Solo los que Jesús confirma al conservar: el agente puede no haber hecho alguno.
async function markStepsDone(project, steps) {
  const path = join(root(), 'data', 'projects', `${project}.md`);
  const md = await readFile(path, 'utf8').catch(() => null);
  if (!md) return;
  const norm = (t) => t.toLowerCase().replace(/[`*_]/g, '').replace(/\s+/g, ' ').trim();
  const wanted = new Set(steps.map(norm));
  const next = md.replace(/^(\s*)- \[ \] (.+)$/gm, (line, indent, text) => (wanted.has(norm(text)) ? `${indent}- [x] ${text}` : line));
  if (next !== md) await writeFile(path, next);
}

export async function keepWork(id, { doneSteps = [] } = {}) {
  const mission = await findMission(id);
  if (mission.status !== 'review') throw fail(400, 'Esta misión no está pendiente de revisión');
  await releaseMission(id);
  await deleteSnapshots(id);
  const confirmed = [].concat(doneSteps).filter((s) => mission.steps.includes(s));
  Object.assign(mission, { status: 'kept', doneSteps: confirmed, decidedAt: new Date().toISOString() });
  await saveMission(mission);
  if (confirmed.length) await markStepsDone(mission.project, confirmed);
  await appendToDailyLog(
    `- ${new Date().toTimeString().slice(0, 5)} — ✓ Conservados los cambios de ${mission.agent} en ${mission.project} (${mission.files?.length ?? 0} archivo(s), sin commit)`,
  );
  return mission;
}

export async function undoWork(id, { force = false } = {}) {
  const mission = await findMission(id);
  if (mission.status !== 'review') throw fail(400, 'Esta misión no está pendiente de revisión');
  const index = await readSnapshotIndex(id);

  // Si alguien ha tocado esos archivos después del agente, deshacer borraría ese trabajo: avisar.
  const touched = [];
  for (const rel of Object.keys(mission.afterHashes ?? {})) {
    if (sha(await readOrNull(join(mission.repo, rel))) !== mission.afterHashes[rel]) touched.push(rel);
  }
  if (touched.length && !force) {
    throw fail(
      409,
      `Estos archivos han cambiado desde que terminó ${mission.agent}: ${touched.join(', ')}. Deshacer los devolvería a como estaban antes de la misión.`,
      { touched },
    );
  }

  for (const [rel, entry] of Object.entries(index.files)) {
    const path = join(mission.repo, rel);
    if (entry.existed) await writeFile(path, await snapshotContent(id, rel));
    else await unlink(path).catch(() => {});
  }
  await releaseMission(id);
  await deleteSnapshots(id);
  Object.assign(mission, { status: 'undone', decidedAt: new Date().toISOString() });
  await saveMission(mission);
  await appendToDailyLog(`- ${new Date().toTimeString().slice(0, 5)} — ↩ Deshechos los cambios de ${mission.agent} en ${mission.project}`);
  return mission;
}
