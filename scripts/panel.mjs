#!/usr/bin/env node
// Arranca el panel del Agentic OS: backend + frontend, y abre el navegador en la vista 3D.
//   npm run panel             → arranca lo que falte y abre http://localhost:5180/?view=os
//   npm run panel -- --no-open → igual, sin abrir el navegador (lo usa el panel de Claude)
// Si backend o frontend ya están corriendo, los reutiliza. Antes comprueba que lo que responde
// en cada puerto es de verdad el Agentic OS (otros proyectos Vite usan el 5173, p. ej. Taskoria).
// Ctrl+C para todo lo que arrancó.
import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND_PORT = 5180;
const BACKEND_PORT = 3001;
const PANEL_URL = `http://localhost:${FRONTEND_PORT}/?view=os`;

// Cómo reconocer cada servicio: si el puerto responde pero no con esto, es otra app.
const SERVICES = [
  {
    name: 'backend',
    port: BACKEND_PORT,
    isOurs: async () => (await fetch(`http://localhost:${BACKEND_PORT}/api/os/budget`)).ok,
  },
  {
    name: 'frontend',
    port: FRONTEND_PORT,
    isOurs: async () => (await (await fetch(`http://localhost:${FRONTEND_PORT}/`)).text()).includes('content="agentic-os"'),
  },
];

const isListening = (port) =>
  new Promise((resolve) => {
    const socket = connect(port, 'localhost');
    socket.once('connect', () => (socket.destroy(), resolve(true)));
    socket.once('error', () => resolve(false));
  });

async function waitFor(check, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await check().catch(() => false)) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

// Postgres + Redis (Docker): el panel funciona sin ellos, pero el editor de workflows no.
// Al abrir Docker Desktop se levantan solos los contenedores con restart: unless-stopped;
// si no aparecen, se levantan con docker compose.
async function ensureDatabase() {
  if (await isListening(5432)) return;
  console.log('▶ Postgres no está levantado: abriendo Docker…');
  spawn('open', ['-a', 'Docker'], { stdio: 'ignore' });
  if (await waitFor(() => isListening(5432), 60000)) return console.log('• Postgres listo');
  const compose = spawn('docker', ['compose', 'up', '-d'], { cwd: ROOT, stdio: 'inherit' });
  await new Promise((resolve) => compose.on('close', resolve).on('error', resolve));
  if (!(await waitFor(() => isListening(5432), 20000))) {
    console.log('  (No se pudo levantar Postgres: el panel funciona igual, pero el editor de workflows no.)');
  }
}

await ensureDatabase();

const children = [];
const stopAll = (code = 0) => {
  children.forEach((c) => c.kill('SIGTERM'));
  process.exit(code);
};
process.on('SIGINT', () => stopAll());
process.on('SIGTERM', () => stopAll());

for (const { name, port, isOurs } of SERVICES) {
  if (await isListening(port)) {
    if (await isOurs().catch(() => false)) {
      console.log(`• ${name} ya estaba en marcha (puerto ${port})`);
      continue;
    }
    console.error(`✗ El puerto ${port} lo está usando otra aplicación, no el ${name} del Agentic OS. Ciérrala y vuelve a intentarlo.`);
    stopAll(1);
  }
  console.log(`▶ Arrancando ${name}…`);
  // PORT explícito: si el entorno trae otro (p. ej. la vista previa de Claude), no debe heredarlo.
  const env = { ...process.env, PORT: String(port) };
  children.push(spawn('npm', ['run', 'dev', `--workspace=${name}`], { cwd: ROOT, stdio: 'inherit', env }));
}

for (const { name, isOurs } of SERVICES) {
  if (!(await waitFor(isOurs))) {
    console.error(`✗ El ${name} no ha arrancado en 30 s. Revisa los errores de arriba.`);
    stopAll(1);
  }
}

console.log(`\n◎ Panel del Agentic OS listo: ${PANEL_URL}`);
if (!process.argv.includes('--no-open')) spawn('open', [PANEL_URL], { stdio: 'ignore' });
if (children.length === 0) process.exit(0);
