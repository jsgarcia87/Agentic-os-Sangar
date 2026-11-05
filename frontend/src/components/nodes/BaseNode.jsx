import { Handle, Position } from 'reactflow';
import { CATEGORY_STYLES } from '../../nodeDefinitions/registry.js';

// Nodo genérico: el aspecto (color, icono, franja superior) sale de la categoría;
// el contenido (título/subtítulo) sale de `data`. Los nodos con más de una salida
// (hoy solo ifCondition) declaran `data.outputs = ['true', 'false']`.
export default function BaseNode({ data, selected }) {
  const style = CATEGORY_STYLES[data.category] || CATEGORY_STYLES.action;
  const outputs = data.outputs || (data.hasOutput === false ? [] : [null]);

  return (
    <div
      className={`w-[210px] rounded-[10px] border bg-panel shadow-lg transition-shadow ${
        selected ? 'border-ink-dim ring-1 ring-ink-dim' : 'border-line'
      }`}
    >
      <div className={`h-[3px] rounded-t-[10px] ${style.strip}`} />

      {data.hasInput !== false && (
        <Handle
          type="target"
          position={Position.Left}
          className="!w-[11px] !h-[11px] !bg-canvas !border-2 !border-ink-faint"
        />
      )}

      <div className="flex items-start gap-[9px] px-3 pt-2.5">
        <div
          className={`w-[26px] h-[26px] rounded-[7px] flex items-center justify-center text-[13px] flex-none ${style.iconBg} ${style.iconText}`}
        >
          {style.icon}
        </div>
        <div>
          <div className="text-[12.5px] font-semibold leading-tight">{data.label}</div>
          <div className="font-mono text-[9.5px] uppercase tracking-wide text-ink-faint mt-0.5">
            {style.label}
          </div>
        </div>
      </div>
      <div className="text-[11px] text-ink-dim pl-[47px] pr-3 pb-3 pt-1.5 leading-snug">
        {data.sub}
      </div>

      {outputs.map((portId, i) => (
        <Handle
          key={portId || 'o'}
          type="source"
          id={portId || undefined}
          position={Position.Right}
          style={outputs.length > 1 ? { top: i === 0 ? '38%' : '62%' } : undefined}
          className="!w-[11px] !h-[11px] !bg-canvas !border-2 !border-ink-faint"
        />
      ))}
    </div>
  );
}
