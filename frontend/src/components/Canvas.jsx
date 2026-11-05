import { useCallback, useMemo, useRef } from 'react';
import ReactFlow, {
  Background,
  Controls,
  addEdge,
  applyNodeChanges,
  applyEdgeChanges,
  useNodesState,
  useEdgesState,
  ReactFlowProvider,
  useReactFlow,
} from 'reactflow';
import BaseNode from './nodes/BaseNode.jsx';
import { NODE_PALETTE } from '../nodeDefinitions/registry.js';

let idCounter = 0;
const nextId = () => `node_${Date.now()}_${idCounter++}`;

function buildNodeData(paletteItem) {
  return {
    label: paletteItem.label,
    sub: 'Nodo nuevo — configura sus parámetros a la derecha',
    category: paletteItem.category,
    hasInput: paletteItem.category !== 'trigger',
    outputs: paletteItem.type === 'ifCondition' ? ['true', 'false'] : [null],
    fields: paletteItem.defaultData,
  };
}

function CanvasInner({ nodes, edges, setNodes, setEdges, onSelectNode }) {
  const wrapperRef = useRef(null);
  const { screenToFlowPosition } = useReactFlow();

  const nodeTypes = useMemo(() => ({ base: BaseNode }), []);

  const onConnect = useCallback(
    (connection) => setEdges((eds) => addEdge({ ...connection, type: 'default' }, eds)),
    [setEdges],
  );

  const onDrop = useCallback(
    (event) => {
      event.preventDefault();
      const type = event.dataTransfer.getData('application/node-type');
      const paletteItem = NODE_PALETTE.find((n) => n.type === type);
      if (!paletteItem) return;

      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });

      setNodes((nds) => [
        ...nds,
        {
          id: nextId(),
          type: 'base',
          position,
          data: buildNodeData(paletteItem),
        },
      ]);
    },
    [screenToFlowPosition, setNodes],
  );

  const onDragOver = useCallback((event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  return (
    <div className="flex-1 min-w-0" ref={wrapperRef} onDrop={onDrop} onDragOver={onDragOver}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={(changes) => setNodes((nds) => applyNodeChanges(changes, nds))}
        onEdgesChange={(changes) => setEdges((eds) => applyEdgeChanges(changes, eds))}
        onConnect={onConnect}
        onNodeClick={(_, node) => onSelectNode(node)}
        onPaneClick={() => onSelectNode(null)}
        nodeTypes={nodeTypes}
        fitView
        proOptions={{ hideAttribution: true }}
      >
        <Background color="#262A35" gap={22} size={1.4} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}

export default function Canvas({ initialNodes, initialEdges, onNodesEdgesChange, onSelectNode }) {
  const [nodes, setNodes] = useNodesState(initialNodes);
  const [edges, setEdges] = useEdgesState(initialEdges);

  // Notifica al padre (App.jsx) para que pueda serializar {nodes, edges} al guardar.
  const wrappedSetNodes = useCallback(
    (updater) => {
      setNodes((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        onNodesEdgesChange?.(next, edges);
        return next;
      });
    },
    [setNodes, edges, onNodesEdgesChange],
  );

  const wrappedSetEdges = useCallback(
    (updater) => {
      setEdges((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        onNodesEdgesChange?.(nodes, next);
        return next;
      });
    },
    [setEdges, nodes, onNodesEdgesChange],
  );

  return (
    <ReactFlowProvider>
      <CanvasInner
        nodes={nodes}
        edges={edges}
        setNodes={wrappedSetNodes}
        setEdges={wrappedSetEdges}
        onSelectNode={onSelectNode}
      />
    </ReactFlowProvider>
  );
}
