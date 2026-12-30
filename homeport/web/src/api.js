import { syncClock } from './clock.js';

// Cliente de la API. Si el servidor pide código (HOMEPORT_TOKEN), se guarda en este navegador.
const TOKEN_KEY = 'homeport.token';

export const tokenStore = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (v) => {
    try {
      localStorage.setItem(TOKEN_KEY, v);
    } catch {
      /* navegador sin almacenamiento: se pedirá cada vez */
    }
  },
};

export class AuthError extends Error {}

async function call(method, path, body) {
  const token = tokenStore.get();
  const res = await fetch(`/api${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { 'X-Homeport-Token': token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const serverTime = Number(res.headers.get('X-Server-Time'));
  if (serverTime) syncClock(serverTime);
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) throw new AuthError(data.error || 'Código requerido');
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

export const api = {
  meta: () => call('GET', '/meta'),
  world: () => call('GET', '/world'),
  history: () => call('GET', '/history'),
  missions: () => call('GET', '/missions'),
  mission: (id) => call('GET', `/missions/${id}`),
  launch: (type, target, params) => call('POST', '/missions', { type, target, params }),
  routines: () => call('GET', '/routines'),
  createRoutine: (r) => call('POST', '/routines', r),
  updateRoutine: (id, patch) => call('PATCH', `/routines/${id}`, patch),
  runRoutine: (id) => call('POST', `/routines/${id}/run`),
  deleteRoutine: (id) => call('DELETE', `/routines/${id}`),
  backups: () => call('GET', '/backups'),
  chatStatus: () => call('GET', '/chat/status'),
  agents: () => call('GET', '/agents'),
  incidents: () => call('GET', '/incidents'),
  diagnose: (id) => call('POST', `/incidents/${id}/diagnose`),
  repair: (id) => call('POST', `/incidents/${id}/repair`),
  ignore: (key, ignored) => call('POST', '/incidents/ignore', { key, ignored }),
};

// Descarga de una copia: lleva el código en la cabecera, así que se baja como blob y se guarda.
export async function downloadBackup(project, file) {
  const token = tokenStore.get();
  const res = await fetch(`/api/backups/${encodeURIComponent(project)}/${encodeURIComponent(file)}`, { headers: token ? { 'X-Homeport-Token': token } : {} });
  if (res.status === 401) throw new AuthError('Código requerido');
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Error ${res.status}`);
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: file });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Chat: la respuesta llega por trozos (NDJSON); onEvent recibe cada uno.
export async function streamChat(messages, onEvent, signal) {
  const res = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages }), signal });
  if (!res.ok || !res.body) throw new Error(`Error ${res.status}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line) onEvent(JSON.parse(line));
    }
  }
}

// Enlace de un servicio: el explícito o el puerto publicado en el mismo host que sirve Homeport.
export const serviceUrl = (house) => house.url || (house.port ? `http://${window.location.hostname}:${house.port}` : null);
