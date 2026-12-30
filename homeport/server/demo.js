// Datos de ejemplo para ver Homeport sin Docker ni Proxmox (DEMO=1 o sin configurar).
// Imitan un CT100 con los servicios típicos del estudio; la CPU oscila para que haya actividad.

const now = () => Date.now() / 1000;
const wave = (seed, base, amp, period) => Math.max(0, base + amp * Math.sin(now() / period + seed));

const CONTAINERS = [
  { name: 'homepage', city: 'Panel', image: 'ghcr.io/gethomepage/homepage', port: 3000, mem: 90, cpu: [1, 1, 20] },
  { name: 'uptime-kuma', city: 'Panel', image: 'louislam/uptime-kuma:1', port: 3001, mem: 140, cpu: [2, 2, 15] },
  { name: 'dozzle', city: 'Panel', image: 'amir20/dozzle', port: 8080, mem: 35, cpu: [0.5, 0.5, 9] },
  { name: 'taskoria-web', city: 'taskoria', image: 'nginx:alpine', port: 8081, mem: 25, cpu: [1, 8, 23] },
  { name: 'taskoria-api', city: 'taskoria', image: 'php:8.3-apache', port: 8082, mem: 160, cpu: [6, 14, 31] },
  { name: 'taskoria-db', city: 'taskoria', image: 'mysql:8', mem: 420, cpu: [3, 4, 17], health: 'healthy' },
  { name: 'sangar-web', city: 'sangar-studio', image: 'wordpress:php8.3', port: 8090, mem: 210, cpu: [2, 3, 27] },
  { name: 'sangar-db', city: 'sangar-studio', image: 'mariadb:11', mem: 310, cpu: [1, 2, 19] },
  { name: 'habitmon-web', city: 'habitmon', image: 'nginx:alpine', port: 8091, mem: 22, cpu: [0.5, 1, 13] },
  { name: 'habitmon-api', city: 'habitmon', image: 'php:8.3-apache', port: 8092, mem: 120, cpu: [1, 2, 11], health: 'unhealthy' },
  { name: 'workflow-engine', city: 'automatizacion', image: 'node:20-alpine', port: 3002, mem: 180, cpu: [2, 18, 41] },
  { name: 'redis', city: 'automatizacion', image: 'redis:7-alpine', mem: 12, cpu: [0.5, 1, 7] },
  { name: 'postgres', city: 'automatizacion', image: 'postgres:16-alpine', mem: 95, cpu: [1, 2, 21] },
  { name: 'eonara-staging', city: 'eonara', image: 'node:20-alpine', mem: 0, state: 'exited', status: 'Exited (0) 2 days ago' },
];

// Núcleos del servidor en demo: cuatro ondas distintas, una por núcleo.
export const smoothWave = (t, seed, base, amp, period) =>
  Math.max(0, Math.min(100, base + amp * Math.sin(t / period + seed) + amp * 0.35 * Math.sin(t / (period * 0.37) + seed * 2)));

export function demoCores(t) {
  return [0, 1, 2, 3].map((i) => Math.round(smoothWave(t / 1000, i * 1.9, [14, 9, 22, 6][i], [10, 7, 16, 5][i], 40 + i * 9) * 10) / 10);
}

const restarting = new Map(); // nombre → hasta cuándo

const LOG_SNIPPETS = [
  'GET /api/tasks 200 12ms',
  'POST /api/login 200 48ms',
  'GET /health 200 1ms',
  'WARN slow query (812ms): SELECT * FROM tasks WHERE user_id=?',
  'ERROR SQLSTATE[HY000] [2002] Connection refused',
  'GET /wp-admin/admin-ajax.php 200 95ms',
  'cache hit ratio 0.93',
  'ERROR upstream timed out (110: Connection timed out) while reading response header',
  'worker heartbeat ok',
  'POST /webhook/blog-published 202 7ms',
];

