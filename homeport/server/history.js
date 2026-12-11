import { readFile } from 'node:fs/promises';
import { config } from './config.js';
import { getWorld } from './world.js';
import { demoCores, smoothWave as wave } from './demo.js';

// Historial en memoria de los últimos 15 minutos, una muestra cada 5 s.
// Los núcleos salen de /proc/stat: dentro de Docker se ve el del servidor físico, no el de CT100.

export const SAMPLE_MS = 5000;
const KEEP = 180;
const samples = [];

let prevStat = null;
async function readCores() {
  const text = await readFile('/proc/stat', 'utf8');
  const rows = text
    .split('\n')
    .filter((l) => /^cpu\d+ /.test(l))
    .map((l) => l.trim().split(/\s+/).slice(1).map(Number));
  const now = rows.map((v) => ({ idle: v[3] + (v[4] || 0), total: v.reduce((a, b) => a + b, 0) }));
  const prev = prevStat;
  prevStat = now;
  if (!prev || prev.length !== now.length) return null;
  return now.map((c, i) => {
    const total = c.total - prev[i].total;
    return total > 0 ? Math.round((1 - (c.idle - prev[i].idle) / total) * 1000) / 10 : 0;
  });
}


function toSample(t, world, cores) {
  const cities = {};
  const houses = {};
  for (const c of world.cities) {
    cities[c.id] = c.cpu;
    for (const h of c.houses) houses[h.id] = h.cpu;
  }
  return {
    t,
    cores,
    cpu: world.node ? Math.round(world.node.cpu * 10) / 10 : null,
    mem: world.node ? Math.round((world.node.memUsed / world.node.memTotal) * 1000) / 10 : null,
    cities,
    houses,
  };
}

async function sample() {
  try {
    const world = await getWorld({ maxAgeMs: 0 });
    const cores = config.demo ? demoCores(Date.now()) : await readCores().catch(() => null);
    const s = toSample(Date.now(), world, cores);
    if (config.demo) s.cpu = Math.round((cores.reduce((a, b) => a + b, 0) / cores.length) * 10) / 10;
    samples.push(s);
    if (samples.length > KEEP) samples.shift();
  } catch (e) {
    console.error('[historial]', e.message);
  }
}

// En demo se rellenan los 15 minutos anteriores para que las gráficas se vean desde el principio.
async function prefillDemo() {
  const world = await getWorld({ maxAgeMs: 0 });
  const now = Date.now();
  for (let i = KEEP - 1; i > 0; i--) {
    const t = now - i * SAMPLE_MS;
    const s = toSample(t, world, demoCores(t));
    s.cpu = Math.round(s.cores.reduce((a, b) => a + b, 0) / s.cores.length * 10) / 10;
    s.mem = Math.round((31 + 3 * Math.sin(t / 90000)) * 10) / 10;
    for (const id of Object.keys(s.houses)) s.houses[id] = Math.round(wave(t / 1000, id.length + id.charCodeAt(id.length - 1), s.houses[id] * 0.7, Math.max(1, s.houses[id] * 0.6), 30) * 10) / 10;
    for (const c of world.cities) s.cities[c.id] = Math.round(c.houses.reduce((a, h) => a + s.houses[h.id], 0) * 10) / 10;
    samples.push(s);
  }
}

export function startHistory() {
  (config.demo ? prefillDemo() : readCores().catch(() => null)).finally(() => {
    sample();
    setInterval(sample, SAMPLE_MS);
  });
}

// Formato por columnas: menos peso que una lista de objetos y listo para pintar.
export function getHistory() {
  const ids = (key) => [...new Set(samples.flatMap((s) => Object.keys(s[key])))];
  const coreCount = samples.reduce((n, s) => Math.max(n, s.cores?.length ?? 0), 0);
  return {
    step: SAMPLE_MS,
    t: samples.map((s) => s.t),
    cpu: samples.map((s) => s.cpu),
    mem: samples.map((s) => s.mem),
    cores: Array.from({ length: coreCount }, (_, i) => samples.map((s) => s.cores?.[i] ?? null)),
    cities: Object.fromEntries(ids('cities').map((id) => [id, samples.map((s) => s.cities[id] ?? null)])),
    houses: Object.fromEntries(ids('houses').map((id) => [id, samples.map((s) => s.houses[id] ?? null)])),
  };
}
