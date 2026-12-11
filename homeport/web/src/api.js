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
};

// Enlace de un servicio: el explícito o el puerto publicado en el mismo host que sirve Homeport.
export const serviceUrl = (house) => house.url || (house.port ? `http://${window.location.hostname}:${house.port}` : null);
