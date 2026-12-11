import { randomUUID } from 'node:crypto';
import { config } from './config.js';
import { readJson, writeJson } from './store.js';
import { dockerApi, getWorld, pveApi } from './world.js';
import { prune, snapshotOne } from './projectBackups.js';

// Una misión = una nave. Sale del puerto (el nodo de Proxmox), vuela a su destino, trabaja y vuelve.
// El servidor solo guarda estado y tiempos; la animación la calcula el cliente con startedAt/endedAt.

export const MISSION_TYPES = {
  backup: { prefix: 'BK', label: 'Copia del servidor' },
  snapshot: { prefix: 'PR', label: 'Copia de proyecto' },
  search: { prefix: 'SC', label: 'Búsqueda en logs' },
  restart: { prefix: 'RS', label: 'Reinicio' },
  patrol: { prefix: 'PT', label: 'Patrulla' },
};

const FILE = 'missions.json';
const KEEP = 60;
let state = { counter: 0, missions: [] };
let loaded = false;

async function load() {
  if (loaded) return;
  state = await readJson(FILE, state);
  // Lo que quedó a medias al reiniciar el servidor ya no tiene a nadie vigilándolo.
  for (const m of state.missions) if (m.status === 'running') Object.assign(m, { status: 'failed', endedAt: Date.now(), summary: 'Interrumpida al reiniciar Homeport' });
  loaded = true;
}

let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => writeJson(FILE, state).catch((e) => console.error('[missions] no se pudo guardar', e.message)), 300);
}

export async function listMissions() {
  await load();
  return state.missions;
}

