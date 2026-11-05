export default function Topbar({
  name,
  onNameChange,
  active,
  onToggleActive,
  onSave,
  onExecute,
  executing,
  viewMode = 'canvas',
  onViewModeChange,
}) {
  return (
    <div className="h-14 flex-none flex items-center gap-4 px-[18px] bg-panel border-b border-line z-20">
      <div className="w-[22px] h-[22px] relative flex-none">
        <svg viewBox="0 0 22 22" className="absolute inset-0 w-full h-full">
          <line x1="4" y1="14" x2="10" y2="6" stroke="#3a3f4d" strokeWidth="1.3" />
          <line x1="10" y1="6" x2="18" y2="14" stroke="#3a3f4d" strokeWidth="1.3" />
        </svg>
        <span className="absolute w-1.5 h-1.5 rounded-full bg-trigger" style={{ top: 0, left: 8 }} />
        <span className="absolute w-1.5 h-1.5 rounded-full bg-action" style={{ bottom: 0, left: 0 }} />
        <span className="absolute w-1.5 h-1.5 rounded-full bg-data" style={{ bottom: 0, right: 0 }} />
      </div>

      <input
        className="text-[14.5px] font-semibold bg-transparent border-none outline-none rounded-md px-2 py-1 hover:bg-panel2 focus:bg-panel2 min-w-[60px]"
        value={name}
        onChange={(e) => onNameChange(e.target.value)}
      />

      {/* Toggle selector de modo de vista (Editor vs Modo OVNIs) */}
      <div className="flex items-center bg-panel2 p-0.5 rounded-lg border border-line/60 ml-2">
        <button
          onClick={() => onViewModeChange && onViewModeChange('canvas')}
          className={`text-[12px] font-semibold px-2.5 py-1 rounded-md transition-all ${
            viewMode === 'canvas'
              ? 'bg-panel text-ink shadow-sm border border-line/80'
              : 'text-ink-dim hover:text-ink'
          }`}
        >
          ⛓ Editor
        </button>
        <button
          onClick={() => onViewModeChange && onViewModeChange('ufo')}
          className={`text-[12px] font-semibold px-2.5 py-1 rounded-md transition-all flex items-center gap-1.5 ${
            viewMode === 'ufo'
              ? 'bg-panel text-ink shadow-sm border border-line/80 text-trigger'
              : 'text-ink-dim hover:text-ink'
          }`}
        >
          <span>🛸 Modo OVNIs</span>
          <span className="w-1.5 h-1.5 rounded-full bg-trigger animate-pulse" />
        </button>
        <button
          onClick={() => onViewModeChange && onViewModeChange('os')}
          className={`text-[12px] font-semibold px-2.5 py-1 rounded-md transition-all ${
            viewMode === 'os'
              ? 'bg-panel text-ink shadow-sm border border-line/80 text-trigger'
              : 'text-ink-dim hover:text-ink'
          }`}
        >
          ◎ Agentic OS
        </button>
      </div>

      <div className="flex-1" />

      <button
        onClick={onToggleActive}
        className="flex items-center gap-2 text-[12.5px] text-ink-dim px-2.5 py-1.5 rounded-full bg-panel2"
      >
        <span>Activo</span>
        <span className={`w-8 h-[18px] rounded-full relative transition-colors ${active ? 'bg-trigger' : 'bg-line'}`}>
          <span
            className={`absolute top-0.5 left-0.5 w-3.5 h-3.5 rounded-full bg-canvas transition-transform ${
              active ? 'translate-x-3.5' : ''
            }`}
          />
        </span>
      </button>

      <button
        onClick={onSave}
        className="text-[12.5px] font-semibold rounded-md px-3.5 py-2 bg-panel2 text-ink-dim hover:text-ink"
      >
        Guardar
      </button>

      <button
        onClick={onExecute}
        disabled={executing}
        className="text-[12.5px] font-semibold rounded-md px-3.5 py-2 bg-trigger text-[#0b1512] disabled:opacity-50"
      >
        {executing ? '⏳ Ejecutando…' : '▶ Ejecutar'}
      </button>
    </div>
  );
}
