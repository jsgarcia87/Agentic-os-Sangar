const NBSP = ' ';

export const pct = (v) => `${Math.round(v ?? 0)}${NBSP}%`;

export function gb(bytes) {
  if (bytes == null) return '—';
  const v = bytes / 1e9;
  return `${v.toLocaleString('es-ES', { maximumFractionDigits: v < 10 ? 1 : 0 })}${NBSP}GB`;
}

export const mb = (v) => (v >= 1024 ? `${(v / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1 })}${NBSP}GB` : `${Math.round(v)}${NBSP}MB`);

export function uptime(sec) {
  if (!sec) return '—';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  return d ? `${d}${NBSP}d ${h}${NBSP}h` : `${h}${NBSP}h ${Math.floor((sec % 3600) / 60)}${NBSP}min`;
}

export const clock = (ms) => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

export function duration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}${NBSP}s` : `${Math.floor(s / 60)}${NBSP}min ${s % 60}${NBSP}s`;
}

export function relative(ms, now) {
  const diff = ms - now;
  const abs = Math.abs(diff);
  if (abs < 60000) return diff >= 0 ? 'en un momento' : 'ahora mismo';
  const unit = abs < 3600000 ? [Math.round(abs / 60000), 'min'] : abs < 86400000 ? [Math.round(abs / 3600000), 'h'] : [Math.round(abs / 86400000), 'd'];
  const txt = `${unit[0]}${NBSP}${unit[1]}`;
  return diff >= 0 ? `en ${txt}` : `hace ${txt}`;
}
