import { useEffect, useRef, useState } from 'react';
import Topbar from './components/Topbar.jsx';
import Sidebar from './components/Sidebar.jsx';
import Canvas from './components/Canvas.jsx';
import Inspector from './components/Inspector.jsx';
import UfoSystemView from './components/UfoSystemView.jsx';
import AgenticOsView from './components/AgenticOsView.jsx';
import { api } from './lib/api.js';

const EMPTY_DEFINITION = { nodes: [], edges: [] };
const VIEW_MODES = ['canvas', 'ufo', 'os'];

// La vista inicial se puede fijar con ?view=os (así se abre directamente el panel del Agentic OS).
function initialViewMode() {
  const view = new URLSearchParams(window.location.search).get('view');
  return VIEW_MODES.includes(view) ? view : 'canvas';
}

export default function App() {
  const [workflowId, setWorkflowId] = useState(null);
  const [name, setName] = useState('Workflow sin título');
  const [active, setActive] = useState(false);
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const [selectedNode, setSelectedNode] = useState(null);
  const [executing, setExecuting] = useState(false);
  const [toast, setToast] = useState(null);
  const [viewMode, setViewMode] = useState(initialViewMode); // 'canvas' | 'ufo' | 'os'
  const workflowRequested = useRef(false);
  const definitionRef = useRef(EMPTY_DEFINITION);

  // Mantiene ?view= en la URL para que recargar o guardar en favoritos conserve la vista.
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('view', viewMode);
    window.history.replaceState(null, '', url);
  }, [viewMode]);

  // Carga el primer workflow existente o crea uno de ejemplo vacío. El panel del
  // Agentic OS no lo necesita, así que solo se carga al entrar en el editor o en Modo OVNIs.
  useEffect(() => {
    if (viewMode === 'os' || workflowRequested.current) return;
    workflowRequested.current = true;
    (async () => {
      const list = await api.listWorkflows().catch(() => []);
      let workflow;
      if (list.length > 0) {
        workflow = await api.getWorkflow(list[0].id);
      } else {
        workflow = await api.createWorkflow({ name: 'Mi primer workflow', definition: EMPTY_DEFINITION });
      }
      setWorkflowId(workflow.id);
      setName(workflow.name);
      setActive(workflow.active);
      setNodes(workflow.definition?.nodes || []);
      setEdges(workflow.definition?.edges || []);
    })().catch((err) => {
      workflowRequested.current = false; // permite reintentar al volver a la vista
      showToast(`Error cargando workflow: ${err.message}`, true);
    });
  }, [viewMode]);

  function showToast(text, isError = false) {
    setToast({ text, isError });
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => setToast(null), 2500);
  }

  function handleNodesEdgesChange(nextNodes, nextEdges) {
    definitionRef.current = { nodes: nextNodes, edges: nextEdges };
    setNodes(nextNodes);
    setEdges(nextEdges);
  }

  function handleFieldChange(nodeId, key, value) {
    const nextNodes = nodes.map((n) =>
      n.id === nodeId ? { ...n, data: { ...n.data, fields: { ...n.data.fields, [key]: value } } } : n,
    );
    handleNodesEdgesChange(nextNodes, edges);
    setSelectedNode(nextNodes.find((n) => n.id === nodeId));
  }

  async function handleSave() {
    if (!workflowId) return;
    try {
      await api.updateWorkflow(workflowId, {
        name,
        active,
        definition: { nodes, edges },
      });
      showToast('Workflow guardado');
    } catch (err) {
      showToast(`Error al guardar: ${err.message}`, true);
    }
  }

  async function handleToggleActive() {
    const nextActive = !active;
    setActive(nextActive);
    if (workflowId) {
      await api.updateWorkflow(workflowId, { active: nextActive }).catch(() => {});
    }
  }

  async function handleExecute() {
    if (!workflowId) return;
    setExecuting(true);
    try {
      await handleSave(); // aseguramos que se ejecuta la versión guardada más reciente
      const { executionId } = await api.executeWorkflow(workflowId, {});
      await pollExecution(executionId);
    } catch (err) {
      showToast(`Error al ejecutar: ${err.message}`, true);
    } finally {
      setExecuting(false);
    }
  }

  async function pollExecution(executionId, attempts = 0) {
    if (attempts > 30) {
      showToast('La ejecución está tardando más de lo esperado', true);
      return;
    }
    const execution = await api.getExecution(executionId);
    if (execution.status === 'success') {
      showToast('✓ Workflow ejecutado correctamente');
      return;
    }
    if (execution.status === 'error') {
      showToast(`✗ Error en la ejecución: ${execution.error}`, true);
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
    return pollExecution(executionId, attempts + 1);
  }

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden relative">
      <Topbar
        name={name}
        onNameChange={setName}
        active={active}
        onToggleActive={handleToggleActive}
        onSave={handleSave}
        onExecute={handleExecute}
        executing={executing}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
      />
      <div className="flex flex-1 min-h-0">
        {/* El Agentic OS no depende del workflow cargado (ni de Postgres): va primero. */}
        {viewMode === 'os' ? (
          <AgenticOsView />
        ) : workflowId === null ? (
          <div className="flex-1 flex items-center justify-center text-ink-faint text-[13px]">
            Cargando workflow…
          </div>
        ) : viewMode === 'ufo' ? (
          <UfoSystemView nodes={nodes} edges={edges} onSelectNode={setSelectedNode} />
        ) : (
          <>
            <Sidebar />
            {/* key={workflowId} fuerza a remontar Canvas cuando cambia de workflow,
                para que useNodesState/useEdgesState arranquen con los datos correctos
                (initialNodes/initialEdges solo se usan en el montaje inicial). */}
            <Canvas
              key={workflowId}
              initialNodes={nodes}
              initialEdges={edges}
              onNodesEdgesChange={handleNodesEdgesChange}
              onSelectNode={setSelectedNode}
            />
            <Inspector node={selectedNode} onFieldChange={handleFieldChange} />
          </>
        )}
      </div>

      {toast && (
        <div
          className={`absolute top-[70px] right-6 px-4 py-2.5 rounded-lg text-[12.5px] font-medium shadow-xl border ${
            toast.isError ? 'bg-panel2 border-danger text-ink' : 'bg-panel2 border-trigger text-ink'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
