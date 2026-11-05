import { CATEGORY_STYLES } from '../nodeDefinitions/registry.js';

export default function Inspector({ node, onFieldChange }) {
  if (!node) {
    return (
      <div className="w-[280px] flex-none bg-panel border-l border-line p-[18px]">
        <p className="text-[12.5px] text-ink-faint text-center mt-10 px-2.5 leading-relaxed">
          Selecciona un nodo en el lienzo
          <br />
          para ver y editar su configuración.
        </p>
      </div>
    );
  }

  const style = CATEGORY_STYLES[node.data.category];
  const fields = node.data.fields || {};

  return (
    <div className="w-[280px] flex-none bg-panel border-l border-line p-[18px] overflow-y-auto">
      <div className="flex items-center gap-2.5 mb-1">
        <div className={`w-[26px] h-[26px] rounded-[7px] flex items-center justify-center text-[13px] ${style.iconBg} ${style.iconText}`}>
          {style.icon}
        </div>
        <div className="text-[14px] font-semibold">{node.data.label}</div>
      </div>
      <div className="font-mono text-[10.5px] uppercase tracking-wide text-ink-faint ml-9 mb-5">
        {style.label}
      </div>

      {Object.entries(fields).map(([key, value]) => (
        <div className="mb-3.5" key={key}>
          <label className="block text-[11px] text-ink-dim mb-1.5 font-medium">{key}</label>
          <input
            className="w-full bg-panel2 border border-line rounded-lg text-ink text-[12.5px] px-2.5 py-2 font-mono outline-none focus:border-ink-dim"
            value={typeof value === 'object' ? JSON.stringify(value) : value}
            onChange={(e) => onFieldChange(node.id, key, e.target.value)}
          />
        </div>
      ))}
    </div>
  );
}
