import { NODE_PALETTE, CATEGORY_STYLES } from '../nodeDefinitions/registry.js';

const GROUPS = [
  { category: 'trigger', title: 'Disparadores' },
  { category: 'logic', title: 'Lógica' },
  { category: 'action', title: 'Acciones' },
  { category: 'data', title: 'Datos' },
];

export default function Sidebar() {
  return (
    <div className="w-[216px] flex-none bg-panel border-r border-line py-4 px-3 overflow-y-auto">
      {GROUPS.map((group) => (
        <div key={group.category}>
          <h3 className="text-[10.5px] uppercase tracking-wider text-ink-faint font-semibold mt-4 mb-2 mx-1.5 first:mt-0.5">
            {group.title}
          </h3>
          {NODE_PALETTE.filter((n) => n.category === group.category).map((node) => (
            <div
              key={node.type}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('application/node-type', node.type)}
              className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg cursor-grab text-[12.5px] text-ink-dim hover:bg-panel2 hover:text-ink transition-colors select-none"
            >
              <span className={`w-2 h-2 rounded-full flex-none ${CATEGORY_STYLES[node.category].dot}`} />
              {node.label}
            </div>
          ))}
        </div>
      ))}
      <p className="text-[11px] text-ink-faint p-2.5 mt-1.5 border-t border-line leading-relaxed">
        Arrastra un nodo al lienzo para añadirlo al workflow.
      </p>
    </div>
  );
}
