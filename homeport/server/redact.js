// Limpia los logs antes de que los lea un modelo o salgan por Telegram. Se aplica siempre, también con
// el modelo local. Es una red de seguridad por patrones: tapa lo reconocible, no garantiza que no quede nada.

const SECRET_KEY = String.raw`[\w.-]*(?:passw(?:or)?d|passwd|pwd|contrase(?:ñ|n)a|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|credential|auth[_-]?key|session(?:id)?|phpsessid)[\w.-]*`;

const RULES = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[CLAVE]'],
  // Cabeceras completas: detrás del nombre todo es sensible.
  [/\b((?:proxy-)?authorization|(?:set-)?cookie|x-api-key)(["']?\s*[:=]\s*)[^\r\n]+/gi, '$1$2[OCULTO]'],
  [/\b(bearer|basic)\s+[\w.~+/=-]{8,}/gi, '$1 [OCULTO]'],
  // usuario:contraseña@ en una URL
  [/([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]*:[^\s/]*@/gi, '$1[OCULTO]@'],
  // clave=valor, clave: valor, "clave":"valor", clave => valor
  [new RegExp(String.raw`(["']?${SECRET_KEY}["']?\s*(?:=>|[:=])\s*)("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s,;&}\])]+)`, 'gi'), '$1[OCULTO]'],
  // --password valor
  [new RegExp(String.raw`(--${SECRET_KEY}\s+)\S+`, 'gi'), '$1[OCULTO]'],
  [/\beyJ[\w-]{8,}\.[\w-]+(?:\.[\w-]*)?/g, '[TOKEN]'],
  [/\b(?:sk|pk|rk|ghp|gho|ghs|github_pat|xox[abprs]|glpat)[-_][\w-]{10,}/g, '[TOKEN]'],
  [/\b\d{6,12}:[\w-]{30,}/g, '[TOKEN]'], // bot de Telegram
  [/\b[a-f0-9]{32,}\b/gi, '[HASH]'],
  [/\b(?=[A-Za-z0-9+_-]*\d)(?=[A-Za-z0-9+_-]*[A-Z])(?=[A-Za-z0-9+_-]*[a-z])[A-Za-z0-9+_-]{40,}={0,2}/g, '[TOKEN]'],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[EMAIL]'],
];

const isPrivate = (a, b) => a === 10 || a === 127 || a === 0 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);

export function redact(text) {
  let out = String(text ?? '');
  for (const [re, to] of RULES) out = out.replace(re, to);
  // Las IP públicas son de visitantes; las internas ayudan a diagnosticar y se dejan.
  return out.replace(/\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g, (ip, a, b, c, d) => ([a, b, c, d].some((x) => Number(x) > 255) || isPrivate(Number(a), Number(b)) ? ip : '[IP]'));
}
