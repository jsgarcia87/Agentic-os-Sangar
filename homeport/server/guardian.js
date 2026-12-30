import { randomUUID } from 'node:crypto';
import { config } from './config.js';
import { readJson, writeJson } from './store.js';
import { dockerApi, getWorld } from './world.js';
import { getMission, startMission } from './missions.js';
import { DIAGNOSIS_VERSION, diagnose } from './medico.js';
import { notifyTelegram } from './telegram.js';

// Los tres agentes del servidor:
//   vigía     mira el estado cada pocos minutos y abre una incidencia cuando un fallo se repite (sin IA)
//   médico    lee los logs de cada incidencia nueva y propone causa y arreglo (solo lectura)
//   mecánico  reinicia el servicio cuando lo pides tú, comprueba que ha vuelto y para a los dos intentos

const FILE = 'incidents.json';
const KEEP = 80;
const CONFIRM_CHECKS = 2; // comprobaciones seguidas con el fallo antes de abrir (evita avisos al desplegar)
const REOPEN_MS = 30 * 60000; // si recae antes de esto, sigue siendo la misma incidencia
export const MAX_REPAIRS = 2;
const VERIFY_MS = config.demo ? 15000 : 90000;

let state = null;
const suspects = new Map(); // clave → comprobaciones seguidas con el fallo
const activity = {}; // agente → { project, task, mode, since } mientras trabaja
const last = {}; // agente → { project, task, at }
let lastCheck = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (status, msg) => Object.assign(new Error(msg), { status });

let loading = null;
function load() {
  loading ??= readJson(FILE, { incidents: [], ignored: [], apiUsage: {} }).then((s) => {
    state = { incidents: [], ignored: [], apiUsage: {}, ...s };
    // Lo que estaba a medias al apagar se retoma o se cierra.
    for (const i of state.incidents) if (i.repairing) i.repairing = false;
    return state;
  });
  return loading;
}

// Escrituras en fila: dos a la vez competirían por el mismo archivo temporal.
let writing = Promise.resolve();
const persist = () => (writing = writing.then(() => writeJson(FILE, state)).catch((e) => console.error('[guardián] no se pudo guardar', e.message)));

function begin(agent, project, task, mode = 'inspect') {
  activity[agent] = { project, task, mode, since: Date.now() };
}
function end(agent) {
  if (activity[agent]) last[agent] = { project: activity[agent].project, task: activity[agent].task, at: Date.now() };
  delete activity[agent];
}

// ── Vigía ──────────────────────────────────────────────────────────────────
const JUST_STARTED = /^Up (?:Less than a second|\d+ seconds?)\b/i;

export function problemsOf(world) {
  const out = [];
  for (const c of world.cities) {
    for (const h of c.houses) {
      const p = { key: h.container, city: c.id, house: h.name, container: h.container, containerId: h.id, image: h.image, dockerStatus: h.status };
      if (h.state === 'restarting' || (h.state === 'running' && JUST_STARTED.test(h.status))) out.push({ ...p, kind: 'loop', detail: 'Se reinicia una y otra vez' });
      else if (h.condition === 'down' && h.state !== 'created') out.push({ ...p, kind: 'down', detail: `Está parado (${h.status})` });
      else if (h.condition === 'warn') out.push({ ...p, kind: 'unhealthy', detail: 'Está en marcha, pero su comprobación de salud falla' });
    }
  }
  for (const s of world.storages ?? []) {
    const pct = s.active && s.total ? (s.used / s.total) * 100 : 0;
    if (pct >= config.vigia.diskPct) out.push({ key: `disk:${s.id}`, city: null, house: s.id, kind: 'disk', detail: `Almacenamiento al ${Math.round(pct)} %` });
  }
  for (const e of world.errors ?? []) {
    const name = e.split(':')[0];
    out.push({ key: `api:${name}`, city: null, house: name, kind: 'api', detail: `Homeport no puede consultarlo: ${e.slice(name.length + 1).trim().slice(0, 160)}` });
  }
  return out;
}

// Lo que no es un contenedor no tiene logs: el diagnóstico es fijo.
const FIXED = {
  disk: { cause: 'El almacenamiento está casi lleno.', fix: 'Borra copias antiguas o baja el número de copias que se conservan.' },
  api: { cause: 'El servicio no responde o Homeport no tiene acceso.', fix: 'Comprueba que está en marcha y que la dirección y el token del .env son correctos.' },
};

