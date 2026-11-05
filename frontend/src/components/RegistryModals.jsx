import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';

// Altas del Agentic OS desde el panel: ＋ Proyecto (edificio) y ＋ Agente (OVNI).
// El backend (registry.js) crea la ficha / el agente, lo apunta en CLAUDE.md y le da color.

function Modal({ title, onClose, children, footer }) {
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/50 pointer-events-auto" onClick={onClose}>
      <div
        className="w-[520px] max-w-[calc(100%-32px)] max-h-[86vh] flex flex-col bg-panel border border-line rounded-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-line">
          <h3 className="text-sm font-bold text-ink">{title}</h3>
          <button onClick={onClose} className="text-ink-dim hover:text-ink text-sm px-2" aria-label="Cerrar">
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">{children}</div>
        <div className="px-5 py-3 border-t border-line flex items-center justify-end gap-2">{footer}</div>
      </div>
    </div>
  );
}

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <div className="text-[10px] font-bold text-ink-faint uppercase mb-1.5">{label}</div>
      {children}
      {hint && <div className="text-[10.5px] text-ink-faint mt-1">{hint}</div>}
    </label>
  );
}

const inputClass =
  'w-full bg-panel2 border border-line/60 rounded-lg px-3 py-2 text-xs text-ink outline-none focus:border-line';

function Footer({ onCancel, onSubmit, disabled, busy, label, error }) {
  return (
    <>
      {error && <span className="text-[11px] text-danger mr-auto">{error}</span>}
      <button onClick={onCancel} className="text-xs font-semibold px-3.5 py-2 rounded-md bg-panel2 text-ink-dim hover:text-ink">
        Cancelar
      </button>
      <button
        onClick={onSubmit}
        disabled={disabled || busy}
        className="text-xs font-semibold px-3.5 py-2 rounded-md bg-trigger text-[#0b1512] disabled:opacity-50"
      >
        {busy ? 'Creando…' : label}
      </button>
    </>
  );
}

// ---- ＋ Proyecto -------------------------------------------------------------------------

