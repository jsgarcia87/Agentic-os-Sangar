import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { config } from '../config.js';
import { projectPaths } from './missions.js';

// Casas (áreas) de cada ciudad (proyecto): partes del repo en las que puede trabajar un agente.
// Se detectan por los nombres de carpeta la primera vez y se guardan en data/areas/<proyecto>.json,
// donde Jesús puede ajustarlas desde el panel. Las rutas son relativas al repo y funcionan como
// prefijo: "src/components" cubre todo lo que cuelga de esa carpeta.

const root = () => resolve(config.agenticOsRoot);
const areasPath = (project) => join(root(), 'data', 'areas', `${project}.json`);

export const AREA_KINDS = [
  { id: 'design', label: 'Diseño e interfaz', icon: '🎨', match: /^(components|ui|styles?|css|scss|assets|img|images|graphics|fonts|logo|textures|sprites|icons|themes?)$/i },
  { id: 'ux', label: 'Usabilidad y flujos', icon: '🧭', match: /^(pages|views?|screens|routes|landing|dashboard|layouts?|templates)$/i },
  { id: 'code', label: 'Lógica', icon: '💻', match: /^(context|hooks|utils|lib|engine|core|services?|reducers|store|state|action|middleware|scripts|src)$/i },
  { id: 'data', label: 'Datos y API', icon: '🗄', match: /^(api|hb_api|backend|server|db|database|migrations|repository|models|data)$/i },
  { id: 'content', label: 'Contenido y docs', icon: '✍️', match: /^(docs?|content|locales|i18n|lang|blog|posts)$/i },
];
const CONFIG_FILES = /^(package\.json|vite\.config\.\w+|tailwind\.config\.\w+|postcss\.config\.\w+|eslint\.config\.\w+|composer\.json|docker-compose\.ya?ml|requirements\.txt|.*\.sh|\.env\.example|index\.html)$/i;
const SKIP = /^(node_modules|\.git|dist|dev-dist|build|vendor|\.claude|\.agents|\.codex|\.impeccable|\.playwright-mcp|\.vite|__pycache__|z_old|old|backup|coverage|instance|memory|.*_release|.*_backup)$/i;
const MAX_DEPTH = 3;
const MAX_PATHS = 8;

async function walkDirs(repo, dir = repo, depth = 1, out = []) {
  if (depth > MAX_DEPTH) return out;
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (!entry.isDirectory() || SKIP.test(entry.name)) continue;
    const path = join(dir, entry.name);
    out.push({ name: entry.name, rel: relative(repo, path).split(sep).join('/'), depth });
    await walkDirs(repo, path, depth + 1, out);
  }
  return out;
}

// Rutas más cercanas a la raíz: si "src/components" ya está, "src/components/common" sobra.
function shallowest(paths) {
  const sorted = [...new Set(paths)].sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  return sorted.filter((p, i) => !sorted.slice(0, i).some((q) => p.startsWith(`${q}/`))).slice(0, MAX_PATHS);
}

export async function detectAreas(project) {
  const [repo] = await projectPaths(project);
  const dirs = await walkDirs(resolve(repo));
  const areas = [];
  for (const kind of AREA_KINDS) {
    // "src" solo cuenta como Lógica si no hay nada más específico.
    // Lo que cuelga de docs/ (manuales, repos de referencia…) solo cuenta para Contenido.
    const hits = dirs.filter(
      (d) =>
        kind.match.test(d.name) &&
        !(kind.id === 'code' && d.name.toLowerCase() === 'src') &&
        (kind.id === 'content' || !/^docs?\//i.test(d.rel)),
    );
    let paths = shallowest(hits.map((d) => d.rel));
    if (kind.id === 'code' && paths.length === 0 && dirs.some((d) => d.rel === 'src')) paths = ['src'];
    if (paths.length) areas.push({ id: kind.id, label: kind.label, icon: kind.icon, paths });
  }
  const configFiles = (await readdir(repo).catch(() => [])).filter((f) => CONFIG_FILES.test(f)).slice(0, MAX_PATHS);
  if (configFiles.length) areas.push({ id: 'config', label: 'Configuración', icon: '⚙️', paths: configFiles });
  if (areas.length === 0) areas.push({ id: 'all', label: 'Todo el proyecto', icon: '🏠', paths: ['.'] });
  return areas;
}

export async function getAreas(project) {
  try {
    return JSON.parse(await readFile(areasPath(project), 'utf8')).areas;
  } catch {
    if (!existsSync(join(root(), 'data', 'projects', `${project}.md`))) return [];
    const areas = await detectAreas(project);
    await saveAreas(project, areas);
    return areas;
  }
}

const slug = (t) => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'area';

export async function saveAreas(project, areas) {
  const clean = [];
  for (const a of [].concat(areas ?? []).slice(0, 8)) {
    const label = String(a.label ?? '').trim().slice(0, 40);
    if (!label) continue;
    const paths = [].concat(a.paths ?? [])
      .map((p) => String(p).trim().replace(/^\.?\/+/, '').replace(/\/+$/, '') || '.')
      .filter((p) => p && !p.includes('..'))
      .slice(0, 20);
    let id = a.id ? slug(a.id) : slug(label);
    while (clean.some((c) => c.id === id)) id = `${id}-2`;
    clean.push({ id, label, icon: String(a.icon ?? '🏠').slice(0, 4), paths: paths.length ? paths : ['.'] });
  }
  if (clean.length === 0) throw Object.assign(new Error('Una ciudad necesita al menos una casa'), { status: 400 });
  await mkdir(join(root(), 'data', 'areas'), { recursive: true });
  await writeFile(areasPath(project), `${JSON.stringify({ areas: clean }, null, 2)}\n`);
  return clean;
}

// ¿Está un archivo (ruta relativa al repo) dentro de una casa?
export const inArea = (area, rel) => area.paths.some((p) => p === '.' || rel === p || rel.startsWith(`${p}/`));
