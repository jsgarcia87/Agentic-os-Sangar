import express from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config.js';
import { getWorld } from './world.js';
import { MISSION_TYPES, getMission, listMissions, startMission } from './missions.js';
import { getHistory, startHistory } from './history.js';
import { backupPath, listBackups, storageInfo } from './projectBackups.js';
import { chat, llmStatus } from './chat.js';
import { listAgents, receiveAgents } from './agents.js';
import { listIncidents, rediagnose, repair, setIgnored, startGuardian } from './guardian.js';
import { createRoutine, deleteRoutine, listRoutines, runRoutineNow, startScheduler, updateRoutine } from './routines.js';

const app = express();
app.use(express.json({ limit: '64kb' }));
// Hora del servidor en cada respuesta: el cliente anima las naves con ella.
app.use((req, res, next) => (res.set('X-Server-Time', String(Date.now())), next()));

const wrap = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((e) => res.status(e.status || 500).json({ error: e.message }));

// Las órdenes cambian cosas en el servidor: si hay HOMEPORT_TOKEN, se exige.
function guard(req, res, next) {
  if (!config.token || req.get('X-Homeport-Token') === config.token) return next();
  res.status(401).json({ error: 'Falta el código de la torre de control' });
}

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.get('/api/meta', (req, res) => res.json({ demo: config.demo, tokenRequired: Boolean(config.token), missionTypes: MISSION_TYPES, busyCpu: config.busyCpu }));

app.get('/api/world', wrap(async (req, res) => res.json(await getWorld({ maxAgeMs: 6000 }))));
app.get('/api/history', (req, res) => res.json(getHistory()));

// Misiones: lista ligera (sin log ni resultados largos) y detalle completo por id.
app.get(
  '/api/missions',
  wrap(async (req, res) => {
    const list = await listMissions();
    res.json(list.map(({ log, result, ...m }) => ({ ...m, hasResult: Boolean(result) })));
  }),
);
app.get(
  '/api/missions/:id',
  wrap(async (req, res) => {
    const m = await getMission(req.params.id);
    if (!m) return res.status(404).json({ error: 'Misión no encontrada' });
    res.json(m);
  }),
);
app.post('/api/missions', guard, wrap(async (req, res) => res.status(201).json(await startMission({ ...req.body, source: 'manual' }))));

// Copias de proyectos: listado y descarga (la descarga lleva bases de datos: exige el código si lo hay).
app.get('/api/backups', wrap(async (req, res) => res.json({ ...(await storageInfo()), keepDefault: config.keepDefault, backups: await listBackups() })));
app.get('/api/backups/:project/:file', guard, (req, res) => {
  const path = backupPath(req.params.project, req.params.file);
  if (!path) return res.status(400).json({ error: 'Nombre de copia no válido' });
  res.download(path, req.params.file, (e) => e && !res.headersSent && res.status(404).json({ error: 'Esa copia ya no existe' }));
});

// Chat local: respuesta en NDJSON por trozos ({type:'meta'|'delta'|'done'|'error'}).
app.get('/api/chat/status', wrap(async (req, res) => res.json(await llmStatus())));
app.post('/api/chat', async (req, res) => {
  res.set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
  const send = (obj) => res.write(`${JSON.stringify(obj)}\n`);
  try {
    await chat(req.body?.messages ?? [], send, { history: getHistory });
  } catch (e) {
    send({ type: 'error', text: e.message });
  }
  res.end();
});

// Agentes: el Agentic OS del Mac envía su estado; solo se muestra, así que no pide código.
app.get('/api/agents', wrap(async (req, res) => res.json(await listAgents())));
app.post('/api/agents', wrap(async (req, res) => res.json(await receiveAgents(req.body))));

// Incidencias: las abre el vigía, las explica el médico y las arregla el mecánico cuando lo pides.
app.get('/api/incidents', wrap(async (req, res) => res.json(await listIncidents())));
app.post('/api/incidents/ignore', guard, wrap(async (req, res) => res.json(await setIgnored(req.body?.key, Boolean(req.body?.ignored)))));
app.post('/api/incidents/:id/diagnose', guard, wrap(async (req, res) => res.json(await rediagnose(req.params.id))));
app.post('/api/incidents/:id/repair', guard, wrap(async (req, res) => res.json(await repair(req.params.id))));

app.get('/api/routines', wrap(async (req, res) => res.json(await listRoutines())));
app.post('/api/routines', guard, wrap(async (req, res) => res.status(201).json(await createRoutine(req.body))));
app.patch('/api/routines/:id', guard, wrap(async (req, res) => res.json(await updateRoutine(req.params.id, req.body))));
app.post('/api/routines/:id/run', guard, wrap(async (req, res) => res.json(await runRoutineNow(req.params.id))));
app.delete('/api/routines/:id', guard, wrap(async (req, res) => (await deleteRoutine(req.params.id), res.status(204).end())));

if (existsSync(config.webDist)) {
  app.use(express.static(config.webDist, { maxAge: '1h', index: false }));
  app.get('*', (req, res) => res.sendFile(join(config.webDist, 'index.html')));
}

startScheduler();
startGuardian();
startHistory();
app.listen(config.port, () => {
  console.log(`Homeport en http://0.0.0.0:${config.port}${config.demo ? ' · MODO DEMO (datos de ejemplo)' : ''}`);
});
