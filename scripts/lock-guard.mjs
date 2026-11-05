#!/usr/bin/env node
// Hook PreToolUse de las misiones de trabajo (lo inyecta backend/src/os/work.js con --settings).
// Antes de cada Edit/Write, pide al tablón (backend) la reserva del archivo:
//   - concedida → deja editar;
//   - ocupada   → espera su turno (reintenta cada pocos segundos) y, si no llega, lo deniega
//                 explicando quién lo tiene, para que el agente siga con otra cosa;
//   - denegada o backend caído → deniega: sin tablón no se escribe (mejor parar que pisarse).
//   node scripts/lock-guard.mjs <missionId>
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const API = process.env.AGENTIC_OS_API || 'http://localhost:3001/api/os';
const WAIT_MS = 8 * 60 * 1000;
const POLL_MS = 4000;

const deny = (reason) => {
  process.stdout.write(
    JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }),
  );
  process.exit(0);
};

async function claim(missionId, file) {
  const res = await fetch(`${API}/locks/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ missionId, file }),
    signal: AbortSignal.timeout(10000),
  });
  return res.json();
}

const missionId = process.argv[2];
const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const target = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
if (!missionId || !target) process.exit(0); // nada que reservar
const file = resolve(input.cwd ?? process.cwd(), target);

const start = Date.now();
try {
  for (;;) {
    const answer = await claim(missionId, file);
    if (answer.status === 'granted') process.exit(0);
    if (answer.status !== 'busy') deny(answer.reason ?? 'El tablón del Agentic OS no ha concedido la reserva.');
    if (Date.now() - start > WAIT_MS) {
      deny(`Archivo reservado: ${answer.reason}. Sigue con los demás pasos y explícalo en tu informe; no insistas con este archivo.`);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
} catch (err) {
  deny(`No se pudo consultar el tablón del Agentic OS (${err.message}); no se edita sin reserva.`);
}
