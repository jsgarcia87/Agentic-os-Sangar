#!/usr/bin/env node
// Hook UserPromptSubmit: si el límite propio de consumo (data/budget.json) está agotado y
// "blockSessions" está activado, bloquea el prompt de la sesión de Claude Code.
// - Pregunta al backend (rápido, con caché); si no está arrancado, calcula el consumo aquí mismo.
// - Siempre deja pasar /panel, para poder abrir el panel y subir el límite.
// - Ante cualquier error, deja pasar (un fallo del guardián no debe bloquear el trabajo).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

async function budgetStatus() {
  try {
    const res = await fetch('http://localhost:3001/api/os/budget', { signal: AbortSignal.timeout(1500) });
    if (res.ok) return await res.json();
  } catch {
    // backend parado: lo calculamos nosotros
  }
  const { getBudgetStatus } = await import(pathToFileURL(join(ROOT, 'backend', 'src', 'os', 'budget.js')).href);
  return getBudgetStatus();
}

async function main() {
  const budget = JSON.parse(readFileSync(join(ROOT, 'data', 'budget.json'), 'utf8'));
  if (!budget.blockSessions || (!budget.dailyTokens && !budget.weeklyTokens)) return;

  const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  if (/^\s*\/panel\b/.test(input.prompt ?? '')) return;

  const status = await budgetStatus();
  if (status.exceeded) {
    process.stdout.write(JSON.stringify({ decision: 'block', reason: `🛑 ${status.reason}` }));
  }
}

try {
  await main();
} catch {
  // sin budget.json o error de lectura: no se bloquea nada
}
