import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';

// Series por proyecto: vienen del backend (usage.series, desde data/colors.json) en su orden
// de pila validado; los proyectos sin hueco de color llegan ya sumados a "Otros".

// Familias de modelo: pasos oscuros de la paleta de referencia de dataviz (azul, naranja,
// aguamarina, amarillo) + gris neutro, validados en este orden sobre #1B1E27.
const MODEL_SERIES = [
  { id: 'opus', label: 'Opus', color: '#3987E5' },
  { id: 'sonnet', label: 'Sonnet', color: '#D95926' },
  { id: 'fable', label: 'Fable', color: '#199E70' },
  { id: 'haiku', label: 'Haiku', color: '#C98500' },
  { id: 'otros', label: 'Otros', color: '#686D7A' },
];

const AGENT_LABELS = {
  sesion: 'Sesión principal',
  'otros-subagentes': 'Otros subagentes',
};

// Rango según la agrupación: en días o en semanas (lunes a domingo).
const RANGES = {
  day: [7, 14, 30].map((n) => ({ days: n, label: `${n} días` })),
  week: [4, 8, 12].map((n) => ({ days: n * 7, label: `${n} semanas` })),
};

// Lunes (YYYY-MM-DD) de la semana de un día.
function weekStart(day) {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.toLocaleDateString('sv-SE');
}
const CHART = { width: 640, height: 220, top: 12, right: 8, bottom: 26, left: 44, gap: 2 };

function formatTokens(n) {
  if (n >= 1e6) return `${(n / 1e6).toLocaleString('es-ES', { maximumFractionDigits: 1 })} M`;
  if (n >= 1e3) return `${Math.round(n / 1e3).toLocaleString('es-ES')} k`;
  return n.toLocaleString('es-ES');
}

const shortDay = (day) => {
  const [, m, d] = day.split('-');
  return `${Number(d)}/${Number(m)}`;
};

// Escala "bonita": el máximo redondeado hacia arriba a 1, 2 o 5 × 10^n.
function niceMax(value) {
  if (value <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 5, 10].map((m) => m * pow).find((v) => v >= value);
}

