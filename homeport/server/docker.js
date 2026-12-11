import http from 'node:http';
import { config } from './config.js';

// Cliente mínimo de la API de Docker (sin dependencias): socket unix o docker-socket-proxy por TCP.
function target() {
  if (config.dockerHost.startsWith('unix://')) return { socketPath: config.dockerHost.slice(7) };
  const url = new URL(config.dockerHost.replace(/^tcp:/, 'http:'));
  return { host: url.hostname, port: url.port || 2375 };
}

function request(method, path, { timeout = 15000, body } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {};
    const req = http.request({ ...target(), method, path: `/v1.41${path}`, timeout, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const body = Buffer.concat(chunks);
        if (res.statusCode >= 400) return reject(new Error(`Docker ${res.statusCode}: ${body.toString().slice(0, 200)}`));
        resolve(body);
      });
    });
    req.on('timeout', () => req.destroy(new Error('Docker no responde')));
    req.on('error', reject);
    req.end(payload ?? undefined);
  });
}

const json = async (method, path, opts) => {
  const body = await request(method, path, opts);
  return body.length ? JSON.parse(body.toString()) : null;
};

// Los logs de contenedores sin TTY vienen multiplexados: cabecera de 8 bytes por trama.
function demux(buf) {
  if (buf.length < 8 || (buf[0] !== 1 && buf[0] !== 2) || buf[1] || buf[2] || buf[3]) return buf.toString('utf8');
  let out = '';
  let i = 0;
  while (i + 8 <= buf.length) {
    const size = buf.readUInt32BE(i + 4);
    out += buf.subarray(i + 8, i + 8 + size).toString('utf8');
    i += 8 + size;
  }
  return out;
}

function cpuPercent(s) {
  const cpu = s.cpu_stats?.cpu_usage?.total_usage - s.precpu_stats?.cpu_usage?.total_usage;
  const sys = s.cpu_stats?.system_cpu_usage - s.precpu_stats?.system_cpu_usage;
  const cpus = s.cpu_stats?.online_cpus || s.cpu_stats?.cpu_usage?.percpu_usage?.length || 1;
  return sys > 0 && cpu > 0 ? (cpu / sys) * cpus * 100 : 0;
}

// Tráfico de red por contenedor: Docker da bytes acumulados; la tasa sale de comparar con la lectura anterior.
const lastNet = new Map();
function netRates(id, s) {
  const nets = Object.values(s?.networks ?? {});
  const rx = nets.reduce((a, n) => a + (n.rx_bytes ?? 0), 0);
  const tx = nets.reduce((a, n) => a + (n.tx_bytes ?? 0), 0);
  const now = Date.now();
  const prev = lastNet.get(id);
  lastNet.set(id, { rx, tx, t: now });
  if (!prev || now - prev.t < 500 || rx < prev.rx || tx < prev.tx) return { rxRate: 0, txRate: 0 };
  const dt = (now - prev.t) / 1000;
  return { rxRate: (rx - prev.rx) / dt, txRate: (tx - prev.tx) / dt };
}

export const docker = {
  async containers() {
    const list = await json('GET', '/containers/json?all=1');
    return Promise.all(
      list.map(async (c) => {
        let cpu = 0;
        let memMB = 0;
        let net = { rxRate: 0, txRate: 0 };
        if (c.State === 'running') {
          const s = await json('GET', `/containers/${c.Id}/stats?stream=false`).catch(() => null);
          if (s) {
            net = netRates(c.Id, s);
            cpu = cpuPercent(s);
            const cache = s.memory_stats?.stats?.inactive_file ?? s.memory_stats?.stats?.cache ?? 0;
            memMB = ((s.memory_stats?.usage ?? 0) - cache) / 1048576;
          }
        }
        return {
          id: c.Id.slice(0, 12),
          name: c.Names?.[0]?.replace(/^\//, '') ?? c.Id.slice(0, 12),
          image: c.Image,
          state: c.State, // running | exited | restarting | paused | created | dead
          status: c.Status, // "Up 4 days (healthy)"
          health: /\((healthy|unhealthy|health: starting)\)/.exec(c.Status)?.[1]?.replace('health: ', '') ?? null,
          labels: c.Labels ?? {},
          mounts: (c.Mounts ?? []).map((m) => ({ type: m.Type, source: m.Source, destination: m.Destination })),
          ports: [...new Set((c.Ports ?? []).filter((p) => p.PublicPort && p.Type === 'tcp').map((p) => p.PublicPort))],
          cpu,
          memMB,
          ...net,
        };
      }),
    );
  },

  async logs(id, { sinceSec, tail = 3000 }) {
    const since = Math.floor(Date.now() / 1000) - sinceSec;
    const buf = await request('GET', `/containers/${id}/logs?stdout=1&stderr=1&timestamps=1&tail=${tail}&since=${since}`, { timeout: 30000 });
    return demux(buf).split('\n').filter(Boolean);
  },

  async restart(id) {
    await request('POST', `/containers/${id}/restart?t=10`, { timeout: 60000 });
  },

  // Ejecuta un comando dentro de un contenedor y vuelca su salida estándar en `out` (un stream de escritura).
  // Se usa para los volcados de bases de datos: el comando lee la contraseña del entorno del propio
  // contenedor, así que Homeport nunca la ve. Requiere EXEC=1 en el docker-socket-proxy.
  async exec(id, cmd, out, { timeout = 30 * 60000 } = {}) {
    const created = await json('POST', `/containers/${id}/exec`, { body: { AttachStdout: true, AttachStderr: true, Tty: false, Cmd: cmd } });
    const stderr = await new Promise((resolve, reject) => {
      const payload = JSON.stringify({ Detach: false, Tty: false });
      const req = http.request(
        { ...target(), method: 'POST', path: `/v1.41/exec/${created.Id}/start`, timeout, headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } },
        (res) => {
          if (res.statusCode >= 400) return reject(new Error(`Docker ${res.statusCode} al ejecutar`));
          let buf = Buffer.alloc(0);
          let err = '';
          res.on('data', (chunk) => {
            buf = Buffer.concat([buf, chunk]);
            while (buf.length >= 8) {
              const size = buf.readUInt32BE(4);
              if (buf.length < 8 + size) break;
              const frame = buf.subarray(8, 8 + size);
              if (buf[0] === 1) {
                if (!out.write(frame)) {
                  res.pause();
                  out.once('drain', () => res.resume());
                }
              } else if (err.length < 4000) err += frame.toString('utf8');
              buf = buf.subarray(8 + size);
            }
          });
          res.on('end', () => resolve(err));
          res.on('error', reject);
        },
      );
      req.on('timeout', () => req.destroy(new Error('El comando tarda demasiado')));
      req.on('error', reject);
      req.end(payload);
    });
    const info = await json('GET', `/exec/${created.Id}/json`);
    return { exitCode: info?.ExitCode ?? null, stderr: stderr.trim() };
  },
};