let checking = false;
export async function check() {
  if (checking) return;
  checking = true;
  try {
    await load();
    begin('vigia', null, 'Comprobando los servicios');
    const world = await getWorld({ maxAgeMs: 0 });
    const problems = problemsOf(world);
    const now = Date.now();
    lastCheck = now;
    const present = new Set(problems.map((p) => p.key));
    for (const k of suspects.keys()) if (!present.has(k)) suspects.delete(k);

    for (const p of problems) {
      if (state.ignored.includes(p.key)) continue;
      const open = state.incidents.find((i) => i.key === p.key && i.status === 'open');
      if (open) {
        Object.assign(open, { containerId: p.containerId, dockerStatus: p.dockerStatus, detail: p.detail, kind: p.kind });
        continue;
      }
      const n = (suspects.get(p.key) ?? 0) + 1;
      suspects.set(p.key, n);
      if (n < CONFIRM_CHECKS) continue;
      const recent = state.incidents.find((i) => i.key === p.key && i.status === 'resolved' && now - i.resolvedAt < REOPEN_MS);
      if (recent) {
        Object.assign(recent, p, { status: 'open', resolvedAt: null, relapses: (recent.relapses ?? 0) + 1 });
        continue;
      }
      const incident = { id: randomUUID(), ...p, status: 'open', openedAt: now, resolvedAt: null, relapses: 0, repairs: [], repairing: false, diagnosis: FIXED[p.kind] ? { engine: 'reglas', action: 'ninguna', confidence: 'media', notes: [], tail: [], at: now, ...FIXED[p.kind] } : null };
      state.incidents.unshift(incident);
      if (incident.diagnosis) announce(incident);
    }

    // Si Docker no contesta, no sabemos nada de los contenedores: no se da ninguno por arreglado.
    const blind = (world.errors ?? []).some((e) => e.startsWith('Docker'));
    for (const i of state.incidents) {
      if (i.status !== 'open' || i.repairing || present.has(i.key) || (blind && i.containerId)) continue;
      Object.assign(i, { status: 'resolved', resolvedAt: now });
      if (i.announced) notifyTelegram(`✅ ${i.house}: vuelve a estar bien.`);
    }
    state.incidents = [...state.incidents.filter((i) => i.status === 'open'), ...state.incidents.filter((i) => i.status !== 'open')].slice(0, KEEP);
    await persist();
  } catch (e) {
    console.error('[vigía]', e.message);
  } finally {
    end('vigia');
    checking = false;
  }
  attend();
}

// ── Médico ─────────────────────────────────────────────────────────────────
function announce(i) {
  i.announced = true;
  const d = i.diagnosis;
  notifyTelegram([`🔴 ${i.house}${i.city ? ` (${i.city})` : ''}: ${i.detail}`, `Causa (confianza ${d.confidence}): ${d.cause}`, `Arreglo: ${d.fix}`, d.action === 'reiniciar' ? 'Puedes reiniciarlo desde Incidencias, en Homeport.' : null].filter(Boolean).join('\n'));
}

async function examine(i) {
  begin('medico', i.city, `Leyendo los logs de ${i.house}`);
  try {
    // Un contenedor caído hace días no tiene logs de hoy: se piden las últimas líneas de los últimos 60 días.
    const lines = await dockerApi.logs(i.containerId, { sinceSec: 60 * 86400, tail: 400 }).catch(() => []);
    i.diagnosis = await diagnose(i, lines, state.apiUsage);
  } finally {
    end('medico');
  }
}

let attending = false;
async function attend() {
  if (attending) return;
  attending = true;
  try {
    // De uno en uno: el modelo local ocupa casi toda la CPU.
    for (let i; (i = state.incidents.find((x) => x.status === 'open' && (!x.diagnosis || (x.containerId && x.diagnosis.v !== DIAGNOSIS_VERSION)))); ) {
      try {
        await examine(i);
      } catch (e) {
        i.diagnosis = { engine: 'reglas', cause: 'No se pudo hacer el diagnóstico.', fix: 'Vuelve a intentarlo desde el panel.', action: 'ninguna', confidence: 'baja', notes: [e.message], tail: [], at: Date.now(), v: DIAGNOSIS_VERSION };
      }
      if (i.status === 'open' && !state.ignored.includes(i.key) && !i.announced) announce(i);
      await persist();
    }
  } finally {
    attending = false;
  }
}

async function openIncident(id) {
  await load();
  const i = state.incidents.find((x) => x.id === id);
  if (!i) throw fail(404, 'Incidencia no encontrada');
  if (i.status !== 'open') throw fail(409, 'Esa incidencia ya está cerrada');
  return i;
}