export const demoDocker = {
  async containers() {
    const t = Date.now();
    return CONTAINERS.map((c, i) => {
      const isRestarting = (restarting.get(c.name) ?? 0) > t;
      const state = isRestarting ? 'restarting' : c.state ?? 'running';
      const [base, amp, period] = c.cpu ?? [0, 0, 1];
      return {
        id: `demo${String(i).padStart(8, '0')}`,
        name: c.name,
        image: c.image,
        state,
        status: c.status ?? (isRestarting ? 'Restarting' : `Up 4 days${c.health ? ` (${c.health})` : ''}`),
        health: c.health ?? null,
        labels: { 'homeport.city': c.city },
        mounts: /mysql|mariadb|postgres/.test(c.image)
          ? [{ type: 'volume', source: `/var/lib/docker/volumes/${c.city}_db/_data`, destination: /postgres/.test(c.image) ? '/var/lib/postgresql/data' : '/var/lib/mysql' }]
          : [{ type: 'bind', source: `/opt/${c.city}/${c.name}`, destination: '/app' }],
        ports: c.port ? [c.port] : [],
        cpu: state === 'running' ? wave(i * 1.7, base, amp, period) : 0,
        // Tráfico de ejemplo: las webs reciben y envían; las bases de datos, menos.
        rxRate: state === 'running' && c.port ? wave(i * 2.3, 6000, 9000, period * 0.8) : state === 'running' ? wave(i, 800, 900, period) : 0,
        txRate: state === 'running' && c.port ? wave(i * 1.1, 14000, 20000, period * 0.6) : state === 'running' ? wave(i, 400, 500, period) : 0,
        memMB: state === 'running' ? c.mem : 0,
      };
    });
  },

  async logs(id, { sinceSec }) {
    const i = Number(id.replace('demo', ''));
    const lines = [];
    const start = Date.now() - sinceSec * 1000;
    for (let k = 0; k < 400; k++) {
      const ts = new Date(start + ((k + 0.5) / 400) * sinceSec * 1000).toISOString();
      lines.push(`${ts} ${LOG_SNIPPETS[(k * 7 + i * 3) % LOG_SNIPPETS.length]}`);
    }
    await new Promise((r) => setTimeout(r, 400 + Math.random() * 900));
    return lines;
  },

  async restart(id) {
    const c = CONTAINERS[Number(id.replace('demo', ''))];
    restarting.set(c.name, Date.now() + 6000);
    if (c.state === 'exited') Object.assign(c, { state: undefined, status: undefined, mem: 80, cpu: [1, 1, 20] });
    await new Promise((r) => setTimeout(r, 6000));
  },
};

const tasks = new Map(); // upid → { endsAt }

export const demoProxmox = {
  async nodeStatus() {
    const cores = demoCores(Date.now());
    return { name: 'pve', cpu: cores.reduce((a, b) => a + b, 0) / cores.length, memUsed: 5.1e9, memTotal: 16e9, uptime: 4 * 86400 + 80000, online: true };
  },
  async guests() {
    return [{ vmid: '100', name: 'CT100', type: 'lxc', status: 'running', cpu: wave(1, 4, 3, 25), memUsed: 4.6e9, memTotal: 8e9 }];
  },
  async storages() {
    return [
      { id: 'local', used: 15.4e9, total: 100e9, active: true, content: 'iso,vztmpl,backup' },
      { id: 'local-lvm', used: 50.3e9, total: 100e9, active: true, content: 'images,rootdir' },
      { id: 'raspi-backups', used: 109e9, total: 466e9, active: true, content: 'backup' },
    ];
  },
  async activeTasks() {
    return [];
  },
  async startBackup(vmids) {
    const upid = `UPID:pve:demo:${Date.now().toString(16)}:vzdump:${vmids.join(',')}:homeport@pve!dashboard:`;
    tasks.set(upid, { endsAt: Date.now() + 35000 });
    return upid;
  },
  async taskStatus(upid) {
    const running = (tasks.get(upid)?.endsAt ?? 0) > Date.now();
    return { running, ok: !running, exit: running ? null : 'OK' };
  },
  async taskLog() {
    return ['INFO: starting new backup job: vzdump 100 --storage raspi-backups --mode snapshot --compress zstd', 'INFO: Finished Backup of VM 100 (00:00:35)', 'INFO: Backup job finished successfully'];
  },
};
