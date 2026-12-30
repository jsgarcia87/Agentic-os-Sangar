import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from './config.js';
import { getWorld } from './world.js';
import { listMissions } from './missions.js';
import { listRoutines } from './routines.js';
import { listBackups } from './projectBackups.js';
import { listAgents } from './agents.js';

// Chat de la torre. Dos motores, los dos dentro de tu red:
//   1. "datos": preguntas frecuentes (qué está caído, recursos, copias, un proyecto concreto…)
//      se responden al instante leyendo el estado en vivo. Exactas y sin modelo.
//   2. "modelo": el resto va a un modelo local (llama.cpp u Ollama, API compatible con OpenAI)
//      con un resumen compacto del estado como contexto. Si no hay modelo, se dice qué se puede preguntar.

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const NBSP = ' ';
const pct = (v) => `${Math.round(v ?? 0)}${NBSP}%`;
const gb = (b) => `${(b / 1e9).toLocaleString('es-ES', { maximumFractionDigits: 1 })}${NBSP}GB`;
const size = (b) => (b > 1e9 ? gb(b) : `${Math.max(1, Math.round(b / 1e6))}${NBSP}MB`);
function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'hace un momento';
  if (m < 60) return `hace ${m}${NBSP}min`;
  const h = Math.round(m / 60);
  if (h < 48) return `hace ${h}${NBSP}h`;
  return `hace ${Math.round(h / 24)}${NBSP}días`;
}

