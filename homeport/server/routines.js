import { randomUUID } from 'node:crypto';
import { config } from './config.js';
import { readJson, writeJson } from './store.js';
import { startMission, MISSION_TYPES } from './missions.js';

// Rutinas: misiones que salen solas. Formatos de horario (hora local del contenedor, TZ):
//   "cada 30m" · "cada 6h" · "diario 03:30" · "lunes 04:00" (cualquier día de la semana)

const FILE = 'routines.json';
const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function parseSchedule(text) {
  const s = norm(String(text || ''));
  let m = s.match(/^cada (\d+)\s*(m|min|h)$/);
  if (m) {
    const ms = Number(m[1]) * (m[2] === 'h' ? 3600000 : 60000);
    if (ms < 5 * 60000) throw new Error('El intervalo mínimo es de 5 minutos');
    return { kind: 'interval', ms };
  }
  m = s.match(/^(diario|[a-z]+) (\d{1,2}):(\d{2})$/);
  if (m) {
    const [h, min] = [Number(m[2]), Number(m[3])];
    if (h > 23 || min > 59) throw new Error('Hora no válida');
    if (m[1] === 'diario') return { kind: 'daily', h, min };
    const dow = DAYS.map(norm).indexOf(m[1]);
    if (dow === -1) throw new Error(`Día desconocido: ${m[1]}`);
    return { kind: 'weekly', dow, h, min };
  }
  throw new Error('Horario no válido. Usa «cada 30m», «cada 6h», «diario 03:30» o «lunes 04:00»');
}

export function nextRun(routine, from = Date.now()) {
  const p = parseSchedule(routine.schedule);
  if (p.kind === 'interval') return (routine.lastRun ?? from - p.ms) + p.ms;
  const d = new Date(from);
  d.setSeconds(0, 0);
  d.setHours(p.h, p.min);
  if (p.kind === 'weekly') d.setDate(d.getDate() + ((p.dow - d.getDay() + 7) % 7));
  if (d.getTime() <= from) d.setDate(d.getDate() + (p.kind === 'weekly' ? 7 : 1));
  return d.getTime();
}

const SEED = [
  { name: 'Patrulla horaria', type: 'patrol', target: '*', params: {}, schedule: 'cada 1h' },
  { name: 'Buscar errores de la noche', type: 'search', target: '*', params: { term: 'error', hours: 12 }, schedule: 'diario 08:00' },
  { name: 'Copia del servidor del domingo', type: 'backup', target: config.backupStorage, params: {}, schedule: 'domingo 03:30' },
  { name: 'Copia nocturna de todos los proyectos', type: 'snapshot', target: '*', params: { keep: 7 }, schedule: 'diario 04:00' },
];

let routines = null;

async function load() {
  if (routines) return routines;
  routines = await readJson(FILE, null);
  if (!routines) {
    // Las de ejemplo arrancan apagadas fuera del modo demo: se encienden desde el panel.
    routines = SEED.map((r) => ({ id: randomUUID(), ...r, enabled: config.demo, lastRun: null, lastMission: null, createdAt: Date.now() }));
    await writeJson(FILE, routines);
  }
  return routines;
}

const persist = () => writeJson(FILE, routines);
const view = (r) => ({ ...r, nextRun: r.enabled ? nextRun(r) : null });

export async function listRoutines() {
  return (await load()).map(view);
}

export async function createRoutine(input) {
  await load();
  if (!MISSION_TYPES[input.type]) throw Object.assign(new Error('Tipo de misión desconocido'), { status: 400 });
  try {
    parseSchedule(input.schedule);
  } catch (e) {
    throw Object.assign(e, { status: 400 });
  }
  if (input.type === 'search' && !String(input.params?.term || '').trim()) throw Object.assign(new Error('La búsqueda necesita un término'), { status: 400 });
  const r = {
    id: randomUUID(),
    name: String(input.name || MISSION_TYPES[input.type].label).slice(0, 60),
    type: input.type,
    target: input.target || '*',
    params: input.params ?? {},
    schedule: input.schedule,
    enabled: true,
    lastRun: null,
    lastMission: null,
    createdAt: Date.now(),
  };
  routines.push(r);
  await persist();
  return view(r);
}

export async function updateRoutine(id, patch) {
  await load();
  const r = routines.find((x) => x.id === id);
  if (!r) throw Object.assign(new Error('Rutina no encontrada'), { status: 404 });
  if (patch.schedule !== undefined) {
    try {
      parseSchedule(patch.schedule);
    } catch (e) {
      throw Object.assign(e, { status: 400 });
    }
    r.schedule = patch.schedule;
  }
  if (patch.enabled !== undefined) r.enabled = Boolean(patch.enabled);
  if (patch.name !== undefined) r.name = String(patch.name).slice(0, 60);
  if (patch.params !== undefined && typeof patch.params === 'object') r.params = { ...r.params, ...patch.params };
  await persist();
  return view(r);
}

export async function deleteRoutine(id) {
  await load();
  routines = routines.filter((x) => x.id !== id);
  await persist();
}

async function fire(r) {
  r.lastRun = Date.now();
  try {
    const m = await startMission({ type: r.type, target: r.target, params: r.params, source: `routine:${r.id}` });
    r.lastMission = m.code;
  } catch (e) {
    r.lastMission = `✗ ${e.message}`;
  }
  await persist();
}

export async function runRoutineNow(id) {
  await load();
  const r = routines.find((x) => x.id === id);
  if (!r) throw Object.assign(new Error('Rutina no encontrada'), { status: 404 });
  await fire(r);
  return view(r);
}

export function startScheduler() {
  const tick = async () => {
    for (const r of await load()) {
      if (!r.enabled) continue;
      try {
        // Para horarios fijos: toca si la próxima ejecución desde la última ya ha pasado.
        const due = nextRun(r, r.lastRun ?? r.createdAt);
        if (due <= Date.now()) await fire(r);
      } catch (e) {
        console.error(`[rutinas] ${r.name}: ${e.message}`);
      }
    }
  };
  setInterval(tick, 30000);
  setTimeout(tick, 5000);
}