export async function getMission(id) {
  await load();
  return state.missions.find((m) => m.id === id) ?? null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function resolveTarget(type, targetId) {
  if (type === 'backup') return { kind: 'vault', id: config.backupStorage, label: config.backupStorage };
  if (!targetId || targetId === '*') return { kind: 'all', id: '*', label: 'Todas las ciudades' };
  const world = await getWorld();
  const city = world.cities.find((c) => c.id === targetId);
  if (city) return { kind: 'city', id: city.id, label: city.name };
  for (const c of world.cities) {
    const h = c.houses.find((x) => x.id === targetId);
    if (h) return { kind: 'house', id: h.id, city: c.id, label: `${h.name} · ${c.name}` };
  }
  throw Object.assign(new Error(`No existe el destino «${targetId}»`), { status: 404 });
}

async function housesFor(target) {
  const world = await getWorld({ maxAgeMs: 0 });
  const all = world.cities.flatMap((c) => c.houses.map((h) => ({ ...h, city: c.id })));
  if (target.kind === 'city') return all.filter((h) => h.city === target.id);
  if (target.kind === 'house') return all.filter((h) => h.id === target.id);
  return all;
}

const RUNNERS = {
  // Copia de uno o de todos los proyectos, de uno en uno para no saturar el servidor.
  async snapshot(m) {
    const keep = Math.min(Math.max(Number(m.params.keep) || config.keepDefault, 1), 60);
    const houses = await housesFor(m.target);
    const byCity = new Map();
    for (const h of houses) (byCity.get(h.city) ?? byCity.set(h.city, []).get(h.city)).push(h);
    const done = [];
    const failed = [];
    for (const [city, list] of byCity) {
      m.at = city;
      m.log.push(`${city}:`);
      save();
      try {
        const r = await snapshotOne(city, list, (line) => (m.log.push(line), save()));
        const removed = await prune(city, keep);
        if (removed) m.log.push(`  · ${removed} ${removed === 1 ? 'copia antigua borrada' : 'copias antiguas borradas'} (se conservan ${keep})`);
        done.push(r);
      } catch (e) {
        m.log.push(`  ✗ ${e.message}`);
        failed.push(city);
      }
      save();
    }
    const total = done.reduce((a, r) => a + r.size, 0);
    const mb = total > 1e9 ? `${(total / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(total / 1e6))} MB`;
    if (!done.length) throw new Error(`No se pudo copiar ${failed.join(', ')}`);
    return {
      summary:
        done.length === 1 && !failed.length
          ? `Copia de ${done[0].project} guardada: ${mb}`
          : `${done.length} ${done.length === 1 ? 'proyecto copiado' : 'proyectos copiados'} (${mb})${failed.length ? `; fallaron: ${failed.join(', ')}` : ''}`,
      result: { files: done },
      failed: failed.length > 0,
    };
  },

  async backup(m) {
    if (!pveApi) throw new Error('Proxmox no está configurado (PVE_URL, PVE_TOKEN_ID, PVE_TOKEN_SECRET)');
    const vmids = m.params.vmids?.length ? m.params.vmids : config.backupVmids;
    m.log.push(`vzdump ${vmids.join(',')} → ${config.backupStorage}`);
    m.upid = await pveApi.startBackup(vmids);
    save();
    for (;;) {
      await sleep(4000);
      const s = await pveApi.taskStatus(m.upid);
      if (s.running) continue;
      const tail = await pveApi.taskLog(m.upid).catch(() => []);
      m.log.push(...tail.slice(-12));
      if (!s.ok) throw new Error(`vzdump terminó con «${s.exit}»`);
      return { summary: `Copia de ${vmids.join(', ')} guardada en ${config.backupStorage}` };
    }
  },

  async search(m) {
    const term = String(m.params.term || '').trim();
    if (!term) throw new Error('Falta el término de búsqueda');
    const hours = Math.min(Number(m.params.hours) || 24, 24 * 14);
    const needle = term.toLowerCase();
    const houses = (await housesFor(m.target)).filter((h) => h.state !== 'created');
    const matches = [];
    let total = 0;
    for (const h of houses) {
      m.log.push(`Escaneando ${h.container}…`);
      m.at = h.city; // el cliente usa esto para mover la nave de ciudad en ciudad
      save();
      const lines = await dockerApi.logs(h.id, { sinceSec: hours * 3600 }).catch((e) => (m.log.push(`  ${h.container}: ${e.message}`), []));
      for (const line of lines) {
        if (!line.toLowerCase().includes(needle)) continue;
        total++;
        if (matches.length < 300) {
          const sp = line.indexOf(' ');
          matches.push({ house: h.name, city: h.city, time: line.slice(0, sp), line: line.slice(sp + 1).slice(0, 400) });
        }
      }
    }
    matches.sort((a, b) => b.time.localeCompare(a.time));
    const cities = [...new Set(matches.map((x) => x.city))];
    return {
      summary: total ? `${total} coincidencias de «${term}» en ${cities.length} ${cities.length === 1 ? 'ciudad' : 'ciudades'} (últimas ${hours} h)` : `Sin rastro de «${term}» en las últimas ${hours} h`,
      result: { term, hours, total, matches },
    };
  },

  async restart(m) {
    const houses = (await housesFor(m.target)).filter((h) => h.state !== 'created');
    if (!houses.length) throw new Error('No hay contenedores en ese destino');
    for (const h of houses) {
      m.log.push(`Reiniciando ${h.container}…`);
      save();
      await dockerApi.restart(h.id);
    }
    return { summary: `${houses.length === 1 ? houses[0].container : `${houses.length} contenedores`} reiniciado${houses.length === 1 ? '' : 's'}` };
  },

  async patrol(m) {
    const houses = (await housesFor(m.target)).filter((h) => h.url || h.port);
    const checks = [];
    for (const h of houses) {
      m.at = h.city;
      const url = h.url || `http://${config.patrolHost}:${h.port}`;
      const t0 = Date.now();
      let ok = false;
      let code = null;
      if (config.demo) {
        await sleep(350);
        ok = h.condition === 'ok';
        code = ok ? 200 : 502;
      } else {
        try {
          const res = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: 'manual' });
          code = res.status;
          ok = res.status < 500;
        } catch (e) {
          code = e.name === 'TimeoutError' ? 'timeout' : 'sin respuesta';
        }
      }
      checks.push({ house: h.name, city: h.city, url, ok, code, ms: Date.now() - t0 });
      m.log.push(`${ok ? '✓' : '✗'} ${h.name} ${code} (${Date.now() - t0} ms)`);
      save();
    }
    const failed = checks.filter((c) => !c.ok);
    return {
      summary: failed.length ? `${failed.length} de ${checks.length} servicios no responden: ${failed.map((c) => c.house).join(', ')}` : `${checks.length} servicios responden`,
      result: { checks },
      failed: failed.length > 0,
    };
  },
};

export async function startMission({ type, target, params = {}, source = 'manual' }) {
  await load();
  if (!RUNNERS[type]) throw Object.assign(new Error(`Tipo de misión desconocido: ${type}`), { status: 400 });
  if (type === 'backup' && state.missions.some((m) => m.type === 'backup' && m.status === 'running')) {
    throw Object.assign(new Error('Ya hay una copia del servidor en vuelo'), { status: 409 });
  }
  if (type === 'snapshot' && state.missions.some((m) => m.type === 'snapshot' && m.status === 'running')) {
    throw Object.assign(new Error('Ya hay una copia de proyecto en curso; espera a que termine'), { status: 409 });
  }
  const resolved = await resolveTarget(type, target);
  state.counter += 1;
  const m = {
    id: randomUUID(),
    code: `${MISSION_TYPES[type].prefix}-${String(state.counter).padStart(3, '0')}`,
    type,
    target: resolved,
    params,
    source,
    status: 'running',
    startedAt: Date.now(),
    endedAt: null,
    summary: null,
    result: null,
    log: [],
  };
  state.missions.unshift(m);
  state.missions = state.missions.slice(0, KEEP);
  save();

  RUNNERS[type](m)
    .then((out) => Object.assign(m, { status: out.failed ? 'failed' : 'done', summary: out.summary, result: out.result ?? null }))
    .catch((e) => Object.assign(m, { status: 'failed', summary: e.message }))
    .finally(() => {
      m.endedAt = Date.now();
      m.at = undefined;
      save();
    });
  return m;
}
