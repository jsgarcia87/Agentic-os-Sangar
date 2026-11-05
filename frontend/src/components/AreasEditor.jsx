import { useState } from 'react';
import { api } from '../lib/api.js';

// Editor de las casas (áreas) de una ciudad: nombre, icono y carpetas/archivos del repo que cubre.
const toForm = (areas) => areas.map((a) => ({ ...a, pathsText: a.paths.join('\n') }));

export default function AreasEditor({ project, onClose, onSaved }) {
  const [areas, setAreas] = useState(() => toForm(project.areas ?? []));
  const [busy, setBusy] = useState(null); // 'save' | 'detect'
  const [error, setError] = useState(null);

  const update = (i, patch) => setAreas(areas.map((a, j) => (j === i ? { ...a, ...patch } : a)));

  async function detect() {
    setBusy('detect');
    setError(null);
    try {
      setAreas(toForm(await api.detectAreas(project.id)));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    setBusy('save');
    setError(null);
    try {
      const saved = await api.saveAreas(
        project.id,
        areas.map((a) => ({ id: a.id, label: a.label, icon: a.icon, paths: a.pathsText.split('\n').map((p) => p.trim()).filter(Boolean) })),
      );
      onSaved(saved);
    } catch (err) {
      setError(err.message);
      setBusy(null);
    }
  }

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/50 pointer-events-auto" onClick={onClose}>
      <div
        className="w-[620px] max-w-[calc(100%-32px)] max-h-[86vh] flex flex-col bg-panel border border-line rounded-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-line">
          <div>
            <h3 className="text-sm font-bold text-ink">🏘 Casas de {project.name}</h3>
            <p className="text-[11px] text-ink-faint">Cada casa es una parte del repo. Rutas relativas a la raíz, una por línea (carpeta o archivo).</p>
          </div>
          <button onClick={onClose} className="text-ink-dim hover:text-ink text-sm px-2" aria-label="Cerrar">
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {areas.map((a, i) => (
            <div key={i} className="bg-panel2/60 border border-line/60 rounded-lg p-3">
              <div className="flex items-center gap-2">
                <input
                  value={a.icon}
                  onChange={(e) => update(i, { icon: e.target.value })}
                  className="w-10 text-center bg-panel border border-line/60 rounded-md py-1 text-sm"
                  aria-label="Icono"
                />
                <input
                  value={a.label}
                  onChange={(e) => update(i, { label: e.target.value })}
                  className="flex-1 bg-panel border border-line/60 rounded-md px-2 py-1 text-xs text-ink outline-none focus:border-line"
                  aria-label="Nombre de la casa"
                />
                <button
                  onClick={() => setAreas(areas.filter((_, j) => j !== i))}
                  className="text-[11px] text-ink-faint hover:text-danger px-2"
                  aria-label={`Quitar ${a.label}`}
                >
                  Quitar
                </button>
              </div>
              <textarea
                rows={Math.min(Math.max(a.pathsText.split('\n').length, 2), 6)}
                value={a.pathsText}
                onChange={(e) => update(i, { pathsText: e.target.value })}
                className="w-full mt-2 bg-panel border border-line/60 rounded-md px-2 py-1.5 text-[11px] font-mono text-ink-dim outline-none focus:border-line resize-none"
                aria-label="Rutas"
              />
            </div>
          ))}
          {areas.length < 8 && (
            <button
              onClick={() => setAreas([...areas, { label: 'Nueva casa', icon: '🏠', pathsText: '' }])}
              className="w-full text-xs font-semibold py-2 rounded-lg border border-dashed border-line text-ink-dim hover:text-ink"
            >
              ＋ Añadir casa
            </button>
          )}
        </div>

        <div className="px-5 py-3 border-t border-line flex items-center gap-2">
          <button
            onClick={detect}
            disabled={!!busy}
            className="text-xs font-semibold px-3 py-2 rounded-md bg-panel2 text-ink-dim hover:text-ink disabled:opacity-50"
          >
            {busy === 'detect' ? 'Detectando…' : '🔍 Detectar de nuevo'}
          </button>
          <div className="flex-1" />
          {error && <span className="text-[11px] text-danger">{error}</span>}
          <button onClick={onClose} className="text-xs font-semibold px-3.5 py-2 rounded-md bg-panel2 text-ink-dim hover:text-ink">
            Cancelar
          </button>
          <button
            onClick={save}
            disabled={!!busy || areas.length === 0}
            className="text-xs font-semibold px-3.5 py-2 rounded-md bg-trigger text-[#0b1512] disabled:opacity-50"
          >
            {busy === 'save' ? 'Guardando…' : 'Guardar casas'}
          </button>
        </div>
      </div>
    </div>
  );
}
