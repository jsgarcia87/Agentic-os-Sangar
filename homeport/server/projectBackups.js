import { spawn } from 'node:child_process';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join, relative } from 'node:path';
import { config } from './config.js';
import { dockerApi } from './world.js';

// Copias de proyecto: un .tar.gz por proyecto (ciudad) con
//   · las carpetas y volúmenes que usan sus contenedores (leídos en solo lectura desde /host),
//   · un volcado SQL de cada base de datos (mariadb/mysql/postgres), hecho con exec dentro del propio
//     contenedor para que la copia sea coherente y la contraseña no salga de su entorno,
//   · un manifest.json que explica qué hay dentro.
// Se guardan en BACKUP_DIR/<proyecto>/<proyecto>-AAAAMMDD-HHMM.tar.gz y se conservan las últimas N.

const SAFE = /^[a-z0-9][a-z0-9._-]*$/i;
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'proyecto';
const stamp = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};
const human = (bytes) => (bytes > 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes > 1e6 ? `${Math.round(bytes / 1e6)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`);

const SKIP_SOURCES = [/docker\.sock$/, /^\/var\/run\//, /^\/run\//, /^\/proc\//, /^\/sys\//, /^\/dev\//];

function dumpCommand(image) {
  if (/postgres/i.test(image)) return ['sh', '-c', 'exec pg_dumpall -U "${POSTGRES_USER:-postgres}"'];
  if (/mariadb|mysql/i.test(image)) {
    return [
      'sh',
      '-c',
      'P="${MARIADB_ROOT_PASSWORD:-$MYSQL_ROOT_PASSWORD}"; if command -v mariadb-dump >/dev/null 2>&1; then D=mariadb-dump; else D=mysqldump; fi; exec $D -uroot -p"$P" --all-databases --single-transaction --routines --events',
    ];
  }
  return null;
}

// Directorio de datos de cada motor: si el volcado sale bien, sus ficheros en bruto no se copian.
const RAW_DATA_DIRS = ['/var/lib/mysql', '/var/lib/postgresql/data', '/var/lib/postgresql'];

function run(cmd, args) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args);
    let err = '';
    p.stderr.on('data', (d) => (err += d).length > 4000 && (err = err.slice(-4000)));
    p.on('close', (code) => resolve({ code, err: err.trim() }));
    p.on('error', (e) => resolve({ code: -1, err: e.message }));
  });
}

async function writeDump(house, file, log) {
  if (config.demo) {
    await writeFile(file, `-- Volcado de ejemplo de ${house.container}\nCREATE DATABASE demo;\n`);
    return true;
  }
  const cmd = dumpCommand(house.image);
  const out = createWriteStream(file);
  try {
    const { exitCode, stderr } = await dockerApi.exec(house.id, cmd, out);
    await new Promise((r) => out.end(r));
    const size = (await stat(file)).size;
    if (exitCode !== 0 || size === 0) {
      log(`  ✗ volcado de ${house.container} (${exitCode}): ${stderr.split('\n').filter((l) => !/insecure|Using a password/i.test(l)).slice(-1)[0] ?? 'sin salida'}`);
      return false;
    }
    log(`  ✓ volcado de ${house.container}: ${human(size)}`);
    return true;
  } catch (e) {
    out.destroy();
    log(`  ✗ volcado de ${house.container}: ${e.message}`);
    return false;
  }
}

// Marca que se pone a mano en la carpeta del NAS. Si falta, la carpeta de copias no es la del NAS
// (por ejemplo, el montaje no se hizo y Docker creó una vacía en el disco de CT100): no se copia ahí.
export const MARKER = '.homeport-destino';
async function assertDestination() {
  if (config.demo) return;
  if (!existsSync(join(config.backupDir, MARKER))) {
    throw new Error(`La carpeta de copias (${config.backupDir}) no tiene la marca ${MARKER}: no parece el NAS. Revisa el montaje antes de copiar.`);
  }
}