export default function UsagePanel({ onClose, agentColors = {} }) {
  const [granularity, setGranularity] = useState('day'); // 'day' | 'week'
  const [colorBy, setColorBy] = useState('project'); // 'project' | 'model'
  const [days, setDays] = useState(14);
  const [usage, setUsage] = useState(null);
  const [error, setError] = useState(null);
  const [view, setView] = useState('chart'); // 'chart' | 'table'
  const [hover, setHover] = useState(null); // índice del día bajo el cursor

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .getUsage(days)
        .then((u) => !cancelled && (setUsage(u), setError(null)))
        .catch((err) => !cancelled && setError(err.message));
    load();
    const timer = setInterval(load, 60000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [days]);

  const series = useMemo(() => (colorBy === 'model' ? MODEL_SERIES : usage?.series ?? []), [colorBy, usage]);

  // Filas de la gráfica: una por día o una por semana, con un valor por serie.
  const rows = useMemo(() => {
    const key = colorBy === 'model' ? 'byFamily' : 'byProject';
    const groups = new Map();
    for (const d of usage?.days ?? []) {
      const id = granularity === 'week' ? weekStart(d.day) : d.day;
      const row = groups.get(id) ?? { day: id, values: series.map(() => 0), total: 0 };
      series.forEach((s, i) => {
        const v = d[key]?.[s.id] ?? 0;
        row.values[i] += v;
        row.total += v;
      });
      groups.set(id, row);
    }
    return [...groups.values()];
  }, [usage, granularity, colorBy, series]);

  const dailyTotals = (usage?.days ?? []).map((d) => Object.values(d.byProject).reduce((a, b) => a + b, 0));
  const today = dailyTotals[dailyTotals.length - 1] ?? 0;
  const last7 = dailyTotals.slice(-7).reduce((a, b) => a + b, 0);
  const periodTotal = dailyTotals.reduce((a, b) => a + b, 0);
  const activeSeries = series.filter((_, i) => rows.some((r) => r.values[i] > 0));
  const periodLabel = RANGES[granularity].find((r) => r.days === days)?.label ?? `${days} días`;

  function changeGranularity(next) {
    setGranularity(next);
    setDays(next === 'week' ? 56 : 14);
    setHover(null);
  }

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/50 pointer-events-auto" onClick={onClose}>
      <div
        className="w-[720px] max-w-[calc(100%-32px)] max-h-[88vh] overflow-y-auto bg-panel border border-line rounded-xl shadow-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-sm font-bold text-ink">Consumo de Claude</h3>
            <p className="text-[11px] text-ink-faint">Tokens nuevos (entrada + escritura de caché + salida) de todas tus sesiones de Claude Code</p>
          </div>
          <div className="flex items-center gap-2">
            <Segmented options={[['day', 'Diario'], ['week', 'Semanal']]} value={granularity} onChange={changeGranularity} />
            <Segmented options={RANGES[granularity].map((r) => [r.days, r.label])} value={days} onChange={setDays} />
            <Segmented options={[['chart', 'Gráfica'], ['table', 'Tabla']]} value={view} onChange={setView} />
            <button onClick={onClose} className="text-ink-dim hover:text-ink text-sm px-2" aria-label="Cerrar">
              ✕
            </button>
          </div>
        </div>

        {error && <p className="text-xs text-danger mt-4">No se pudo leer el consumo: {error}</p>}
        {!usage && !error && <p className="text-xs text-ink-faint mt-6">Leyendo transcripts…</p>}

        {usage && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4">
              <Stat label="Hoy" value={formatTokens(today)} />
              <Stat label="Últimos 7 días" value={formatTokens(last7)} />
              <Stat label={`Últimos ${periodLabel}`} value={formatTokens(periodTotal)} />
              <Stat
                label="Lecturas de caché"
                value={formatTokens(usage.totals.cacheRead)}
                hint="Contexto reutilizado; no cuenta como tokens nuevos"
              />
            </div>

            <BudgetEditor weeklyAverage={usage.days.length >= 7 ? (periodTotal / usage.days.length) * 7 : null} />

            {view === 'chart' ? (
              <>
                <div className="flex items-center justify-between gap-3 flex-wrap mt-5 mb-2">
                  <Legend series={activeSeries} />
                  <Segmented options={[['project', 'Por proyecto'], ['model', 'Por modelo']]} value={colorBy} onChange={setColorBy} />
                </div>
                <StackedBars rows={rows} series={series} weekly={granularity === 'week'} hover={hover} onHover={setHover} />
              </>
            ) : (
              <UsageTable rows={rows} series={series} weekly={granularity === 'week'} />
            )}

            <div className="grid sm:grid-cols-2 gap-6">
              <AgentBreakdown byAgent={usage.byAgent} missionCostUsd={usage.missionCostUsd} agentColors={agentColors} />
              <ModelBreakdown byModel={usage.byModel} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Segmented({ options, value, onChange }) {
  return (
    <div className="flex items-center bg-panel2 p-0.5 rounded-lg border border-line/60">
      {options.map(([v, label]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          className={`text-[11px] font-semibold px-2 py-1 rounded-md ${
            value === v ? 'bg-panel text-ink border border-line/80' : 'text-ink-dim hover:text-ink'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Stat({ label, value, hint }) {
  return (
    <div className="bg-panel2/70 border border-line/60 rounded-lg px-3 py-2.5" title={hint}>
      <div className="text-[10px] font-bold text-ink-faint uppercase">{label}</div>
      <div className="text-lg font-semibold text-ink mt-0.5 tabular-nums">{value}</div>
    </div>
  );
}

function Legend({ series }) {
  if (series.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {series.map((s) => (
        <span key={s.id} className="flex items-center gap-1.5 text-[11px] text-ink-dim">
          <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
          {s.label}
        </span>
      ))}
    </div>
  );
}

function StackedBars({ rows, series, weekly, hover, onHover }) {
  const { width, height, top, right, bottom, left, gap } = CHART;
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const max = niceMax(Math.max(...rows.map((r) => r.total), 0));
  const slot = plotW / Math.max(rows.length, 1);
  const barW = Math.min(28, slot * 0.62);
  const y = (v) => top + plotH - (v / max) * plotH;
  const ticks = [0, max / 2, max];
  const labelEvery = rows.length > 14 ? Math.ceil(rows.length / 10) : 1;
  const hovered = hover != null ? rows[hover] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" role="img" aria-label="Tokens nuevos por día y proyecto">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke="#2A2D38" strokeWidth="1" />
            <text x={left - 6} y={y(t) + 3} textAnchor="end" className="fill-ink-faint" fontSize="10">
              {formatTokens(t)}
            </text>
          </g>
        ))}

        {rows.map((row, i) => {
          const cx = left + slot * i + slot / 2;
          const x = cx - barW / 2;
          const nonZero = row.values.map((v, s) => [v, s]).filter(([v]) => v > 0);
          let acc = 0;
          return (
            <g key={row.day} opacity={hover == null || hover === i ? 1 : 0.45}>
              {nonZero.map(([v, s], k) => {
                const y0 = y(acc);
                acc += v;
                const y1 = y(acc);
                // 2px de fondo entre segmentos; el segmento superior lleva el extremo redondeado.
                const h = Math.max(y0 - y1 - (k > 0 ? gap : 0), 0.5);
                const isTop = k === nonZero.length - 1;
                return isTop ? (
                  <path key={s} d={roundedTopRect(x, y1, barW, h, Math.min(4, h, barW / 2))} fill={series[s].color} />
                ) : (
                  <rect key={s} x={x} y={y1 + (k > 0 ? gap : 0)} width={barW} height={h} fill={series[s].color} />
                );
              })}
              {i % labelEvery === 0 && (
                <text x={cx} y={height - 8} textAnchor="middle" className="fill-ink-faint" fontSize="10">
                  {weekly ? `sem ${shortDay(row.day)}` : shortDay(row.day)}
                </text>
              )}
              {/* Zona de hover más ancha que la barra */}
              <rect
                x={left + slot * i}
                y={top}
                width={slot}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => onHover(i)}
                onMouseLeave={() => onHover(null)}
              />
            </g>
          );
        })}
      </svg>

      {hovered && (
        <div
          className="absolute top-2 pointer-events-none bg-panel2 border border-line rounded-lg px-3 py-2 shadow-xl text-[11px] min-w-[170px]"
          style={hover < rows.length / 2 ? { left: `${((hover + 1) / rows.length) * 100}%` } : { right: `${((rows.length - hover) / rows.length) * 100}%` }}
        >
          <div className="font-semibold text-ink mb-1">
            {weekly ? `Semana del ${hovered.day}` : hovered.day} · {formatTokens(hovered.total)}
          </div>
          {hovered.total === 0 && <div className="text-ink-faint">Sin actividad</div>}
          {series.map((s, i) =>
            hovered.values[i] > 0 ? (
              <div key={s.id} className="flex items-center justify-between gap-3 text-ink-dim">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: s.color }} />
                  {s.label}
                </span>
                <span className="text-ink tabular-nums">{formatTokens(hovered.values[i])}</span>
              </div>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}

function roundedTopRect(x, y, w, h, r) {
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

function UsageTable({ rows, series, weekly }) {
  return (
    <div className="mt-5 overflow-x-auto">
      <table className="w-full text-[11px] tabular-nums">
        <thead>
          <tr className="text-ink-faint text-left">
            <th className="font-semibold py-1 pr-3">{weekly ? 'Semana del' : 'Día'}</th>
            {series.map((s) => (
              <th key={s.id} className="font-semibold py-1 px-2 text-right whitespace-nowrap">
                {s.label}
              </th>
            ))}
            <th className="font-semibold py-1 pl-2 text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {[...rows].reverse().map((r) => (
            <tr key={r.day} className="border-t border-line/60 text-ink-dim">
              <td className="py-1 pr-3 text-ink">{r.day}</td>
              {r.values.map((v, i) => (
                <td key={series[i].id} className="py-1 px-2 text-right">
                  {v ? formatTokens(v) : '—'}
                </td>
              ))}
              <td className="py-1 pl-2 text-right text-ink font-semibold">{formatTokens(r.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Por agente: magnitud con una sola tinta y etiqueta directa; el punto de color solo identifica al OVNI.
function AgentBreakdown({ byAgent, missionCostUsd, agentColors }) {
  const entries = Object.entries(byAgent).sort((a, b) => b[1] - a[1]);
  const max = Math.max(...entries.map(([, v]) => v), 1);
  if (entries.length === 0) return null;
  return (
    <div className="mt-6">
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-[10px] font-bold text-ink-faint uppercase">Por agente</div>
        <div className="text-[11px] text-ink-faint">
          Coste de misiones en el periodo: <span className="text-ink font-semibold">{missionCostUsd.toLocaleString('es-ES', { style: 'currency', currency: 'USD' })}</span>
        </div>
      </div>
      <div className="mt-2 space-y-1.5">
        {entries.map(([agent, value]) => (
          <div key={agent} className="flex items-center gap-3 text-[11px]">
            <span className="w-32 flex items-center gap-1.5 text-ink-dim truncate">
              <span className="w-2 h-2 rounded-full flex-none" style={{ backgroundColor: agentColors[agent] ?? '#565B69' }} />
              {AGENT_LABELS[agent] ?? agent}
            </span>
            <div className="flex-1 h-2.5 bg-panel2 rounded-sm overflow-hidden">
              <div className="h-full bg-ink-dim rounded-r-[4px]" style={{ width: `${(value / max) * 100}%` }} />
            </div>
            <span className="w-14 text-right text-ink tabular-nums">{formatTokens(value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Por versión de modelo: misma lectura que "Por agente" (magnitud en una sola tinta,
// etiqueta directa); el punto lleva el color de su familia, igual que en la gráfica.
function ModelBreakdown({ byModel }) {
  const entries = Object.entries(byModel ?? {}).sort((a, b) => b[1].fresh - a[1].fresh);
  if (entries.length === 0) return null;
  const max = entries[0][1].fresh || 1;
  const total = entries.reduce((sum, [, m]) => sum + m.fresh, 0) || 1;
  return (
    <div className="mt-6">
      <div className="text-[10px] font-bold text-ink-faint uppercase">Por modelo</div>
      <div className="mt-2 space-y-1.5">
        {entries.map(([label, { family, fresh }]) => (
          <div key={label} className="flex items-center gap-3 text-[11px]">
            <span className="w-24 flex items-center gap-1.5 text-ink-dim truncate">
              <span
                className="w-2 h-2 rounded-sm flex-none"
                style={{ backgroundColor: (MODEL_SERIES.find((s) => s.id === family) ?? MODEL_SERIES[4]).color }}
              />
              {label}
            </span>
            <div className="flex-1 h-2.5 bg-panel2 rounded-sm overflow-hidden">
              <div className="h-full bg-ink-dim rounded-r-[4px]" style={{ width: `${(fresh / max) * 100}%` }} />
            </div>
            <span className="w-20 text-right text-ink tabular-nums">
              {formatTokens(fresh)} <span className="text-ink-faint">{Math.round((fresh / total) * 100)}%</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---- Límite de consumo ---------------------------------------------------------------

const LEVEL_STYLE = {
  ok: { bar: 'bg-ink-dim', text: 'text-ink-dim', label: null },
  warning: { bar: 'bg-logic', text: 'text-logic', label: '⚠ Cerca del límite' },
  blocked: { bar: 'bg-danger', text: 'text-danger', label: '🛑 Límite alcanzado' },
};

const toMillions = (tokens) => (tokens ? String(tokens / 1e6) : '');
const fromMillions = (text) => {
  const n = Number(String(text).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1e6) : null;
};

function BudgetEditor({ weeklyAverage }) {
  const [status, setStatus] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    api
      .getBudget()
      .then((s) => {
        setStatus(s);
        setForm({
          daily: toMillions(s.budget.dailyTokens),
          weekly: toMillions(s.budget.weeklyTokens),
          blockMissions: s.budget.blockMissions,
          blockSessions: s.budget.blockSessions,
        });
      })
      .catch((err) => setError(err.message));
  }, []);

  if (!form) return error ? <p className="text-xs text-danger mt-4">No se pudo leer el límite: {error}</p> : null;

  const dirty =
    fromMillions(form.daily) !== status.budget.dailyTokens ||
    fromMillions(form.weekly) !== status.budget.weeklyTokens ||
    form.blockMissions !== status.budget.blockMissions ||
    form.blockSessions !== status.budget.blockSessions;

  async function save() {
    setSaving(true);
    setError(null);
    try {
      setStatus(
        await api.saveBudget({
          dailyTokens: fromMillions(form.daily),
          weeklyTokens: fromMillions(form.weekly),
          blockMissions: form.blockMissions,
          blockSessions: form.blockSessions,
        }),
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-4 bg-panel2/50 border border-line/60 rounded-lg p-3">
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <div className="text-[10px] font-bold text-ink-faint uppercase">Límite de consumo</div>
        {weeklyAverage != null && (
          <div className="text-[11px] text-ink-faint">
            Tu media: <span className="text-ink">{formatTokens(weeklyAverage)}</span> por semana
          </div>
        )}
      </div>

      <div className="grid sm:grid-cols-2 gap-3 mt-2">
        <BudgetRow label="Hoy" window={status.day} value={form.daily} onChange={(v) => setForm({ ...form, daily: v })} />
        <BudgetRow label="Últimos 7 días" window={status.week} value={form.weekly} onChange={(v) => setForm({ ...form, weekly: v })} />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 text-[11px] text-ink-dim">
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={form.blockMissions} onChange={(e) => setForm({ ...form, blockMissions: e.target.checked })} />
          Bloquear misiones del panel
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={form.blockSessions} onChange={(e) => setForm({ ...form, blockSessions: e.target.checked })} />
          Bloquear también mis sesiones de Claude Code en este proyecto
        </label>
        <div className="flex-1" />
        {error && <span className="text-danger">{error}</span>}
        <button
          onClick={save}
          disabled={!dirty || saving}
          className="text-[11px] font-semibold px-3 py-1.5 rounded-md bg-trigger text-[#0b1512] disabled:opacity-40"
        >
          {saving ? 'Guardando…' : 'Guardar límite'}
        </button>
      </div>
      <p className="text-[10.5px] text-ink-faint mt-2">
        Es un tope propio medido con esta gráfica; no es el límite real de tu suscripción, que Anthropic no expone.
        Deja un campo vacío para no poner límite.
      </p>
    </div>
  );
}

function BudgetRow({ label, window, value, onChange }) {
  const style = LEVEL_STYLE[window.level] ?? LEVEL_STYLE.ok;
  const pct = window.ratio != null ? Math.min(window.ratio, 1) * 100 : 0;
  return (
    <div>
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-ink-dim">{label}</span>
        <span className="flex items-center gap-1 text-ink-dim">
          <span className="text-ink tabular-nums">{formatTokens(window.used)}</span> de
          <input
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="sin límite"
            inputMode="decimal"
            className="w-20 bg-panel border border-line/60 rounded px-1.5 py-0.5 text-right text-ink outline-none focus:border-line"
          />
          M
        </span>
      </div>
      <div className="h-2 bg-panel rounded-sm overflow-hidden mt-1.5">
        {window.limit && <div className={`h-full rounded-r-[4px] ${style.bar}`} style={{ width: `${pct}%` }} />}
      </div>
      <div className={`text-[10.5px] mt-1 h-3.5 ${style.text}`}>
        {window.limit ? `${style.label ? `${style.label} · ` : ''}${Math.round(window.ratio * 100)} %` : ''}
      </div>
    </div>
  );
}