// ── Fichas del Agentic OS ──────────────────────────────────────────────────
let fichasCache = { at: 0, list: [] };
async function fichas() {
  if (Date.now() - fichasCache.at < 60000) return fichasCache.list;
  const dir = join(config.osDataDir, 'projects');
  const list = [];
  for (const f of (await readdir(dir).catch(() => [])).filter((x) => x.endsWith('.md'))) {
    const text = await readFile(join(dir, f), 'utf8').catch(() => '');
    const title = text.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? f.replace(/\.md$/, '');
    const section = (name) => text.split(new RegExp(`^##\\s+${name}.*$`, 'mi'))[1]?.split(/^##\s/m)[0]?.trim() ?? '';
    const estado = section('Estado').replace(/\s+/g, ' ').slice(0, 320);
    const pasos = section('Próximos pasos')
      .split('\n')
      .filter((l) => /^\s*-\s*\[ \]/.test(l))
      .map((l) => l.replace(/^\s*-\s*\[ \]\s*/, '').trim())
      .slice(0, 4);
    const que = text.match(/\*\*Qué es\*\*:\s*(.+)/)?.[1]?.trim() ?? '';
    list.push({ id: f.replace(/\.md$/, ''), title, que, estado, pasos });
  }
  fichasCache = { at: Date.now(), list };
  return list;
}

// Une ciudad del servidor y ficha del OS por nombre (taskoria ↔ taskoria, sangar ↔ sangar-studio).
function related(a, b) {
  const x = norm(a).split(/[^a-z0-9]+/)[0];
  const y = norm(b).split(/[^a-z0-9]+/)[0];
  return x.length > 2 && x === y;
}

function findProject(question, world, fl) {
  const q = norm(question);
  const words = q.split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const hit = (name) => {
    const n = norm(name);
    return q.includes(n) || words.some((w) => n.split(/[^a-z0-9]+/).includes(w));
  };
  const city = world.cities.find((c) => hit(c.id));
  const ficha = fl.find((f) => hit(f.id) || hit(f.title)) ?? (city ? fl.find((f) => related(f.id, city.id)) : null);
  const cityFromFicha = !city && ficha ? world.cities.find((c) => related(c.id, ficha.id)) : null;
  return city || ficha ? { city: city ?? cityFromFicha, ficha } : null;
}

// ── Respuestas con datos ───────────────────────────────────────────────────
function problemsOf(world) {
  return world.cities.flatMap((c) => c.houses.filter((h) => h.condition !== 'ok').map((h) => ({ ...h, city: c.id })));
}

const CONDITION = { down: 'parado', warn: 'con problemas', restarting: 'arrancando' };

function summaryAnswer(world, ctx) {
  const houses = world.cities.flatMap((c) => c.houses);
  const running = houses.filter((h) => h.state === 'running').length;
  const probs = problemsOf(world);
  const lines = [`${running} de ${houses.length} servicios en marcha, en ${world.cities.length} proyectos.`];
  if (probs.length) lines.push(`Con atención: ${probs.map((h) => `${h.name} (${CONDITION[h.condition]})`).join(', ')}.`);
  else lines.push('No hay nada caído ni con problemas.');
  if (world.node) lines.push(`El servidor va al ${pct(world.node.cpu)} de CPU y usa ${gb(world.node.memUsed)} de ${gb(world.node.memTotal)} de RAM.`);
  const busy = world.cities.filter((c) => c.busy).map((c) => c.id);
  if (busy.length) lines.push(`Trabajando ahora: ${busy.join(', ')}.`);
  if (ctx.lastBackup) lines.push(`Última copia de proyecto: ${ctx.lastBackup.project}, ${ago(ctx.lastBackup.date)}.`);
  return lines.join('\n');
}

function problemsAnswer(world) {
  const probs = problemsOf(world);
  if (!probs.length) return 'Todo en orden: ningún servicio está parado ni marcado como enfermo.';
  return [
    `${probs.length} ${probs.length === 1 ? 'servicio necesita' : 'servicios necesitan'} atención:`,
    ...probs.map((h) => `· ${h.name} (${h.city}): ${CONDITION[h.condition]} — ${h.status}`),
    probs.some((h) => h.condition === 'down') ? 'Puedes reiniciarlo desde el panel de su ciudad.' : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function resourcesAnswer(world, history) {
  const lines = [];
  if (world.node) lines.push(`Servidor ${world.node.name}: CPU ${pct(world.node.cpu)}, RAM ${gb(world.node.memUsed)} de ${gb(world.node.memTotal)}.`);
  const cores = history?.cores ?? [];
  if (cores.length) {
    const last = cores.map((s) => [...s].reverse().find((v) => v != null) ?? 0);
    const avg = cores.map((s) => {
      const v = s.filter((x) => x != null);
      return v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
    });
    const top = last.indexOf(Math.max(...last));
    lines.push(`Núcleos ahora: ${last.map((v, i) => `${i}: ${pct(v)}`).join(' · ')}. El más cargado es el ${top}; de media en 15 min, ${avg.map((v) => pct(v)).join(' / ')}.`);
  }
  const top = [...world.cities].sort((a, b) => b.cpu - a.cpu).slice(0, 3);
  lines.push(`Lo que más consume: ${top.map((c) => `${c.id} (${pct(c.cpu)}, ${Math.round(c.memMB)}${NBSP}MB)`).join(', ')}.`);
  return lines.join('\n');
}

function backupsAnswer(world, ctx) {
  const lines = [];
  const byProject = new Map();
  for (const b of ctx.backups) if (!byProject.has(b.project)) byProject.set(b.project, b);
  if (byProject.size) {
    lines.push('Última copia de cada proyecto:');
    for (const b of byProject.values()) lines.push(`· ${b.project}: ${ago(b.date)} (${size(b.size)})`);
    const without = world.cities.map((c) => c.id).filter((id) => ![...byProject.keys()].some((p) => p === norm(id).replace(/[^a-z0-9._-]+/g, '-')));
    if (without.length) lines.push(`Sin copia todavía: ${without.join(', ')}.`);
  } else lines.push('Todavía no hay copias de proyecto. Puedes lanzarlas desde la bóveda o desde cada ciudad.');
  const lastServer = ctx.missions.find((m) => m.type === 'backup' && m.status === 'done');
  if (lastServer) lines.push(`Copia del servidor desde Homeport: ${ago(lastServer.endedAt)}. Proxmox hace además la suya programada.`);
  const scheduled = ctx.routines.filter((r) => r.enabled && (r.type === 'snapshot' || r.type === 'backup'));
  lines.push(scheduled.length ? `Programadas: ${scheduled.map((r) => `${r.name} (${r.schedule})`).join('; ')}.` : 'No hay copias programadas en Homeport.');
  return lines.join('\n');
}

function routinesAnswer(ctx) {
  const on = ctx.routines.filter((r) => r.enabled);
  if (!on.length) return 'No hay rutinas activas. Se encienden en Rutinas, abajo a la izquierda.';
  return ['Rutinas activas:', ...on.map((r) => `· ${r.name}: ${r.schedule}${r.nextRun ? `, la próxima ${new Date(r.nextRun).toLocaleString('es-ES', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}`)].join('\n');
}

function projectAnswer({ city, ficha }, ctx) {
  const lines = [];
  const name = ficha?.title ?? city?.id;
  if (city) {
    const probs = city.houses.filter((h) => h.condition !== 'ok');
    lines.push(
      `${name} en el servidor: ${city.houses.length} ${city.houses.length === 1 ? 'servicio' : 'servicios'} (${city.houses.map((h) => h.name).join(', ')}), ${probs.length ? `${probs.length} con problemas` : 'todo en marcha'}, CPU ${pct(city.cpu)}, ${Math.round(city.memMB)}${NBSP}MB.`,
    );
    const b = ctx.backups.find((x) => x.project === norm(city.id).replace(/[^a-z0-9._-]+/g, '-'));
    lines.push(b ? `Última copia: ${ago(b.date)} (${size(b.size)}).` : 'No tiene copias de proyecto todavía.');
  } else lines.push(`${name} no tiene servicios en este servidor.`);
  if (ficha) {
    if (ficha.estado) lines.push(`Según su ficha: ${ficha.estado}`);
    if (ficha.pasos.length) lines.push(`Próximos pasos: ${ficha.pasos.join('; ')}.`);
  }
  return lines.join('\n');
}

function agentsAnswer(info) {
  const working = info.agents.filter((a) => a.status === 'working');
  const lines = [];
  if (!info.connected && !info.demo) lines.push('El Agentic OS de tu Mac aún no ha enviado el estado de los agentes; veo solo quiénes son.');
  if (working.length) {
    lines.push(`${working.length} ${working.length === 1 ? 'agente trabajando' : 'agentes trabajando'}:`);
    for (const a of working) lines.push(`· ${a.id} ${a.project ? `en ${a.project}` : a.local ? 'en el servidor' : 'en un proyecto sin nombre'} (${a.mode === 'work' ? (a.local ? 'reparando' : 'editando') : 'revisando'}): ${a.task ?? 'sin descripción'}`);
  } else lines.push('Ningún agente trabajando ahora: están en el hangar.');
  const idle = info.agents.filter((a) => a.status !== 'working').map((a) => a.id);
  if (idle.length && working.length) lines.push(`En el hangar: ${idle.join(', ')}.`);
  return lines.join('\n');
}

const INTENTS = [
  { id: 'agents', re: /(agente|ovni|nave|vigia|medico|mecanico|quien (esta|trabaja)|dev\b|writer)/ },
  { id: 'problems', re: /(caid|parad|problema|falla|fallo|roto|rota|enferm|alerta|unhealthy|no funciona|no va)/ },
  { id: 'backups', re: /(copia|backup|respaldo|salvaguard)/ },
  { id: 'resources', re: /(cpu|carga|nucleo|memoria|ram|recurso|rendimiento|consum)/ },
  { id: 'routines', re: /(rutina|programad|automati|cron)/ },
  { id: 'summary', re: /(resumen|estado general|como (va|esta)|que tal|todo bien|novedad)/ },
];

// ── Modelo local ───────────────────────────────────────────────────────────
let statusCache = { at: 0, value: null };
export async function llmStatus() {
  if (!config.llm) return { available: false, configured: false };
  if (Date.now() - statusCache.at < 30000 && statusCache.value) return statusCache.value;
  const value = await fetch(`${config.llm.url}/models`, { signal: AbortSignal.timeout(2500) })
    .then((r) => ({ available: r.ok, configured: true, model: config.llm.model }))
    .catch(() => ({ available: false, configured: true, model: config.llm.model }));
  statusCache = { at: Date.now(), value };
  return value;
}

// Contexto para el modelo. Lo que cambia poco (fichas) va primero y lo que cambia cada segundo al final:
// llama.cpp reutiliza el principio del prompt entre preguntas y así responde antes en una CPU modesta.
function contextText(world, ctx) {
  const lines = [];
  for (const f of ctx.fichas) lines.push(`Ficha ${f.title}: ${f.que} ${f.estado.slice(0, 160)}${f.pasos.length ? ` Próximos pasos: ${f.pasos.slice(0, 2).join('; ')}` : ''}`);
  lines.push(`Ahora (${new Date().toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}):`);
  if (world.node) lines.push(`Servidor ${world.node.name}: CPU ${pct(world.node.cpu)}, RAM ${gb(world.node.memUsed)}/${gb(world.node.memTotal)}`);
  for (const c of world.cities) {
    lines.push(`Proyecto ${c.id}: ${c.houses.map((h) => `${h.name}=${h.condition === 'ok' ? 'ok' : CONDITION[h.condition]}`).join(', ')}; CPU ${pct(c.cpu)}`);
  }
  const lastByProject = new Map();
  for (const b of ctx.backups) if (!lastByProject.has(b.project)) lastByProject.set(b.project, b);
  if (lastByProject.size) lines.push(`Últimas copias: ${[...lastByProject.values()].map((b) => `${b.project} ${ago(b.date)}`).join('; ')}`);
  const recent = ctx.missions.slice(0, 4);
  if (recent.length) lines.push(`Misiones recientes: ${recent.map((m) => `${m.code} → ${m.target.label}: ${m.status}`).join('; ')}`);
  return lines.join('\n');
}

async function askModel(messages, world, ctx, send) {
  const system = [
    'Eres la torre de control de Homeport, el panel del servidor casero de Jesús.',
    'Responde en español, en frases cortas, como máximo 6 líneas.',
    'Usa solo los datos del contexto. Si algo no está, di que no lo sabes. No inventes cifras, fechas ni servicios.',
    `Contexto actual:\n${contextText(world, ctx)}`,
  ].join('\n');
  const res = await fetch(`${config.llm.url}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(120000),
    body: JSON.stringify({
      model: config.llm.model,
      stream: true,
      temperature: 0.2,
      max_tokens: 320,
      messages: [{ role: 'system', content: system }, ...messages.slice(-6).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content).slice(0, 1500) }))],
    }),
  });
  if (!res.ok || !res.body) throw new Error(`El modelo local respondió ${res.status}`);
  const decoder = new TextDecoder();
  let buf = '';
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      try {
        const text = JSON.parse(data).choices?.[0]?.delta?.content;
        if (text) send({ type: 'delta', text });
      } catch {
        /* línea incompleta: se ignora */
      }
    }
  }
}