export function NewProjectModal({ agents, onClose, onCreated }) {
  const [candidates, setCandidates] = useState(null);
  const [filter, setFilter] = useState('');
  const [form, setForm] = useState({ name: '', path: '', agent: agents[0]?.id ?? 'dev', description: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.getRepoCandidates().then(setCandidates).catch((err) => setError(err.message));
  }, []);

  const visible = useMemo(
    () => (candidates ?? []).filter((c) => c.name.toLowerCase().includes(filter.toLowerCase())),
    [candidates, filter],
  );

  function pick(c) {
    setForm({ ...form, name: form.name || c.name, path: c.path, description: c.summary ?? '' });
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      onCreated(await api.createProject(form));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal
      title="＋ Nuevo proyecto"
      onClose={onClose}
      footer={
        <Footer
          onCancel={onClose}
          onSubmit={submit}
          disabled={!form.name.trim() || !form.path.trim()}
          busy={busy}
          label="🏗 Construir edificio"
          error={error}
        />
      }
    >
      <Field label="Elige un repo de ~/Github" hint="O escribe la ruta a mano más abajo.">
        <input className={inputClass} placeholder="Buscar…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <div className="mt-2 max-h-48 overflow-y-auto space-y-1 pr-1">
          {candidates === null && !error && <div className="text-[11px] text-ink-faint">Buscando repos…</div>}
          {candidates?.length === 0 && <div className="text-[11px] text-ink-faint">Todas tus carpetas ya son proyectos del OS.</div>}
          {visible.map((c) => (
            <button
              key={c.path}
              type="button"
              onClick={() => pick(c)}
              className={`w-full text-left px-3 py-2 rounded-lg border ${
                form.path === c.path ? 'bg-panel2 border-trigger text-ink' : 'border-line/60 text-ink-dim hover:text-ink'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold">
                {c.name}
                <span className={`text-[9.5px] font-bold px-1.5 rounded ${c.isGit ? 'bg-trigger/15 text-trigger' : 'bg-logic/15 text-logic'}`}>
                  {c.isGit ? 'git' : 'sin git'}
                </span>
                {c.hasClaudeMd && <span className="text-[9.5px] font-bold px-1.5 rounded bg-line text-ink-dim">CLAUDE.md</span>}
              </div>
              {c.summary && <div className="text-[10.5px] mt-0.5 truncate opacity-80">{c.summary}</div>}
            </button>
          ))}
        </div>
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Nombre">
          <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Habitmon" />
        </Field>
        <Field label="Agente principal">
          <select className={inputClass} value={form.agent} onChange={(e) => setForm({ ...form, agent: e.target.value })}>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.id}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Ruta">
        <input className={inputClass} value={form.path} onChange={(e) => setForm({ ...form, path: e.target.value })} placeholder="~/Github/habitmon" />
      </Field>
      <Field label="Qué es" hint="Si lo dejas vacío se toma del CLAUDE.md o README del repo.">
        <textarea
          rows={2}
          className={`${inputClass} resize-none`}
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />
      </Field>
    </Modal>
  );
}

// ---- ＋ Agente -----------------------------------------------------------------------------

const MODEL_OPTIONS = [
  ['sonnet', 'Sonnet · ahorra cupo'],
  ['opus', 'Opus · más profundo'],
  ['inherit', 'El de la sesión'],
];

export function NewAgentModal({ projects, onClose, onCreated }) {
  const [form, setForm] = useState({ name: '', role: '', triggers: '', projects: [], model: 'sonnet', skills: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  function toggleProject(id) {
    setForm({ ...form, projects: form.projects.includes(id) ? form.projects.filter((p) => p !== id) : [...form.projects, id] });
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      onCreated(await api.createAgent(form));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal
      title="＋ Nuevo agente"
      onClose={onClose}
      footer={
        <Footer
          onCancel={onClose}
          onSubmit={submit}
          disabled={!form.name.trim() || !form.role.trim()}
          busy={busy}
          label="🛸 Lanzar OVNI"
          error={error}
        />
      }
    >
      <Field label="Nombre" hint="Una palabra en minúsculas; será su identificador (p. ej. designer).">
        <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="designer" />
      </Field>
      <Field label="Rol">
        <textarea
          rows={2}
          className={`${inputClass} resize-none`}
          value={form.role}
          onChange={(e) => setForm({ ...form, role: e.target.value })}
          placeholder="Diseñador de producto de Sangar Studio: auditorías UX/UI, sistemas de diseño y prototipos"
        />
      </Field>
      <Field label="Se activa con" hint="Palabras que harán que el kernel le pase la tarea.">
        <input
          className={inputClass}
          value={form.triggers}
          onChange={(e) => setForm({ ...form, triggers: e.target.value })}
          placeholder='"diseña", "auditoría UX", "prototipo", "Figma"'
        />
      </Field>
      <Field label="Proyectos a su cargo">
        <div className="flex flex-wrap gap-1.5">
          {projects.map((p) => {
            const on = form.projects.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => toggleProject(p.id)}
                className={`flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                  on ? 'bg-panel2 text-ink border-line' : 'border-line/60 text-ink-dim hover:text-ink'
                }`}
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color }} />
                {p.name}
              </button>
            );
          })}
        </div>
      </Field>
      <Field label="Modelo por defecto">
        <div className="grid grid-cols-3 gap-1.5">
          {MODEL_OPTIONS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setForm({ ...form, model: id })}
              className={`text-[11px] font-semibold px-2.5 py-2 rounded-lg border ${
                form.model === id ? 'bg-panel2 text-ink border-trigger' : 'border-line/60 text-ink-dim hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Skills que debe usar (opcional)" hint="Separadas por comas, p. ej. anthropic-skills:sangar-studio, design:ux-copy">
        <input className={inputClass} value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} />
      </Field>
    </Modal>
  );
}