export async function snapshotOne(projectId, houses, log) {
  await assertDestination();
  const project = slug(projectId);
  const destDir = join(config.backupDir, project);
  await mkdir(destDir, { recursive: true });
  const work = await mkdtemp(join(config.backupDir, '.trabajo-'));
  const manifest = { project: projectId, createdAt: new Date().toISOString(), homeport: true, containers: [], folders: [], databases: [], skipped: [] };

  try {
    // 1 · Bases de datos
    const dumped = new Set();
    for (const h of houses) {
      manifest.containers.push({ name: h.container, image: h.image, state: h.state });
      if (h.role !== 'data' || h.state !== 'running' || !dumpCommand(h.image)) continue;
      await mkdir(join(work, 'db'), { recursive: true });
      const file = join(work, 'db', `${slug(h.container)}.sql`);
      if (await writeDump(h, file, log)) {
        dumped.add(h.id);
        manifest.databases.push({ container: h.container, file: `db/${basename(file)}` });
      } else {
        await rm(file, { force: true });
      }
    }

    // 2 · Carpetas y volúmenes
    let sources = [];
    for (const h of houses) {
      for (const m of h.mounts ?? []) {
        if (!m.source || SKIP_SOURCES.some((re) => re.test(m.source))) continue;
        if (dumped.has(h.id) && RAW_DATA_DIRS.includes(m.destination)) {
          manifest.skipped.push({ source: m.source, reason: 'base de datos copiada como volcado SQL' });
          continue;
        }
        sources.push(m.source);
      }
    }
    // Quita duplicados y rutas que ya están dentro de otra que se copia.
    sources = [...new Set(sources)].sort();
    sources = sources.filter((s, i) => !sources.some((o, j) => j !== i && s.startsWith(`${o}/`)));

    const present = [];
    for (const s of sources) {
      const inside = join(config.hostRoot, s);
      if (config.demo || existsSync(inside)) {
        present.push(s);
        manifest.folders.push(s);
      } else manifest.skipped.push({ source: s, reason: 'no visible desde Homeport (falta montarla en /host)' });
    }
    for (const sk of manifest.skipped) log(`  · ${sk.source}: ${sk.reason}`);

    if (!present.length && !dumped.size) throw new Error('No hay carpetas ni bases de datos que copiar en este proyecto');

    await writeFile(join(work, 'manifest.json'), JSON.stringify(manifest, null, 2));

    // 3 · Empaquetar (GNU tar: un -C por origen). Código 1 = "un fichero cambió mientras se leía": se acepta.
    const file = `${project}-${stamp()}.tar.gz`;
    const partial = join(destDir, `.${file}.partial`);
    const args = ['-czf', partial, '--warning=no-file-changed', '--ignore-failed-read', '-C', work, '.'];
    if (!config.demo && present.length) args.push('-C', config.hostRoot, ...present.map((s) => relative('/', s)));
    log(`Empaquetando ${present.length} ${present.length === 1 ? 'carpeta' : 'carpetas'} y ${dumped.size} ${dumped.size === 1 ? 'base de datos' : 'bases de datos'}…`);
    const { code, err } = await run('tar', args);
    if (code !== 0 && code !== 1) {
      await rm(partial, { force: true });
      throw new Error(`tar terminó con ${code}: ${err.split('\n').slice(-1)[0]}`);
    }
    await rename(partial, join(destDir, file));
    const size = (await stat(join(destDir, file))).size;
    log(`  ✓ ${file} · ${human(size)}`);
    return { project, file, size, folders: present.length, databases: dumped.size, skipped: manifest.skipped.length };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

export async function prune(projectId, keep) {
  const files = (await listBackups()).filter((b) => b.project === slug(projectId));
  for (const b of files.slice(Math.max(1, keep))) await rm(join(config.backupDir, b.project, b.file), { force: true });
  return Math.max(0, files.length - Math.max(1, keep));
}

export async function listBackups() {
  const out = [];
  const dirs = await readdir(config.backupDir, { withFileTypes: true }).catch(() => []);
  for (const d of dirs) {
    if (!d.isDirectory() || d.name.startsWith('.')) continue;
    for (const f of await readdir(join(config.backupDir, d.name)).catch(() => [])) {
      if (!f.endsWith('.tar.gz') || f.startsWith('.')) continue;
      const st = await stat(join(config.backupDir, d.name, f)).catch(() => null);
      if (st) out.push({ project: d.name, file: f, size: st.size, date: st.mtimeMs });
    }
  }
  return out.sort((a, b) => b.date - a.date);
}

// Ruta de descarga segura: solo nombres simples dentro de BACKUP_DIR.
export function backupPath(project, file) {
  if (!SAFE.test(project) || !SAFE.test(file) || !file.endsWith('.tar.gz')) return null;
  return join(config.backupDir, project, file);
}

export async function storageInfo() {
  const ok = config.demo ? await mkdir(config.backupDir, { recursive: true }).then(() => true).catch(() => false) : existsSync(join(config.backupDir, MARKER));
  return { dir: config.backupDir, writable: ok };
}

export { slug as projectSlug, human as humanSize };
