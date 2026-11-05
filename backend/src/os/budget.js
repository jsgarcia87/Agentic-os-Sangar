import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config.js';
import { getUsage } from './usage.js';

// Presupuesto de consumo propio (en tokens nuevos, los mismos que la gráfica de consumo).
// No es el límite real de la suscripción de Anthropic —ese no se puede consultar desde aquí—,
// sino un tope que fija Jesús para no pasarse:
//   - blockMissions: el panel no lanza misiones si se ha llegado al tope.
//   - blockSessions: el hook UserPromptSubmit (scripts/budget-guard.mjs) bloquea también
//     los prompts de las sesiones de Claude Code de este proyecto.
// Ventanas: "hoy" (día natural) y "semana" (últimos 7 días, móvil).

const DEFAULTS = { dailyTokens: null, weeklyTokens: null, warnAt: 0.8, blockMissions: true, blockSessions: false };
const budgetPath = () => join(config.agenticOsRoot, 'data', 'budget.json');

export async function readBudget() {
  try {
    return { ...DEFAULTS, ...JSON.parse(await readFile(budgetPath(), 'utf8')) };
  } catch {
    return { ...DEFAULTS };
  }
}

const positiveOrNull = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : null);

export async function saveBudget(patch) {
  const current = await readBudget();
  const next = {
    ...current,
    ...('dailyTokens' in patch && { dailyTokens: positiveOrNull(patch.dailyTokens) }),
    ...('weeklyTokens' in patch && { weeklyTokens: positiveOrNull(patch.weeklyTokens) }),
    ...('blockMissions' in patch && { blockMissions: Boolean(patch.blockMissions) }),
    ...('blockSessions' in patch && { blockSessions: Boolean(patch.blockSessions) }),
  };
  await writeFile(budgetPath(), `${JSON.stringify(next, null, 2)}\n`);
  return next;
}

function windowStatus(used, limit, warnAt) {
  if (!limit) return { used, limit: null, ratio: null, level: 'off' };
  const ratio = used / limit;
  return { used, limit, ratio, level: ratio >= 1 ? 'blocked' : ratio >= warnAt ? 'warning' : 'ok' };
}

export async function getBudgetStatus() {
  const [budget, usage] = await Promise.all([readBudget(), getUsage(7)]);
  const daily = usage.days.map((d) => Object.values(d.byProject).reduce((a, b) => a + b, 0));
  const day = windowStatus(daily[daily.length - 1] ?? 0, budget.dailyTokens, budget.warnAt);
  const week = windowStatus(daily.reduce((a, b) => a + b, 0), budget.weeklyTokens, budget.warnAt);
  const exceeded = [day.level === 'blocked' && 'diario', week.level === 'blocked' && 'semanal'].filter(Boolean);
  return {
    budget,
    day,
    week,
    exceeded: exceeded.length > 0,
    reason: exceeded.length
      ? `Límite de consumo ${exceeded.join(' y ')} alcanzado (${[
          day.level === 'blocked' && `hoy ${fmt(day.used)} de ${fmt(day.limit)}`,
          week.level === 'blocked' && `7 días ${fmt(week.used)} de ${fmt(week.limit)}`,
        ]
          .filter(Boolean)
          .join(' · ')} tokens). Súbelo o espera en el panel: 📊 Consumo → Límite.`
      : null,
  };
}

function fmt(n) {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : `${Math.round(n / 1e3)} k`;
}