export async function rediagnose(id) {
  const i = await openIncident(id);
  if (!i.containerId) throw fail(400, 'Esta incidencia no tiene logs que leer');
  i.diagnosis = null;
  attend();
  return i;
}

// ── Mecánico ───────────────────────────────────────────────────────────────
export async function repair(id) {
  const i = await openIncident(id);
  if (!i.containerId) throw fail(400, 'Esto no se arregla con un reinicio');
  if (i.repairing) throw fail(409, 'El mecánico ya está con ello');
  if (i.repairs.length >= MAX_REPAIRS) throw fail(409, `Ya se ha reiniciado ${MAX_REPAIRS} veces sin éxito: hay que mirarlo a mano`);
  i.repairing = true;
  const attempt = { at: Date.now(), ok: null, note: 'Reiniciando…' };
  i.repairs.push(attempt);
  begin('mecanico', i.city, `Reiniciando ${i.house}`, 'work');
  run(i, attempt).catch((e) => Object.assign(attempt, { ok: false, note: e.message })).finally(async () => {
    i.repairing = false;
    end('mecanico');
    await persist();
  });
  await persist();
  return i;
}

const houseOf = async (container) => (await getWorld({ maxAgeMs: 0 })).cities.flatMap((c) => c.houses).find((h) => h.container === container);

async function run(i, attempt) {
  const house = await houseOf(i.container); // el id cambia si se recreó el contenedor
  if (!house) throw new Error('El contenedor ya no existe');
  const m = await startMission({ type: 'restart', target: house.id, source: 'mecanico' });
  attempt.mission = m.code;
  while ((await getMission(m.id))?.status === 'running') await sleep(500);
  const done = await getMission(m.id);
  if (done?.status !== 'done') throw new Error(done?.summary ?? 'El reinicio falló');

  // Dar por bueno un arranque exige verlo estable en varias lecturas seguidas, no solo encendido.
  attempt.note = 'Comprobando que aguanta…';
  const until = Date.now() + VERIFY_MS;
  let good = 0;
  while (Date.now() < until && good < 4) {
    await sleep(VERIFY_MS / 9);
    const h = await houseOf(i.container);
    good = h?.condition === 'ok' ? good + 1 : 0;
  }
  if (good < 4) throw new Error('Se reinició, pero no se mantiene en pie');
  Object.assign(attempt, { ok: true, note: 'Reiniciado y estable' });
  Object.assign(i, { status: 'resolved', resolvedAt: Date.now() });
  suspects.delete(i.key);
  if (i.announced) notifyTelegram(`✅ ${i.house}: reiniciado y estable.`);
}

// ── Parados a propósito ────────────────────────────────────────────────────
export async function setIgnored(key, ignored) {
  await load();
  if (typeof key !== 'string' || !key || key.length > 120) throw fail(400, 'Falta el servicio');
  state.ignored = state.ignored.filter((k) => k !== key);
  if (ignored) {
    state.ignored.push(key);
    for (const i of state.incidents) if (i.key === key && i.status === 'open') Object.assign(i, { status: 'ignored', resolvedAt: Date.now() });
  }
  suspects.delete(key);
  await persist();
  return listIncidents();
}

export async function listIncidents() {
  await load();
  return {
    incidents: state.incidents,
    ignored: state.ignored,
    lastCheck,
    everyMin: config.vigia.everyMin,
    maxRepairs: MAX_REPAIRS,
    engine: config.medico.engine === 'api' && config.medico.apiKey ? 'api' : 'local',
    telegram: Boolean(config.telegram),
  };
}

const CREW = [
  ['vigia', 'Vigila los servicios y abre una incidencia cuando un fallo se repite'],
  ['medico', 'Lee los logs de cada incidencia y propone causa y arreglo. No toca nada'],
  ['mecanico', 'Reinicia un servicio cuando se lo pides y comprueba que aguanta'],
];

export function crew() {
  return CREW.map(([id, description]) => {
    const a = activity[id];
    return {
      id,
      description,
      local: true,
      status: a ? 'working' : 'idle',
      project: a?.project ?? null,
      task: a?.task ?? null,
      mode: a?.mode ?? null,
      area: null,
      lastProject: last[id]?.project ?? null,
      lastTask: last[id]?.task ?? null,
      since: a || last[id] ? new Date(a?.since ?? last[id].at).toISOString() : null,
    };
  });
}

export function startGuardian() {
  if (!config.vigia.everyMin) return console.log('[vigía] apagado (VIGIA_MINUTOS=0)');
  const every = config.demo ? 8000 : config.vigia.everyMin * 60000;
  setTimeout(check, config.demo ? 2000 : 20000);
  setInterval(check, every);
}
