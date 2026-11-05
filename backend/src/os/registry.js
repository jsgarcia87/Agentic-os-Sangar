import { existsSync } from 'node:fs';
import { appendFile, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { config } from '../config.js';
import { projectPaths } from './missions.js';

// Registro del Agentic OS: alta de proyectos (edificios) y agentes (OVNIs).
// Crea la ficha/agente, lo apunta en las tablas del kernel (CLAUDE.md) y le asigna colores.
// Los colores asignados viven en data/colors.json; las paletas de las que salen, aquí.

const root = () => resolve(config.agenticOsRoot);
const GITHUB_DIR = process.env.GITHUB_DIR || join(homedir(), 'Github');

// ---- Colores ---------------------------------------------------------------------------

// Gráfica de consumo: los tonos existentes se validaron con el validador de dataviz en este
// orden de pila sobre #1B1E27. Solo queda UN hueco validado para un proyecto nuevo (verde,
// entre Sangar Studio y "Otros"); rojo, magenta y violeta se confundían con naranja, gris o
// lavanda. A partir de ahí, los proyectos nuevos se suman a "Otros" en la gráfica.
const CHART_SLOTS = [{ building: '#5DC657', chart: '#008300' }];

// Edificios sin hueco en la gráfica: colores distintos entre sí (van con el nombre encima).
const BUILDING_PALETTE = ['#FF77A5', '#F5D06F', '#7DD3FC', '#FE8A88', '#C4B5FD', '#A3E635'];
const AGENT_PALETTE = ['#F59E0B', '#22C55E', '#F43F5E', '#14B8A6', '#818CF8', '#EAB308'];
const NEUTRAL = '#9CA3AF';

const DEFAULT_COLORS = {
  projects: {
    'agentic-os': { chart: '#8A8F9C' },
    taskoria: { building: '#E05A33', chart: '#DB552E' },
    eonara: { building: '#6C9BFF', chart: '#4F7BDC' },
    'facturacion-sangar': { building: '#E8B355', chart: '#BB8821' },
    'workflow-engine': { building: '#4FD1AE', chart: '#16A384' },
    'sangar-studio': { building: '#9D7BEA', chart: '#8461CE' },
    otros: { chart: '#686D7A' },
  },
  // Orden de pila de la gráfica (de abajo arriba). Los nuevos con hueco van antes de "otros".
  chartOrder: ['agentic-os', 'taskoria', 'eonara', 'facturacion-sangar', 'workflow-engine', 'sangar-studio', 'otros'],
  agents: { dev: '#38BDF8', taskoria: '#A855F7', writer: '#EC4899' },
};

const LABELS = { 'agentic-os': 'Agentic OS', otros: 'Otros' };
const colorsPath = () => join(root(), 'data', 'colors.json');

export async function readColors() {
  try {
    return JSON.parse(await readFile(colorsPath(), 'utf8'));
  } catch {
    return structuredClone(DEFAULT_COLORS);
  }
}

const saveColors = (colors) => writeFile(colorsPath(), `${JSON.stringify(colors, null, 2)}\n`);

async function assignProjectColor(id) {
  const colors = await readColors();
  if (colors.projects[id]) return colors.projects[id];
  const usedCharts = new Set(Object.values(colors.projects).map((p) => p.chart).filter(Boolean));
  const usedBuildings = new Set(Object.values(colors.projects).map((p) => p.building).filter(Boolean));
  const slot = CHART_SLOTS.find((s) => !usedCharts.has(s.chart));
  const entry = slot
    ? { ...slot }
    : { building: BUILDING_PALETTE.find((c) => !usedBuildings.has(c)) ?? NEUTRAL, chart: null };
  colors.projects[id] = entry;
  if (entry.chart) colors.chartOrder.splice(colors.chartOrder.indexOf('otros'), 0, id);
  await saveColors(colors);
  return entry;
}

async function assignAgentColor(id) {
  const colors = await readColors();
  if (colors.agents[id]) return colors.agents[id];
  const used = new Set(Object.values(colors.agents));
  colors.agents[id] = AGENT_PALETTE.find((c) => !used.has(c)) ?? NEUTRAL;
  await saveColors(colors);
  return colors.agents[id];
}

// Series de la gráfica de consumo por proyecto, en orden de pila. Un proyecto sin hueco → "otros".
export async function chartSeries(projectNames = {}) {
  const colors = await readColors();
  return {
    series: colors.chartOrder.map((id) => ({
      id,
      label: LABELS[id] ?? projectNames[id] ?? id,
      color: colors.projects[id]?.chart ?? NEUTRAL,
    })),
    fold: (id) => (colors.chartOrder.includes(id) ? id : 'otros'),
  };
}

// ---- Utilidades ------------------------------------------------------------------------

export function slugify(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

const tildePath = (p) => (p.startsWith(homedir()) ? `~${p.slice(homedir().length)}` : p);
const expandPath = (p) => resolve(String(p).trim().replace(/^~(?=\/|$)/, homedir()));
const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

// Inserta una fila al final de la primera tabla markdown bajo "## <heading>" en CLAUDE.md.
async function appendKernelRow(heading, row) {
  const path = join(root(), 'CLAUDE.md');
  const lines = (await readFile(path, 'utf8')).split('\n');
  const start = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (start === -1) return false;
  let last = -1;
  for (let i = start + 1; i < lines.length && !lines[i].startsWith('## '); i++) {
    if (lines[i].startsWith('|')) last = i;
    else if (last !== -1) break;
  }
  if (last === -1) return false;
  lines.splice(last + 1, 0, row);
  await writeFile(path, lines.join('\n'));
  return true;
}

async function logToday(line) {
  const today = new Date().toLocaleDateString('sv-SE');
  const path = join(root(), 'data', 'daily-logs', `${today}.md`);
  if (existsSync(path)) {
    const md = await readFile(path, 'utf8');
    await writeFile(path, md.includes('## Sesiones\n') ? md.replace('## Sesiones\n', `## Sesiones\n${line}\n`) : `${md}\n${line}\n`);
  } else {
    const template = await readFile(join(root(), 'data', 'templates', 'daily-log.md'), 'utf8').catch(() => '## Sesiones\n');
    await writeFile(path, template.replace('YYYY-MM-DD', today).replace('## Sesiones\n', `## Sesiones\n${line}\n`));
  }
}

async function listIds(dir) {
  return (await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3));
}

// Primer párrafo útil de un CLAUDE.md o README (para describir un repo sin abrirlo).
async function repoSummary(dir) {
  for (const file of ['CLAUDE.md', 'README.md', 'readme.md']) {
    const md = await readFile(join(dir, file), 'utf8').catch(() => null);
    if (!md) continue;
    const line = md
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l && !/^(#|>|```|!\[|\[!\[|<|---|\||- \[)/.test(l) && l.length > 25);
    if (line) return line.replace(/\*\*/g, '').replace(/^[-*+]\s+/, '').slice(0, 220);
  }
  return null;
}

// ---- Proyectos ---------------------------------------------------------------------------

// Carpetas de ~/Github que aún no son proyecto del OS (para el selector de "＋ Proyecto").
export async function listRepoCandidates() {
  const registered = new Set();
  for (const id of await listIds(join(root(), 'data', 'projects'))) {
    for (const p of await projectPaths(id)) registered.add(resolve(p));
  }
  registered.add(root());

  const entries = await readdir(GITHUB_DIR, { withFileTypes: true }).catch(() => []);
  const candidates = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const path = join(GITHUB_DIR, entry.name);
    if (registered.has(path)) continue;
    const info = await stat(path).catch(() => null);
    candidates.push({
      name: entry.name,
      path: tildePath(path),
      isGit: existsSync(join(path, '.git')),
      hasClaudeMd: existsSync(join(path, 'CLAUDE.md')),
      summary: await repoSummary(path),
      modifiedAt: info?.mtime?.toISOString() ?? null,
    });
  }
  return candidates.sort((a, b) => (b.modifiedAt ?? '').localeCompare(a.modifiedAt ?? ''));
}

export async function createProject({ name, path, agent, description }) {
  name = String(name ?? '').trim();
  if (!name) throw badRequest('Falta el nombre del proyecto');
  const id = slugify(name);
  if (!id) throw badRequest('El nombre no genera un identificador válido');
  if (['agentic-os', 'otros'].includes(id)) throw badRequest(`"${id}" es un nombre reservado`);
  const fichaPath = join(root(), 'data', 'projects', `${id}.md`);
  if (existsSync(fichaPath)) throw Object.assign(new Error(`Ya existe un proyecto "${id}"`), { status: 409 });

  const absPath = expandPath(path ?? '');
  if (!path || !existsSync(absPath)) throw badRequest(`La carpeta no existe: ${path ?? '(vacía)'}`);
  if (!(await listIds(join(root(), '.claude', 'agents'))).includes(agent)) throw badRequest(`Agente desconocido: ${agent}`);

  const summary = String(description ?? '').trim() || (await repoSummary(absPath)) || '_Por completar._';
  const repo = tildePath(absPath);
  const hasGit = existsSync(join(absPath, '.git'));

  await writeFile(
    fichaPath,
    [
      `# ${name}`,
      '',
      `- **Qué es**: ${summary}`,
      `- **Repo**: \`${repo}\``,
      '- **Stack**: _por completar_',
      `- **Agente**: \`${agent}\``,
      '',
      '## Estado',
      `_Por completar en el próximo \`/daily-sync\`._${hasGit ? '' : ' Ojo: **no está bajo git**.'}`,
      '',
      '## Decisiones',
      '',
      '## Próximos pasos',
      '- [ ]',
      '',
    ].join('\n'),
  );

  await appendKernelRow('Proyectos', `| ${name} | \`${repo}\` | \`data/projects/${id}.md\` | \`${agent}\` |`);
  const color = await assignProjectColor(id);
  await logToday(`- ${new Date().toTimeString().slice(0, 5)} — Nuevo proyecto en el OS: ${name} (\`${id}\`, agente \`${agent}\`)`);
  return { id, name, path: repo, agent, color };
}

// ---- Agentes -------------------------------------------------------------------------------

const AGENT_MODELS = ['sonnet', 'opus', 'inherit'];

export async function createAgent({ name, role, triggers, projects = [], model = 'sonnet', skills }) {
  const id = slugify(name);
  if (!id) throw badRequest('Falta el nombre del agente');
  role = String(role ?? '').trim();
  if (!role) throw badRequest('Falta el rol del agente');
  if (!AGENT_MODELS.includes(model)) throw badRequest(`Modelo no permitido: ${model}`);
  const agentPath = join(root(), '.claude', 'agents', `${id}.md`);
  if (existsSync(agentPath)) throw Object.assign(new Error(`Ya existe un agente "${id}"`), { status: 409 });

  const knownProjects = await listIds(join(root(), 'data', 'projects'));
  const projectLines = [];
  for (const pid of [].concat(projects)) {
    if (!knownProjects.includes(pid)) throw badRequest(`Proyecto desconocido: ${pid}`);
    const ficha = await readFile(join(root(), 'data', 'projects', `${pid}.md`), 'utf8');
    const title = ficha.match(/^# (.+)$/m)?.[1] ?? pid;
    const paths = (await projectPaths(pid)).map((p) => `\`${tildePath(resolve(p))}\``).join(', ');
    projectLines.push(`- **${title}** (${paths}): ficha \`data/projects/${pid}.md\`.`);
  }

  const triggerText = String(triggers ?? '').trim();
  const skillList = String(skills ?? '')
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const description = `${role.replace(/\.$/, '')}.${triggerText ? ` Usar para: ${triggerText}.` : ''}`;

  await writeFile(
    agentPath,
    [
      '---',
      `name: ${id}`,
      // Entre comillas (JSON es YAML válido): un ": " dentro del rol rompería la cabecera.
      `description: ${JSON.stringify(description.replace(/\n/g, ' '))}`,
      ...(model === 'inherit' ? [] : [`model: ${model}`]),
      '---',
      '',
      `# ${id} — ${role.split(/[.,:;]/)[0].trim()}`,
      '',
      '## Identidad',
      `${role}`,
      '',
      '## Proyectos a tu cargo',
      ...(projectLines.length ? projectLines : ['- Los que te asigne el kernel en cada encargo.']),
      '',
      '## Contexto',
      ...(skillList.length ? skillList.map((s) => `- Skill \`${s}\`.`) : ['- Sin skills específicas.']),
      '',
      '## Memoria',
      '- Antes de empezar: lee `data/projects/<proyecto>.md` y, si existe, el `CLAUDE.md` del repo.',
      '- Revisa `data/decisions/` antes de cuestionar una decisión tomada.',
      '- Al terminar: devuelve al kernel un resumen, los archivos tocados y los próximos pasos.',
      '  No edites los logs diarios.',
      '',
      '## Reglas',
      '- Sin commits, push ni deploys salvo que te lo pidan explícitamente.',
      '- Nunca pongas credenciales en el código; usa `.env`.',
      '',
    ].join('\n'),
  );

  await appendKernelRow('Registro de agentes', `| \`${id}\` | ${role} | ${triggerText || '—'} |`);
  const color = await assignAgentColor(id);
  await logToday(`- ${new Date().toTimeString().slice(0, 5)} — Nuevo agente en el OS: \`${id}\` (${role})`);
  return { id, role, model, color };
}
