import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const env = process.env;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const list = (v) => (v || '').split(',').map((s) => s.trim()).filter(Boolean);

const pveConfigured = Boolean(env.PVE_URL && env.PVE_TOKEN_ID && env.PVE_TOKEN_SECRET);

export const config = {
  port: Number(env.PORT || 3100),
  root,
  dataDir: env.DATA_DIR || join(root, 'data'),
  webDist: join(root, 'web', 'dist'),

  // Sin Docker ni Proxmox configurados (o con DEMO=1) arranca con datos de ejemplo.
  demo: env.DEMO === '1' || (!env.DOCKER_HOST && !pveConfigured),

  // Docker: socket local (unix:///var/run/docker.sock) o un docker-socket-proxy (tcp://socket-proxy:2375).
  dockerHost: env.DOCKER_HOST || 'unix:///var/run/docker.sock',

  // Proxmox: token de API con permisos mínimos (ver README).
  pve: pveConfigured
    ? {
        url: env.PVE_URL.replace(/\/$/, ''),
        tokenId: env.PVE_TOKEN_ID,
        tokenSecret: env.PVE_TOKEN_SECRET,
        node: env.PVE_NODE || 'pve',
        insecure: env.PVE_INSECURE !== '0', // Proxmox trae certificado autofirmado
      }
    : null,
  backupStorage: env.BACKUP_STORAGE || 'raspi-backups',
  backupVmids: list(env.BACKUP_VMIDS || '100'),

  // Patrulla: host con el que se llega a los puertos publicados desde dentro del contenedor.
  patrolHost: env.PATROL_HOST || 'host.docker.internal',

  // Umbral de CPU (%) a partir del cual un servicio se considera "trabajando".
  busyCpu: Number(env.BUSY_CPU || 12),

  // Si se define, las órdenes (POST) exigen la cabecera X-Homeport-Token.
  token: env.HOMEPORT_TOKEN || null,
};
