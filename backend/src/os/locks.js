import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { config } from '../config.js';
import { listMissions, setAgentStatus } from './missions.js';

// El tablón: así se "comunican" las naves para no pisarse.
// Antes de editar un archivo, el hook scripts/lock-guard.mjs de la misión pide aquí la reserva:
//   - libre (o ya suyo) → se concede y, la primera vez, se guarda una instantánea del archivo
//     para poder deshacer la misión exactamente;
//   - reservado por otra misión → "busy": el hook espera su turno y vuelve a preguntar.
// Las reservas duran hasta que Jesús conserva o deshace la misión: si se soltaran al terminar,
// otro agente podría editar encima y "Deshacer" machacaría su trabajo.

const root = () => resolve(config.agenticOsRoot);
const locksPath = () => join(root(), 'data', 'locks.json');
const snapDir = (missionId) => join(root(), 'data', 'snapshots', missionId);

// Mutex en proceso: dos peticiones de reserva no pueden intercalar su lectura/escritura del tablón.
let queue = Promise.resolve();
const exclusive = (fn) => {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
};

async function readLocks() {
  try {
    return JSON.parse(await readFile(locksPath(), 'utf8'));
  } catch {
    return { locks: {} };
  }
}
const writeLocks = (board) => writeFile(locksPath(), `${JSON.stringify(board, null, 2)}\n`);

export async function readSnapshotIndex(missionId) {
  try {
    return JSON.parse(await readFile(join(snapDir(missionId), 'index.json'), 'utf8'));
  } catch {
    return { files: {} };
  }
}

async function snapshot(missionId, repo, file) {
  const index = await readSnapshotIndex(missionId);
  const rel = relative(repo, file);
  if (index.files[rel]) return; // ya tenemos el estado original
  await mkdir(snapDir(missionId), { recursive: true });
  const existed = existsSync(file);
  const blob = `${Object.keys(index.files).length}.bin`;
  if (existed) await writeFile(join(snapDir(missionId), blob), await readFile(file));
  index.files[rel] = { existed, blob: existed ? blob : null };
  await writeFile(join(snapDir(missionId), 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
}

export function claim({ missionId, file }) {
  return exclusive(async () => {
    const mission = (await listMissions(100)).find((m) => m.id === missionId);
    if (!mission || mission.kind !== 'work' || mission.status !== 'running') {
      return { status: 'denied', reason: 'Esta misión ya no está activa en el Agentic OS; no edites más archivos.' };
    }
    const repo = resolve(mission.repo);
    const abs = resolve(repo, String(file ?? ''));
    if (abs !== repo && !abs.startsWith(`${repo}/`)) {
      return { status: 'denied', reason: `Solo puedes editar archivos dentro de ${repo}.` };
    }

    const board = await readLocks();
    const lock = board.locks[abs];
    if (lock && lock.missionId !== missionId) {
      // Si la misión que lo tenía ya no existe o se cerró, la reserva está huérfana: se libera.
      const holder = (await listMissions(100)).find((m) => m.id === lock.missionId);
      if (holder && ['running', 'review'].includes(holder.status)) {
        await setAgentStatus(mission.agent, {
          status: 'working',
          mode: 'work',
          project: mission.project,
          area: mission.area,
          task: `Esperando turno: ${relative(repo, abs)}`,
          waitingOn: { agent: lock.agent, file: relative(repo, abs) },
        });
        return {
          status: 'busy',
          holder: lock.agent,
          reason:
            holder.status === 'review'
              ? `${lock.agent} cambió este archivo y Jesús aún no ha revisado sus cambios`
              : `${lock.agent} está editando este archivo`,
        };
      }
    }

    await snapshot(missionId, repo, abs);
    board.locks[abs] = { missionId, agent: mission.agent, project: mission.project, area: mission.area, since: new Date().toISOString() };
    await writeLocks(board);
    await setAgentStatus(mission.agent, {
      status: 'working',
      mode: 'work',
      project: mission.project,
      area: mission.area,
      task: `Trabajo: ${relative(repo, abs)}`,
    });
    return { status: 'granted' };
  });
}

export function releaseMission(missionId) {
  return exclusive(async () => {
    const board = await readLocks();
    for (const [file, lock] of Object.entries(board.locks)) {
      if (lock.missionId === missionId) delete board.locks[file];
    }
    await writeLocks(board);
  });
}

// Archivos reservados por una misión (rutas absolutas).
export async function lockedFiles(missionId) {
  const board = await readLocks();
  return Object.entries(board.locks).filter(([, l]) => l.missionId === missionId).map(([f]) => f);
}

// Suelta la reserva de archivos concretos (p. ej. los que el agente reservó pero no llegó a cambiar).
export function releaseFiles(missionId, files) {
  return exclusive(async () => {
    const board = await readLocks();
    for (const f of files) if (board.locks[f]?.missionId === missionId) delete board.locks[f];
    await writeLocks(board);
  });
}

export async function deleteSnapshots(missionId) {
  await rm(snapDir(missionId), { recursive: true, force: true });
}

export async function snapshotContent(missionId, rel) {
  const index = await readSnapshotIndex(missionId);
  const entry = index.files[rel];
  if (!entry?.existed) return null;
  return readFile(join(snapDir(missionId), entry.blob));
}

// Resumen para el panel: qué casa de qué ciudad tiene reservada cada agente.
export async function lockBoard() {
  const board = await readLocks();
  const byMission = {};
  for (const [file, l] of Object.entries(board.locks)) {
    const key = l.missionId;
    byMission[key] ??= { missionId: key, agent: l.agent, project: l.project, area: l.area, files: 0 };
    byMission[key].files += 1;
  }
  return Object.values(byMission);
}
