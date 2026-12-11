import http from 'node:http';
import { config } from './config.js';

// Cliente mínimo de la API de Docker (sin dependencias): socket unix o docker-socket-proxy por TCP.
function target() {
  if (config.dockerHost.startsWith('unix://')) return { socketPath: config.dockerHost.slice(7) };
  const url = new URL(config.dockerHost.replace(/^tcp:/, 'http:'));
  return { host: url.hostname, port: url.port || 2375 };
}

function request(method, path, { timeout = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ ...target(), method, path: `/v1.41${path}`, timeout }, (res) => {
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
    req.end();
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

export const docker = {
  async containers() {
    const list = await json('GET', '/containers/json?all=1');
    return Promise.all(
      list.map(async (c) => {
        let cpu = 0;
        let memMB = 0;
        if (c.State === 'running') {
          const s = await json('GET', `/containers/${c.Id}/stats?stream=false`).catch(() => null);
          if (s) {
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
          ports: [...new Set((c.Ports ?? []).filter((p) => p.PublicPort && p.Type === 'tcp').map((p) => p.PublicPort))],
          cpu,
          memMB,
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
};