// ── Entrada ────────────────────────────────────────────────────────────────
export async function chat(messages, send, { history } = {}) {
  const question = [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';
  const [world, missions, routines, backups, fl] = await Promise.all([getWorld(), listMissions(), listRoutines(), listBackups(), fichas()]);
  const ctx = { missions, routines, backups, fichas: fl, lastBackup: backups[0] };
  const q = norm(question);

  const project = findProject(question, world, fl);
  const intent = INTENTS.find((x) => x.re.test(q))?.id;
  let text = null;
  if (project && intent !== 'agents' && (!intent || intent === 'summary' || intent === 'problems')) text = projectAnswer(project, ctx);
  else if (intent === 'problems') text = problemsAnswer(world);
  else if (intent === 'backups') text = backupsAnswer(world, ctx);
  else if (intent === 'resources') text = resourcesAnswer(world, history?.());
  else if (intent === 'routines') text = routinesAnswer(ctx);
  else if (intent === 'agents') text = agentsAnswer(await listAgents());
  else if (intent === 'summary') text = summaryAnswer(world, ctx);

  if (text) {
    send({ type: 'meta', engine: 'datos' });
    send({ type: 'delta', text });
    send({ type: 'done' });
    return;
  }

  const status = await llmStatus();
  if (status.available) {
    send({ type: 'meta', engine: 'modelo', model: status.model });
    await askModel(messages, world, ctx, send);
    send({ type: 'done' });
    return;
  }
  send({ type: 'meta', engine: 'datos' });
  send({
    type: 'delta',
    text: [
      status.configured ? 'El modelo local no responde ahora mismo, así que solo puedo contestar con los datos del panel.' : 'No hay modelo local configurado, así que contesto con los datos del panel.',
      'Prueba con: «¿hay algo caído?», «¿cómo va Taskoria?», «¿cuándo fue la última copia?», «¿qué consume más?» o «¿qué rutinas hay?».',
    ].join('\n'),
  });
  send({ type: 'done' });
}
