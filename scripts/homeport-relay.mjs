// Envía el estado de los agentes a Homeport (el panel del servidor) para que sus OVNIs vuelen allí también.
// Se activa poniendo en el .env de este repo:  HOMEPORT_URL=http://192.168.0.79:3100
// Sin HOMEPORT_URL no hace nada. Nunca lanza errores: si el servidor no responde, se ignora.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function homeportUrl() {
  if (process.env.HOMEPORT_URL) return process.env.HOMEPORT_URL;
  try {
    const line = readFileSync(join(ROOT, '.env'), 'utf8')
      .split('\n')
      .find((l) => /^\s*HOMEPORT_URL\s*=/.test(l));
    return line?.split('=').slice(1).join('=').trim().replace(/^["']|["']$/g, '') || null;
  } catch {
    return null;
  }
}

export async function relayAgents(state) {
  const url = homeportUrl();
  if (!url) return;
  try {
    await fetch(`${url.replace(/\/$/, '')}/api/agents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agents: state?.agents ?? {} }),
      signal: AbortSignal.timeout(1500),
    });
  } catch {
    // Homeport apagado o fuera de casa: no pasa nada.
  }
}
