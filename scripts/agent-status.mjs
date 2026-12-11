#!/usr/bin/env node
// Hook de Claude Code: mantiene data/agents-status.json al día para la vista 3D.
//   node scripts/agent-status.mjs start  → PreToolUse (Agent): el agente pasa a "working"
//   node scripts/agent-status.mjs stop   → SubagentStop: el agente vuelve al hangar
// Nunca bloquea a Claude: ante cualquier error sale con código 0.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { relayAgents } from './homeport-relay.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STATUS_FILE = join(ROOT, 'data', 'agents-status.json');

// Solo "Proyecto: <id>" es fiable; las palabras clave son el plan B.
const PROJECT_KEYWORDS = [
  ['taskoria', /taskoria|playableworld|mapdata|sprites\.jsx/i],
  ['eonara', /eonara|cosmos|grrt/i],
  ['facturacion-sangar', /factura/i],
  ['workflow-engine', /workflow|react flow|bullmq|n8n/i],
  ['sangar-studio', /blog|sangar studio|web oria|newsletter|readflow/i],
];
const DEFAULT_PROJECT = { taskoria: 'taskoria', writer: 'sangar-studio' };

function knownAgents() {
  const dir = join(ROOT, '.claude', 'agents');
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)) : [];
}

function knownProjects() {
  const dir = join(ROOT, 'data', 'projects');
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)) : [];
}

function detectProject(agent, text) {
  const explicit = text.match(/Proyecto:\s*`?([\w-]+)`?/i)?.[1]?.toLowerCase();
  if (explicit && knownProjects().includes(explicit)) return explicit;
  const hit = PROJECT_KEYWORDS.find(([, re]) => re.test(text));
  return hit ? hit[0] : DEFAULT_PROJECT[agent] ?? null;
}

function readStatus() {
  try {
    return JSON.parse(readFileSync(STATUS_FILE, 'utf8'));
  } catch {
    return { agents: {} };
  }
}

async function main() {
  const mode = process.argv[2];
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  const state = readStatus();
  const now = new Date().toISOString();

  if (mode === 'start') {
    const agent = input.tool_input?.subagent_type;
    if (!agent || !knownAgents().includes(agent)) return;
    const task = input.tool_input?.description || '';
    const text = `${task}\n${input.tool_input?.prompt || ''}`;
    state.agents[agent] = { status: 'working', project: detectProject(agent, text), task, updatedAt: now };
  } else if (mode === 'stop') {
    let agent = input.agent_type;
    if (!agent) {
      // Versiones sin agent_type: si solo hay uno trabajando, es ese.
      const working = Object.entries(state.agents).filter(([, a]) => a.status === 'working');
      if (working.length === 1) agent = working[0][0];
    }
    const prev = agent && state.agents[agent];
    if (!prev) return;
    state.agents[agent] = { status: 'idle', project: null, lastProject: prev.project, lastTask: prev.task, updatedAt: now };
  } else {
    return;
  }

  writeFileSync(STATUS_FILE, `${JSON.stringify(state, null, 2)}\n`);
  await relayAgents(state); // Homeport (servidor), si HOMEPORT_URL está en .env
}

try {
  await main();
} catch {
  // silencio: un fallo aquí no debe afectar a la sesión
}
