import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';

// Misiones de trabajo en el panel:
//   StepPicker  → dentro de un informe: marcar pasos y mandar al agente a aplicarlos.
//   ReviewPanel → al terminar: diff por archivo y Conservar / Deshacer (los archivos vuelven a su estado previo).

// Pasos "- [ ] …" de la sección "Próximos pasos" del informe (o de todo el informe si no la hay).
export function parseSteps(markdown) {
  const lines = markdown.split('\n');
  const start = lines.findIndex((l) => /^#+\s.*próximos pasos/i.test(l));
  const end = start === -1 ? -1 : lines.findIndex((l, i) => i > start && /^#+\s/.test(l));
  const scope = start === -1 ? lines : lines.slice(start + 1, end === -1 ? undefined : end);
  return scope.map((l) => l.match(/^\s*- \[ \] (.+)$/)?.[1]?.trim()).filter(Boolean);
}

// Texto del paso sin marcas de markdown, para leerlo cómodo en la casilla.
const plain = (text) => text.replace(/\*\*|`/g, '');

const MODELS = [
  ['sonnet', 'Sonnet · ahorra cupo'],
  ['opus', 'Opus · más profundo'],
];

export function StepPicker({ mission, text, project, agent, agents = [], onStarted }) {
  const steps = useMemo(() => parseSteps(text), [text]);
  const [picked, setPicked] = useState([]);
  const [area, setArea] = useState(mission.area ?? project?.areas?.[0]?.id ?? null);
  const [who, setWho] = useState(mission.agent);
  const [model, setModel] = useState('sonnet');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  if (steps.length === 0) return null;
  if (!project?.workable) {
    return (
      <div className="px-5 py-3 border-t border-line text-[11px] text-ink-faint">
        🔒 En {project?.name ?? 'este proyecto'} los agentes no pueden editar desde el panel (tiene varios repos o es el propio Agentic OS).
      </div>
    );
  }

  const busy = (agents.find((a) => a.id === who) ?? agent)?.status === 'working';
  const toggle = (step) => setPicked(picked.includes(step) ? picked.filter((s) => s !== step) : [...picked, step]);

  async function run() {
    setSending(true);
    setError(null);
    try {
      onStarted(await api.startWork({ sourceMissionId: mission.id, steps: picked, model, area, agent: who }));
    } catch (err) {
      setError(err.message);
      setSending(false);
    }
  }

  return (
    <div className="px-5 py-3 border-t border-line bg-panel2/40">
      <div className="text-[10px] font-bold text-ink-faint uppercase mb-2">🔧 Aplicar pasos en el código</div>
      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
        {steps.map((step) => (
          <label key={step} className="flex items-start gap-2 text-[11.5px] text-ink-dim cursor-pointer hover:text-ink">
            <input type="checkbox" className="mt-0.5" checked={picked.includes(step)} onChange={() => toggle(step)} />
            <span>{plain(step)}</span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 mt-3 text-[11px] text-ink-dim">
        <label className="flex items-center gap-1.5">
          Agente
          <select value={who} onChange={(e) => setWho(e.target.value)} className="bg-panel border border-line/60 rounded-md px-1.5 py-1 text-ink">
            {(agents.length ? agents : [{ id: mission.agent }]).map((a) => (
              <option key={a.id} value={a.id}>
                {a.id}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1.5">
          Casa
          <select value={area ?? ''} onChange={(e) => setArea(e.target.value)} className="bg-panel border border-line/60 rounded-md px-1.5 py-1 text-ink">
            {(project.areas ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.icon} {a.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2 mt-2">
        {MODELS.map(([id, label]) => (
          <button
            key={id}
            onClick={() => setModel(id)}
            className={`text-[11px] font-semibold px-2.5 py-1 rounded-md border ${
              model === id ? 'bg-panel text-ink border-trigger' : 'border-line/60 text-ink-dim hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
        <div className="flex-1" />
        {error && <span className="text-[11px] text-danger">{error}</span>}
        {busy && <span className="text-[11px] text-logic">{who} está ocupado</span>}
        <button
          onClick={run}
          disabled={picked.length === 0 || sending || busy}
          className="text-xs font-semibold px-3.5 py-2 rounded-md bg-logic text-[#1a1203] disabled:opacity-40"
        >
          {sending ? 'Despegando…' : `🔧 Ejecutar ${picked.length || ''} paso${picked.length === 1 ? '' : 's'}`}
        </button>
      </div>
      <p className="text-[10.5px] text-ink-faint mt-2">
        Edita directamente tus archivos locales (sin commit ni push), reservando cada uno en el tablón para no pisarse con otros agentes. Al terminar decides: conservar o deshacer.
      </p>
    </div>
  );
}

// Parte un diff unificado en un bloque por archivo.
function splitPatch(patch) {
  const blocks = {};
  let current = null;
  for (const line of patch.split('\n')) {
    const m = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
    if (m) {
      current = m[2];
      blocks[current] = [];
    } else if (current) {
      blocks[current].push(line);
    }
  }
  return blocks;
}

function lineClass(line) {
  if (line.startsWith('+++') || line.startsWith('---')) return 'text-ink-faint';
  if (line.startsWith('+')) return 'bg-trigger/10 text-trigger';
  if (line.startsWith('-')) return 'bg-danger/10 text-danger';
  if (line.startsWith('@@')) return 'text-action';
  return 'text-ink-dim';
}

export function ReviewPanel({ mission, projectName, onClose, onDecided }) {
  const [diff, setDiff] = useState(null);
  const [summary, setSummary] = useState(null);
  const [openFile, setOpenFile] = useState(null);
  const [busy, setBusy] = useState(null); // 'keep' | 'undo'
  const [touched, setTouched] = useState(null); // archivos tocados después del agente (pide confirmar el deshacer)
  const [doneSteps, setDoneSteps] = useState(mission.doneSteps ?? []); // los confirma Jesús, no el agente
  const [error, setError] = useState(null);
  const reviewing = mission.status === 'review';

  useEffect(() => {
    api
      .getWorkDiff(mission.id)
      .then((d) => {
        setDiff(d);
        setOpenFile(d.files[0]?.path ?? null);
      })
      .catch((err) => setError(err.message));
    if (mission.report) api.getMissionReport(mission.id).then(setSummary).catch(() => {});
  }, [mission.id, mission.report]);

  const blocks = useMemo(() => (diff ? splitPatch(diff.patch) : {}), [diff]);
  const totals = (diff?.files ?? []).reduce((t, f) => ({ add: t.add + f.additions, del: t.del + f.deletions }), { add: 0, del: 0 });

  async function decide(action, force = false) {
    setBusy(action);
    setError(null);
    try {
      await (action === 'keep' ? api.keepWork(mission.id, doneSteps) : api.undoWork(mission.id, force));
      onDecided(action);
    } catch (err) {
      if (err.touched) setTouched(err.touched);
      else setError(err.message);
      setBusy(null);
    }
  }

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/55 pointer-events-auto" onClick={onClose}>
      <div
        className="w-[980px] max-w-[calc(100%-32px)] h-[86vh] flex flex-col bg-panel border border-line rounded-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-line">
          <div className="min-w-0">
            <div className="text-sm font-bold text-ink truncate">
              🔧 Cambios de {mission.agent} en {projectName ?? mission.project}
            </div>
            <div className="text-[11px] text-ink-faint font-mono truncate">
              {mission.areaLabel ?? ''}
              {diff && (
                <>
                  {' · '}
                  {diff.files.length} archivo{diff.files.length === 1 ? '' : 's'} · <span className="text-trigger">+{totals.add}</span>{' '}
                  <span className="text-danger">−{totals.del}</span>
                </>
              )}
            </div>
          </div>
          <button onClick={onClose} className="text-ink-dim hover:text-ink text-sm px-2" aria-label="Cerrar">
            ✕
          </button>
        </div>

        <div className="flex-1 min-h-0 flex">
          <div className="w-64 flex-none border-r border-line overflow-y-auto p-3 space-y-3">
            <div>
              <div className="text-[10px] font-bold text-ink-faint uppercase mb-1.5">Pasos pedidos</div>
              <div className="text-[10px] text-ink-faint mb-1.5">
                {reviewing ? 'Marca los que de verdad están hechos (lee el informe del agente): se marcarán en la ficha.' : ''}
              </div>
              <div className="space-y-1.5">
                {mission.steps.map((s) => (
                  <label key={s} className="flex items-start gap-1.5 text-[11px] text-ink-dim leading-snug cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      disabled={!reviewing}
                      checked={doneSteps.includes(s)}
                      onChange={() => setDoneSteps(doneSteps.includes(s) ? doneSteps.filter((x) => x !== s) : [...doneSteps, s])}
                    />
                    <span>{plain(s)}</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-ink-faint uppercase mb-1.5">Archivos</div>
              {!diff && !error && <div className="text-[11px] text-ink-faint">Cargando…</div>}
              {diff?.files.map((f) => (
                <button
                  key={f.path}
                  onClick={() => setOpenFile(f.path)}
                  className={`w-full text-left px-2 py-1.5 rounded-md text-[11px] ${
                    openFile === f.path ? 'bg-panel2 text-ink' : 'text-ink-dim hover:text-ink'
                  }`}
                >
                  <div className="font-mono truncate" title={f.path}>
                    {f.path}
                  </div>
                  <div className="text-[10px]">
                    <span className="text-trigger">+{f.additions}</span> <span className="text-danger">−{f.deletions}</span>
                  </div>
                </button>
              ))}
            </div>
            {summary && (
              <details className="text-[11px] text-ink-dim">
                <summary className="text-[10px] font-bold text-ink-faint uppercase cursor-pointer">Informe del agente</summary>
                <pre className="whitespace-pre-wrap font-sans mt-1.5 leading-snug">{summary}</pre>
              </details>
            )}
          </div>

          <div className="flex-1 min-w-0 overflow-auto bg-[#12141B]">
            {diff?.truncated && <div className="px-4 py-2 text-[11px] text-logic">Diff muy largo: se muestra recortado.</div>}
            <pre className="text-[11.5px] leading-[1.55] font-mono py-2">
              {(blocks[openFile] ?? []).map((line, i) => (
                <div key={i} className={`px-4 ${lineClass(line)}`}>
                  {line || ' '}
                </div>
              ))}
            </pre>
          </div>
        </div>

        <div className="flex items-center gap-3 px-5 py-3 border-t border-line">
          <div className="text-[11px] text-ink-faint flex-1">
            {mission.warning && <div className="text-logic mb-1">⚠ {mission.warning}</div>}
            {touched ? (
              <span className="text-logic">
                ⚠ Has cambiado {touched.join(', ')} después del agente. Deshacer lo devolvería a como estaba ANTES de la misión y perderías esos cambios.
              </span>
            ) : reviewing ? (
              'Los cambios ya están en tu carpeta (sin commit). Conservar los deja y libera los archivos; Deshacer devuelve cada archivo a su estado previo.'
            ) : (
              'Esta misión ya está cerrada.'
            )}
          </div>
          {error && <span className="text-[11px] text-danger max-w-[40%]">{error}</span>}
          {reviewing && (
            <>
              <button
                onClick={() => decide('undo', Boolean(touched))}
                disabled={!!busy}
                className={`text-xs font-semibold px-3.5 py-2 rounded-md disabled:opacity-50 ${
                  touched ? 'bg-danger text-white' : 'bg-panel2 text-ink-dim hover:text-danger'
                }`}
              >
                {busy === 'undo' ? 'Deshaciendo…' : touched ? '↩ Deshacer igualmente' : '↩ Deshacer'}
              </button>
              <button
                onClick={() => decide('keep')}
                disabled={!!busy || !diff}
                className="text-xs font-semibold px-3.5 py-2 rounded-md bg-trigger text-[#0b1512] disabled:opacity-50"
              >
                {busy === 'keep' ? 'Guardando…' : '✓ Conservar'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
