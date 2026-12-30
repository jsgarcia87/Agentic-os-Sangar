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

  // Copias de proyectos: carpeta destino (en CT100, el NAS montado) y raíz con la que se ven
  // las carpetas del servidor dentro del contenedor (/opt → /host/opt, volúmenes → /host/var/lib/docker/volumes).
  backupDir: env.BACKUP_DIR || join(env.DATA_DIR || join(root, 'data'), 'project-backups'),
  hostRoot: env.HOST_ROOT || '/host',
  keepDefault: Number(env.BACKUP_KEEP || 7),

  // Chat: modelo local con API compatible con OpenAI (llama.cpp server u Ollama). Vacío = solo respuestas de datos.
  llm: env.LLM_URL ? { url: env.LLM_URL.replace(/\/$/, ''), model: env.LLM_MODEL || 'qwen2.5-1.5b-instruct' } : null,

  // Vigía: cada cuántos minutos mira (0 = apagado) y a partir de qué % avisa de un disco lleno.
  vigia: { everyMin: Math.max(0, Number(env.VIGIA_MINUTOS ?? 2) || 0), diskPct: Number(env.VIGIA_DISCO || 90) },

  // Médico: 'local' usa el modelo del chat; 'api' usa la API de Claude (los logs, ya limpios, salen de la red).
  // Tener la clave puesta no basta: solo se envía algo fuera con MEDICO_MOTOR=api.
  medico: {
    engine: env.MEDICO_MOTOR === 'api' ? 'api' : 'local',
    apiKey: env.MEDICO_API_KEY || null,
    apiModel: env.MEDICO_API_MODELO || 'claude-haiku-5-5',
    apiUrl: (env.MEDICO_API_URL || 'https://api.anthropic.com').replace(/\/$/, ''),
    apiMaxPerDay: Number(env.MEDICO_API_MAX_DIA || 20),
    localTimeoutMs: Number(env.MEDICO_LOCAL_SEGUNDOS || 300) * 1000,
  },
  telegram: env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID ? { token: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID } : null,

  // Fichas de proyecto del Agentic OS (data/projects/*.md), para que el chat sepa en qué punto está cada uno.
  // Raíz del Agentic OS (montada en solo lectura): fichas en data/projects y agentes en .claude/agents.
  osDir: env.OS_DIR || join(root, '..'),
  get osDataDir() {
    return env.OS_DATA_DIR || join(this.osDir, 'data');
  },

  // Si se define, las órdenes (POST) exigen la cabecera X-Homeport-Token.
  token: env.HOMEPORT_TOKEN || null,
};
