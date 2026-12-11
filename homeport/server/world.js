import { config } from './config.js';
import { docker } from './docker.js';
import { proxmox } from './proxmox.js';
import { demoDocker, demoProxmox } from './demo.js';

export const dockerApi = config.demo ? demoDocker : docker;
export const pveApi = config.demo ? demoProxmox : config.pve ? proxmox : null;

// Etiquetas que se respetan (las de Homepage también, para migrar sin reetiquetar):
//   homeport.city / homepage.group    → ciudad
//   homeport.name / homepage.name     → nombre de la casa
//   homeport.url  / homepage.href     → enlace
//   homeport.icon / homepage.icon     → emoji o icono
//   homeport.hide=true                → no aparece
const label = (c, ...keys) => keys.map((k) => c.labels[k]).find(Boolean);

// Función de cada contenedor, para darle forma en el mapa: datos (silo), web (torre) u otra cosa (casa).
const DATA_RE = /(mariadb|mysql|postgres|mongo|redis|valkey|memcached|influx|sqlite|couch|elastic)/i;
const WEB_RE = /(nginx|php|apache|httpd|wordpress|node|caddy|traefik|web|next|nuxt|vite|deno|bun)/i;
export const roleOf = (c) => (DATA_RE.test(c.image) || DATA_RE.test(c.name) ? 'data' : WEB_RE.test(c.image) || WEB_RE.test(c.name) ? 'web' : 'tool');

function toHouse(c) {
  const busy = c.state === 'running' && c.cpu >= config.busyCpu;
  let condition = 'ok';
  if (c.state === 'restarting' || c.health === 'starting') condition = 'restarting';
  else if (c.state !== 'running') condition = 'down';
  else if (c.health === 'unhealthy') condition = 'warn';
  return {
    id: c.id,
    name: label(c, 'homeport.name', 'homepage.name') || c.name,
    container: c.name,
    image: c.image,
    icon: label(c, 'homeport.icon') || null,
    state: c.state,
    status: c.status,
    health: c.health,
    condition,
    busy,
    cpu: Math.round(c.cpu * 10) / 10,
    memMB: Math.round(c.memMB),
    url: label(c, 'homeport.url', 'homepage.href') || null,
    port: c.ports[0] ?? null,
    role: roleOf(c),
    mounts: c.mounts ?? [],
    rxRate: Math.round(c.rxRate ?? 0),
    txRate: Math.round(c.txRate ?? 0),
  };
}

const WORST = ['ok', 'restarting', 'warn', 'down'];

async function build() {
  const errors = [];
  const [containers, node, guests, storages, tasks] = await Promise.all([
    dockerApi.containers().catch((e) => (errors.push(`Docker: ${e.message}`), [])),
    pveApi?.nodeStatus().catch((e) => (errors.push(`Proxmox: ${e.message}`), null)),
    pveApi?.guests().catch(() => []),
    pveApi?.storages().catch(() => []),
    pveApi?.activeTasks().catch(() => []),
  ]);

  // Sin etiqueta ni proyecto de Compose, los contenedores que comparten prefijo (sangar-web, sangar-db)
  // forman la misma ciudad. Un prefijo que solo tiene un contenedor no agrupa (code-server sigue siendo code-server).
  const visible = containers.filter((c) => label(c, 'homeport.hide') !== 'true');
  const prefix = (c) => c.name.split(/[-_]/)[0];
  const prefixCount = new Map();
  for (const c of visible) prefixCount.set(prefix(c), (prefixCount.get(prefix(c)) ?? 0) + 1);

  const byCity = new Map();
  for (const c of visible) {
    const cityId = label(c, 'homeport.city', 'homepage.group', 'com.docker.compose.project') || (prefixCount.get(prefix(c)) > 1 ? prefix(c) : c.name);
    if (!byCity.has(cityId)) byCity.set(cityId, []);
    byCity.get(cityId).push(toHouse(c));
  }

  const cities = [...byCity.entries()]
    .map(([id, houses]) => {
      houses.sort((a, b) => a.name.localeCompare(b.name));
      const condition = houses.map((h) => h.condition).reduce((a, b) => (WORST.indexOf(b) > WORST.indexOf(a) ? b : a), 'ok');
      // Una ciudad entera parada cuenta como "down"; si solo cae una casa, la ciudad queda en "warn".
      const allDown = houses.every((h) => h.condition === 'down');
      return {
        id,
        name: id,
        houses,
        condition: condition === 'down' && !allDown ? 'warn' : condition,
        busy: houses.some((h) => h.busy),
        cpu: Math.round(houses.reduce((s, h) => s + h.cpu, 0) * 10) / 10,
        memMB: houses.reduce((s, h) => s + h.memMB, 0),
        rxRate: houses.reduce((s, h) => s + h.rxRate, 0),
        txRate: houses.reduce((s, h) => s + h.txRate, 0),
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));

  const vault = storages?.find((s) => s.id === config.backupStorage) ?? null;

  return {
    demo: config.demo,
    generatedAt: Date.now(),
    errors,
    node: node ?? null,
    guests: guests ?? [],
    storages: storages ?? [],
    vault: vault ? { ...vault, id: config.backupStorage } : { id: config.backupStorage, used: null, total: null, active: false },
    backupVmids: config.backupVmids,
    tasks: (tasks ?? []).filter((t) => t.type === 'vzdump'),
    cities,
  };
}

// Caché corta: las stats de Docker tardan ~1-2 s por contenedor y varios clientes pueden pedir a la vez.
let cache = null;
let inflight = null;
export async function getWorld({ maxAgeMs = 4000 } = {}) {
  if (cache && Date.now() - cache.generatedAt < maxAgeMs) return cache;
  inflight ??= build().finally(() => (inflight = null));
  cache = await inflight;
  return cache;
}
