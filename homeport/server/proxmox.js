import https from 'node:https';
import { config } from './config.js';

// Cliente mínimo de la API de Proxmox con token (Authorization: PVEAPIToken=user@realm!id=secreto).
let agent;

function request(method, path, form) {
  const pve = config.pve;
  agent ??= new https.Agent({ rejectUnauthorized: !pve.insecure, keepAlive: true });
  const url = new URL(`${pve.url}/api2/json${path}`);
  const body = form ? new URLSearchParams(form).toString() : null;
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method,
        agent,
        timeout: 15000,
        headers: {
          Authorization: `PVEAPIToken=${pve.tokenId}=${pve.tokenSecret}`,
          ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } : {}),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          if (res.statusCode >= 400) return reject(new Error(`Proxmox ${res.statusCode}: ${res.statusMessage} ${raw.slice(0, 200)}`));
          try {
            resolve(JSON.parse(raw).data);
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error('Proxmox no responde')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

const node = () => encodeURIComponent(config.pve.node);

export const proxmox = {
  async nodeStatus() {
    const s = await request('GET', `/nodes/${node()}/status`);
    return { name: config.pve.node, cpu: s.cpu * 100, memUsed: s.memory.used, memTotal: s.memory.total, uptime: s.uptime, online: true };
  },

  async guests() {
    const [lxc, qemu] = await Promise.all([
      request('GET', `/nodes/${node()}/lxc`).catch(() => []),
      request('GET', `/nodes/${node()}/qemu`).catch(() => []),
    ]);
    return [...lxc.map((g) => ({ ...g, type: 'lxc' })), ...qemu.map((g) => ({ ...g, type: 'qemu' }))].map((g) => ({
      vmid: String(g.vmid),
      name: g.name,
      type: g.type,
      status: g.status,
      cpu: (g.cpu ?? 0) * 100,
      memUsed: g.mem,
      memTotal: g.maxmem,
    }));
  },

  async storages() {
    const list = await request('GET', `/nodes/${node()}/storage`);
    return list.map((s) => ({ id: s.storage, used: s.used, total: s.total, active: Boolean(s.active), content: s.content }));
  },

  // Tareas en curso (p. ej. un vzdump lanzado por la programación de Proxmox).
  async activeTasks() {
    const list = await request('GET', `/nodes/${node()}/tasks?source=active`);
    return list.map((t) => ({ upid: t.upid, type: t.type, id: t.id, user: t.user, startedAt: t.starttime * 1000 }));
  },

  async startBackup(vmids) {
    return request('POST', `/nodes/${node()}/vzdump`, {
      vmid: vmids.join(','),
      storage: config.backupStorage,
      mode: 'snapshot',
      compress: 'zstd',
      notes: 'Homeport · {{guestname}}',
    });
  },

  async taskStatus(upid) {
    const s = await request('GET', `/nodes/${node()}/tasks/${encodeURIComponent(upid)}/status`);
    return { running: s.status === 'running', ok: s.exitstatus === 'OK', exit: s.exitstatus };
  },

  async taskLog(upid, limit = 400) {
    const lines = await request('GET', `/nodes/${node()}/tasks/${encodeURIComponent(upid)}/log?limit=${limit}`);
    return lines.map((l) => l.t);
  },
};
