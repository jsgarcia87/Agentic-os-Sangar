import { useEffect, useState } from 'react';
import CityScene, { useCityLayout } from './CityScene.jsx';
import AreasEditor from './AreasEditor.jsx';
import { api } from '../lib/api.js';
import UsagePanel from './UsagePanel.jsx';
import { NewAgentModal, NewProjectModal } from './RegistryModals.jsx';
import { ReviewPanel, StepPicker } from './WorkPanels.jsx';

const POLL_MS = 3000;

// Colores de ciudades y OVNIs: vienen del backend (data/colors.json), no del código.
const FALLBACK_COLOR = '#9CA3AF';

export default function AgenticOsView() {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  // Selección: { kind: 'project', id } · { kind: 'house', project, area } · { kind: 'agent', id }
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState(null); // misión a punto de enviarse: { agent, project, area, type, model, notes }
  const [editingAreas, setEditingAreas] = useState(null); // id del proyecto cuyas casas se editan
  const [report, setReport] = useState(null); // informe abierto: { mission, text }
  const [review, setReview] = useState(null); // misión de trabajo cuyo diff se está revisando
  const [showUsage, setShowUsage] = useState(false);
  const [creating, setCreating] = useState(null); // 'project' | 'agent' | null
  const [notice, setNotice] = useState(null);
  const [budget, setBudget] = useState(null);

  // El límite de consumo se revisa cada 30 s (y al cerrar el panel de consumo, por si cambió).
  useEffect(() => {
    let cancelled = false;
    const load = () => api.getBudget().then((b) => !cancelled && setBudget(b)).catch(() => {});
    load();
    const timer = setInterval(load, 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [showUsage]);
  const budgetLevel = [budget?.day?.level, budget?.week?.level].includes('blocked')
    ? 'blocked'
    : [budget?.day?.level, budget?.week?.level].includes('warning')
      ? 'warning'
      : null;

  // Esc cancela, de dentro afuera: informe → tarjeta de misión → selección.
  useEffect(() => {
    function onKey(e) {
      if (e.key !== 'Escape') return;
      if (editingAreas) setEditingAreas(null);
      else if (review) setReview(null);
      else if (creating) setCreating(null);
      else if (showUsage) setShowUsage(false);
      else if (report) setReport(null);
      else if (draft) setDraft(null);
      else setSelected(null);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [report, draft, showUsage, creating, review, editingAreas]);

  // Sondeo del estado del OS: el hook de Claude Code actualiza data/agents-status.json
  // y aquí lo vemos en unos segundos.
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const next = await api.getOsState();
        if (!cancelled) {
          setState(next);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
    load();
    const timer = setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  // Ciudades (proyectos) con sus casas (áreas), colocadas alrededor del hangar.
  const layout = useCityLayout(state?.projects ?? []);
  const buildingMap = layout.cityMap;
  const buildings = layout.cities;
  const agents = state?.agents ?? [];
  const working = agents.filter((a) => a.status === 'working');

  const selectedProject = selected?.kind === 'project' ? buildingMap[selected.id] : null;
  const selectedHouse = selected?.kind === 'house' ? layout.houseMap[`${selected.project}/${selected.area}`] : null;
  const selectedAgent = selected?.kind === 'agent' ? agents.find((a) => a.id === selected.id) : null;

  // Con un OVNI seleccionado, clic en una casa (o en la ciudad) = preparar misión allí; si no, ver su detalle.
  function handleHouseClick(projectId, areaId) {
    if (selectedAgent) setDraft({ agent: selectedAgent.id, project: projectId, area: areaId, type: 'inspect', model: 'sonnet', notes: '' });
    else setSelected({ kind: 'house', project: projectId, area: areaId });
  }

  function handleCityClick(projectId) {
    if (selectedAgent) setDraft({ agent: selectedAgent.id, project: projectId, area: null, type: 'inspect', model: 'sonnet', notes: '' });
    else setSelected({ kind: 'project', id: projectId });
  }

  async function openReport(mission) {
    // Las misiones de trabajo terminadas se abren en la revisión del diff.
    if (mission.kind === 'work' && mission.status === 'review') {
      setReview(mission);
      return;
    }
    try {
      setReport({ mission, text: await api.getMissionReport(mission.id) });
    } catch (err) {
      setReport({ mission, text: `No se pudo leer el informe: ${err.message}` });
    }
  }

  async function refreshState() {
    setState(await api.getOsState().catch(() => state));
  }

  function showNotice(text) {
    setNotice(text);
    setTimeout(() => setNotice(null), 6000);
  }

  async function handleWorkStarted(mission) {
    setReport(null);
    await refreshState();
    showNotice(`🔧 ${mission.agent} ha despegado hacia ${mission.areaLabel ?? ''} de ${buildingMap[mission.project]?.name ?? mission.project}`);
  }

  async function handleWorkDecided(action) {
    const m = review;
    setReview(null);
    await refreshState();
    showNotice(
      action === 'keep'
        ? `✓ Cambios de ${m.agent} conservados en tu carpeta (sin commit)`
        : `↩ Cambios de ${m.agent} deshechos: los archivos vuelven a como estaban`,
    );
  }

  async function handleCreated(kind, item) {
    setCreating(null);
    setState(await api.getOsState().catch(() => state));
    const text =
      kind === 'project'
        ? `🏗 ${item.name} ya está en la ciudad${item.color?.chart ? '' : ' (en la gráfica de consumo cuenta dentro de "Otros")'}`
        : `🛸 ${item.id} ha llegado al hangar. En el chat estará disponible al abrir una sesión nueva.`;
    setNotice(text);
    setTimeout(() => setNotice(null), 6000);
  }

  async function handleMissionSent() {
    setDraft(null);
    setSelected(null);
    setState(await api.getOsState().catch(() => state));
  }

  if (!state) {
    return (
      <div className="flex-1 flex items-center justify-center text-ink-faint text-[13px] bg-[#0B0D13]">
        {error ? `No se puede leer el Agentic OS (${error}). ¿Está arrancado el backend?` : 'Cargando Agentic OS…'}
      </div>
    );
  }

  return (
    <div className="flex-1 w-full h-full relative bg-[#0B0D13] overflow-hidden select-none">
      <CityScene
        layout={layout}
        agents={agents}
        locks={state.locks ?? []}
        selection={{
          project: selectedProject?.id ?? selectedHouse?.project ?? null,
          area: selectedHouse?.id ?? null,
          agent: selectedAgent?.id ?? null,
        }}
        onSelectCity={handleCityClick}
        onSelectHouse={handleHouseClick}
        onSelectAgent={(id) => setSelected({ kind: 'agent', id })}
      />

      {/* HUD superior */}
      <button
        onClick={() => setShowUsage(true)}
        className="absolute top-5 right-6 z-10 flex items-center gap-2 bg-panel/85 backdrop-blur-md border border-line px-3.5 py-1.5 rounded-full shadow-xl text-xs font-semibold text-ink-dim hover:text-ink"
      >
        📊 Consumo
        {budgetLevel === 'warning' && <span className="text-logic">· ⚠ cerca del límite</span>}
        {budgetLevel === 'blocked' && <span className="text-danger">· 🛑 límite alcanzado</span>}
      </button>

      <div className="absolute top-5 left-6 z-10 pointer-events-none">
        <div className="flex items-center gap-2.5 bg-panel/85 backdrop-blur-md border border-line px-3.5 py-1.5 rounded-full shadow-xl">
          <span className={`w-2.5 h-2.5 rounded-full ${working.length ? 'bg-trigger animate-pulse' : 'bg-line'}`} />
          <span className="text-xs font-bold tracking-wider text-ink uppercase">
            Agentic OS · {working.length} de {agents.length} agentes trabajando
          </span>
        </div>
        {error && <p className="text-[11.5px] text-danger mt-2">Sin conexión con el backend: mostrando el último estado.</p>}
      </div>

      {selectedAgent && !draft && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-10 pointer-events-none">
          <div
            className="flex items-center gap-2 bg-panel/95 backdrop-blur-md border px-4 py-2 rounded-full shadow-xl text-xs text-ink"
            style={{ borderColor: selectedAgent.color ?? FALLBACK_COLOR }}
          >
            <span>🛸</span>
            <span>
              <b>{selectedAgent.id}</b> listo · haz clic en una casa para enviarlo a una misión
            </span>
            <span className="text-ink-faint">(Esc cancela)</span>
          </div>
        </div>
      )}

      {/* HUD izquierdo: agentes y proyectos */}
      <div className="absolute top-20 left-6 z-10 w-64 flex flex-col gap-1.5 pointer-events-auto max-h-[calc(100vh-200px)] overflow-y-auto pr-1">
        <SectionHeader title="Agentes" onAdd={() => setCreating('agent')} addLabel="Nuevo agente" />
        {agents.map((a) => {
          const isSelected = selectedAgent?.id === a.id;
          const house = a.status === 'working' && layout.houseMap[`${a.project}/${a.area}`];
          const where = a.waitingOn
            ? `⏳ Esperando a ${a.waitingOn.agent} (${a.waitingOn.file})`
            : a.status === 'working'
              ? `${buildingMap[a.project]?.name ?? 'proyecto sin identificar'}${house ? ` · ${house.name}` : ''}`
              : 'En el hangar';
          return (
            <button
              key={a.id}
              onClick={() => setSelected({ kind: 'agent', id: a.id })}
              className={`w-full text-left px-3 py-2 rounded-lg border transition-all ${
                isSelected ? 'bg-panel2 border-line text-ink shadow-lg' : 'bg-panel/75 border-transparent hover:bg-panel2/60 text-ink-dim hover:text-ink'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`w-2.5 h-2.5 rounded-full flex-none ${a.status === 'working' ? 'animate-pulse' : ''}`}
                  style={{ backgroundColor: a.color ?? FALLBACK_COLOR }}
                />
                <span className="text-xs font-semibold">{a.id}</span>
              </div>
              <div className="text-[10.5px] mt-0.5 ml-5 truncate opacity-80">{where}</div>
            </button>
          );
        })}

        <SectionHeader title="Proyectos" onAdd={() => setCreating('project')} addLabel="Nuevo proyecto" className="mt-3" />
        {buildings.map((b) => {
          const isSelected = selectedProject?.id === b.id;
          return (
            <button
              key={b.id}
              onClick={() => setSelected({ kind: 'project', id: b.id })}
              className={`w-full text-left px-3 py-2 rounded-lg border transition-all flex items-center justify-between ${
                isSelected ? 'bg-panel2 border-line text-ink shadow-lg' : 'bg-panel/75 border-transparent hover:bg-panel2/60 text-ink-dim hover:text-ink'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full flex-none" style={{ backgroundColor: b.color }} />
                <span className="text-xs font-semibold truncate">{b.name}</span>
              </div>
              <span className="text-[10px] font-mono opacity-70 flex-none">{b.nextSteps.length}</span>
            </button>
          );
        })}

        <MissionList missions={state.missions} labels={state.missionTypes} projects={buildingMap} onOpen={openReport} />
      </div>

      {/* HUD inferior derecho: detalle de la selección o, si no hay, el log del día */}
      <div className="absolute bottom-6 right-6 z-10 w-80 bg-panel/95 backdrop-blur-lg border border-line rounded-xl p-4 shadow-2xl pointer-events-auto max-h-[60vh] overflow-y-auto">
        {selectedHouse ? (
          <HouseDetail
            house={selectedHouse}
            city={buildingMap[selectedHouse.project]}
            agents={agents.filter((a) => a.status === 'working' && a.project === selectedHouse.project && a.area === selectedHouse.id)}
            lock={(state.locks ?? []).find((l) => l.project === selectedHouse.project && l.area === selectedHouse.id)}
          />
        ) : selectedProject ? (
          <ProjectDetail
            project={selectedProject}
            agents={agents.filter((a) => a.status === 'working' && a.project === selectedProject.id)}
            locks={(state.locks ?? []).filter((l) => l.project === selectedProject.id)}
            onSelectHouse={(areaId) => setSelected({ kind: 'house', project: selectedProject.id, area: areaId })}
            onEditAreas={() => setEditingAreas(selectedProject.id)}
          />
        ) : selectedAgent ? (
          <AgentDetail agent={selectedAgent} projectName={buildingMap[selectedAgent.project ?? selectedAgent.lastProject]?.name} />
        ) : (
          <LogDetail log={state.log} inboxCount={state.inboxCount} />
        )}
        {selected && (
          <button onClick={() => setSelected(null)} className="mt-3 text-[11px] text-ink-faint hover:text-ink">
            ← Ver log del día
          </button>
        )}
      </div>

      <div className="absolute bottom-6 left-6 z-10 pointer-events-none text-[11px] text-ink-faint/80 flex items-center gap-3">
        <span>🏙 Ciudad = proyecto · 🏠 casa = área</span>
        <span>•</span>
        <span>🛸 Clic en un OVNI y luego en una casa para mandarlo de misión</span>
        <span>•</span>
        <span>〰 Las líneas son naves coordinándose</span>
      </div>

      {draft && (
        <MissionCard
          draft={draft}
          onChange={setDraft}
          agent={agents.find((a) => a.id === draft.agent)}
          project={buildingMap[draft.project]}
          house={draft.area ? layout.houseMap[`${draft.project}/${draft.area}`] : null}
          missionTypes={state.missionTypes}
          missionModels={state.missionModels}
          onCancel={() => setDraft(null)}
          onSent={handleMissionSent}
          onWorkStarted={(m) => {
            handleMissionSent();
            showNotice(`🔧 ${m.agent} ha despegado hacia ${m.areaLabel ?? ''} de ${buildingMap[m.project]?.name ?? m.project}`);
          }}
        />
      )}

      {editingAreas && buildingMap[editingAreas] && (
        <AreasEditor
          project={buildingMap[editingAreas]}
          onClose={() => setEditingAreas(null)}
          onSaved={async () => {
            setEditingAreas(null);
            await refreshState();
            showNotice('🏘 Casas guardadas');
          }}
        />
      )}

      {creating === 'project' && (
        <NewProjectModal agents={agents} onClose={() => setCreating(null)} onCreated={(p) => handleCreated('project', p)} />
      )}
      {creating === 'agent' && (
        <NewAgentModal projects={buildings} onClose={() => setCreating(null)} onCreated={(a) => handleCreated('agent', a)} />
      )}
      {notice && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 bg-panel2 border border-trigger rounded-lg px-4 py-2.5 text-[12.5px] font-medium text-ink shadow-xl pointer-events-none">
          {notice}
        </div>
      )}

      {showUsage && (
        <UsagePanel onClose={() => setShowUsage(false)} agentColors={Object.fromEntries(agents.map((a) => [a.id, a.color]))} />
      )}

      {report && (
        <ReportViewer
          report={report}
          projectName={buildingMap[report.mission.project]?.name}
          onClose={() => setReport(null)}
          footer={
            report.mission.kind !== 'work' && (
              <StepPicker
                mission={report.mission}
                text={report.text}
                project={buildingMap[report.mission.project]}
                agent={agents.find((a) => a.id === report.mission.agent)}
                agents={agents}
                onStarted={handleWorkStarted}
              />
            )
          }
        />
      )}
      {review && (
        <ReviewPanel
          mission={review}
          projectName={buildingMap[review.project]?.name}
          onClose={() => setReview(null)}
          onDecided={handleWorkDecided}
        />
      )}
    </div>
  );
}

function StepList({ title, items }) {
  if (!items?.length) return null;
  return (
    <div className="mt-3">
      <div className="text-[10px] font-bold text-ink-faint uppercase mb-1.5">{title}</div>
      <ul className="space-y-1">
        {items.slice(0, 6).map((item, i) => (
          <li key={i} className="text-xs text-ink-dim leading-snug">· {item}</li>
        ))}
      </ul>
    </div>
  );
}

function ProjectDetail({ project, agents, locks, onSelectHouse, onEditAreas }) {
  return (
    <>
      <div className="flex items-center gap-2 mb-2">
        <span className="w-3 h-3 rounded-full" style={{ backgroundColor: project.color }} />
        <h3 className="text-sm font-bold text-ink truncate">{project.name}</h3>
      </div>
      <p className="text-xs text-ink-dim leading-relaxed">{project.status ?? 'Sin estado registrado.'}</p>
      <div className="text-[11px] text-ink-faint mt-2">
        Agente principal: <span className="text-ink font-semibold">{project.agent ?? '—'}</span>
        {agents.length > 0 && <> · Trabajando ahora: <span className="text-trigger font-semibold">{agents.map((a) => a.id).join(', ')}</span></>}
      </div>

      <div className="flex items-center justify-between mt-3 mb-1.5">
        <div className="text-[10px] font-bold text-ink-faint uppercase">Casas</div>
        <button onClick={onEditAreas} className="text-[11px] text-ink-dim hover:text-ink">✏️ Editar</button>
      </div>
      <div className="grid grid-cols-2 gap-1">
        {project.houses.map((h) => {
          const lock = locks.find((l) => l.area === h.id);
          return (
            <button
              key={h.id}
              onClick={() => onSelectHouse(h.id)}
              className="text-left text-[11px] px-2 py-1.5 rounded-md bg-panel2/60 hover:bg-panel2 text-ink-dim hover:text-ink truncate"
              title={h.paths.join(', ')}
            >
              {h.icon} {h.label}
              {lock && <span className="text-logic"> · 🔒 {lock.agent}</span>}
            </button>
          );
        })}
      </div>
      {!project.workable && (
        <p className="text-[10.5px] text-ink-faint mt-2">🔒 Aquí solo se inspecciona: los agentes no pueden editar este proyecto desde el panel.</p>
      )}
      <StepList title="Próximos pasos" items={project.nextSteps} />
    </>
  );
}

function HouseDetail({ house, city, agents, lock }) {
  return (
    <>
      <div className="flex items-center gap-2 mb-1">
        <span className="text-base">{house.icon}</span>
        <h3 className="text-sm font-bold text-ink truncate">{house.label}</h3>
      </div>
      <div className="text-[11px] text-ink-faint mb-2">
        Casa de <span className="text-ink">{city?.name}</span>
      </div>
      <div className="text-[10px] font-bold text-ink-faint uppercase mb-1">Cubre</div>
      <ul className="space-y-0.5 mb-2">
        {house.paths.map((p) => (
          <li key={p} className="text-[11px] font-mono text-ink-dim truncate">
            {p}
          </li>
        ))}
      </ul>
      {agents.length > 0 && (
        <div className="text-[11px] text-ink-dim">
          🛸 Trabajando aquí: <span className="text-trigger font-semibold">{agents.map((a) => a.id).join(', ')}</span>
        </div>
      )}
      {lock && (
        <div className="text-[11px] text-logic mt-1">
          🔒 {lock.agent} tiene reservados {lock.files} archivo(s) de esta casa hasta que revises sus cambios.
        </div>
      )}
      <p className="text-[10.5px] text-ink-faint mt-3">Selecciona un OVNI y haz clic en esta casa para mandarlo aquí.</p>
    </>
  );
}

function AgentDetail({ agent, projectName }) {
  const working = agent.status === 'working';
  return (
    <>
      <div className="flex items-center gap-2 mb-2">
        <span className="w-3 h-3 rounded-full" style={{ backgroundColor: agent.color ?? FALLBACK_COLOR }} />
        <h3 className="text-sm font-bold text-ink">{agent.id}</h3>
        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded uppercase ${working ? 'bg-trigger/20 text-trigger' : 'bg-line text-ink-dim'}`}>
          {working ? 'Trabajando' : 'En el hangar'}
        </span>
      </div>
      <p className="text-xs text-ink-dim leading-relaxed">{agent.description}</p>
      {agent.waitingOn && (
        <div className="bg-logic/10 border border-logic/40 rounded-lg p-2.5 mt-3 text-xs text-logic">
          ⏳ Esperando su turno: <b>{agent.waitingOn.agent}</b> tiene reservado <span className="font-mono">{agent.waitingOn.file}</span>.
          Seguirá en cuanto se libere.
        </div>
      )}
      {agent.task && (
        <div className="bg-panel2/70 border border-line/60 rounded-lg p-2.5 mt-3 text-xs">
          <div className="text-[10px] font-bold text-ink-faint uppercase mb-1">{working ? 'Tarea actual' : 'Última tarea'}</div>
          <div className="text-ink">{agent.task}</div>
          {projectName && <div className="text-ink-faint mt-1">{projectName}</div>}
        </div>
      )}
    </>
  );
}

function LogDetail({ log, inboxCount }) {
  return (
    <>
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-bold text-ink">Log del día</h3>
        <span className="text-[11px] text-ink-faint font-mono">{log?.date ?? '—'}</span>
      </div>
      {!log && <p className="text-xs text-ink-dim">Todavía no hay logs. Lanza /daily-sync en Claude Code.</p>}
      <StepList title="Sesiones" items={log?.sessions} />
      <StepList title="Siguientes pasos" items={log?.nextSteps} />
      <div className="text-[11px] text-ink-faint mt-3 pt-2 border-t border-line/60">
        Inbox: <span className="text-ink font-semibold">{inboxCount}</span> por triar
      </div>
    </>
  );
}

const MISSION_STATUS = {
  running: { icon: '⏳', text: 'en curso' },
  done: { icon: '✓', text: 'ver informe' },
  review: { icon: '👀', text: 'revisar cambios' },
  kept: { icon: '✓', text: 'conservado' },
  undone: { icon: '↩', text: 'deshecho' },
  error: { icon: '✗', text: 'error' },
};

function MissionList({ missions, labels, projects, onOpen }) {
  if (!missions?.length) return null;
  return (
    <>
      <div className="text-[11px] font-semibold text-ink-dim uppercase tracking-wider mt-3 mb-1 px-1">Misiones</div>
      {missions.slice(0, 6).map((m) => {
        const status = MISSION_STATUS[m.status] ?? MISSION_STATUS.error;
        return (
          <button
            key={m.id}
            disabled={m.status === 'running' || (m.status !== 'review' && !m.report)}
            onClick={() => onOpen(m)}
            title={m.error ?? ''}
            className="w-full text-left px-3 py-2 rounded-lg bg-panel/75 border border-transparent enabled:hover:bg-panel2/60 text-ink-dim enabled:hover:text-ink"
          >
            <div className="flex items-center gap-2 text-xs">
              <span
                className={
                  m.status === 'running' || m.status === 'review'
                    ? 'animate-pulse text-logic'
                    : m.status === 'error'
                      ? 'text-danger'
                      : m.status === 'undone'
                        ? 'text-ink-faint'
                        : 'text-trigger'
                }
              >
                {status.icon}
              </span>
              <span className="font-semibold truncate">
                {m.kind === 'work' ? '🔧 ' : ''}
                {m.agent} → {projects[m.project]?.name ?? m.project}
              </span>
            </div>
            <div className="text-[10.5px] mt-0.5 ml-5 truncate opacity-80">
              {m.kind === 'work' ? 'Trabajo' : labels?.[m.type] ?? m.type}
              {m.areaLabel ? ` · ${m.areaLabel}` : ''}
              {m.model ? ` · ${m.model[0].toUpperCase()}${m.model.slice(1)}` : ''} · {m.status === 'error' ? m.error : status.text}
            </div>
          </button>
        );
      })}
    </>
  );
}

function MissionCard({ draft, onChange, agent, project, house, missionTypes, missionModels, onCancel, onSent, onWorkStarted }) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const busy = agent?.status === 'working';
  const color = agent?.color ?? FALLBACK_COLOR;

  const working = draft.type === 'work';
  const types = { ...missionTypes, ...(project?.workable ? { work: '🔧 Trabajar (edita archivos)' } : {}) };

  async function send() {
    setSending(true);
    setError(null);
    try {
      if (working) {
        onWorkStarted(await api.startWork({ agent: draft.agent, project: draft.project, area: draft.area, notes: draft.notes, model: draft.model }));
      } else {
        await api.startMission(draft);
        onSent();
      }
    } catch (err) {
      setError(err.message);
      setSending(false);
    }
  }

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/40 pointer-events-auto" onClick={onCancel}>
      <div
        className="w-[420px] max-w-[calc(100%-32px)] bg-panel border border-line rounded-xl p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 text-sm font-bold text-ink">
          <span className="w-3 h-3 rounded-full" style={{ backgroundColor: color }} />
          <span>{draft.agent}</span>
          <span className="text-ink-faint">→</span>
          <span className="w-3 h-3 rounded-full" style={{ backgroundColor: project?.color }} />
          <span className="truncate">{project?.name}</span>
        </div>
        <div className="text-[11px] text-ink-faint mt-1">{house ? `Casa: ${house.name}` : 'Todo el proyecto'}</div>

        <div className="text-[10px] font-bold text-ink-faint uppercase mt-4 mb-1.5">Misión</div>
        <div className="grid grid-cols-2 gap-1.5">
          {Object.entries(types).map(([id, label]) => (
            <button
              key={id}
              onClick={() => onChange({ ...draft, type: id })}
              className={`text-xs font-semibold px-3 py-2 rounded-lg border text-left ${
                draft.type === id ? 'bg-panel2 text-ink' : 'border-line/60 text-ink-dim hover:text-ink'
              }`}
              style={draft.type === id ? { borderColor: color } : undefined}
            >
              {label}
            </button>
          ))}
        </div>

        {missionModels && (
          <>
            <div className="text-[10px] font-bold text-ink-faint uppercase mt-4 mb-1.5">Modelo</div>
            <div className="grid grid-cols-2 gap-1.5">
              {Object.entries(missionModels).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => onChange({ ...draft, model: id })}
                  className={`text-xs font-semibold px-3 py-2 rounded-lg border text-left ${
                    draft.model === id ? 'bg-panel2 text-ink' : 'border-line/60 text-ink-dim hover:text-ink'
                  }`}
                  style={draft.model === id ? { borderColor: color } : undefined}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        )}

        <div className="text-[10px] font-bold text-ink-faint uppercase mt-4 mb-1.5">
          Instrucciones {draft.type === 'free' || working ? '' : '(opcional)'}
        </div>
        <textarea
          autoFocus
          rows={3}
          value={draft.notes}
          onChange={(e) => onChange({ ...draft, notes: e.target.value })}
          placeholder={working ? 'Ej.: sube el contraste del texto gris a 4,5:1 en TaskList' : 'Ej.: céntrate en el rendimiento en móvil'}
          className="w-full bg-panel2 border border-line/60 rounded-lg px-3 py-2 text-xs text-ink outline-none focus:border-line resize-none"
        />

        <p className="text-[11px] text-ink-faint mt-2">
          {working
            ? '🔧 Edita tus archivos locales directamente (sin commit). Reserva cada archivo en el tablón y, al terminar, tú decides: conservar o deshacer.'
            : '🔒 Solo lectura: el agente revisa y te deja un informe, pero no cambia nada.'}
        </p>
        {busy && <p className="text-[11px] text-logic mt-1">{draft.agent} está ocupado ahora mismo; espera a que vuelva al hangar.</p>}
        {error && <p className="text-[11px] text-danger mt-1">{error}</p>}

        <div className="flex justify-end gap-2 mt-4">
          <button onClick={onCancel} className="text-xs font-semibold px-3.5 py-2 rounded-md bg-panel2 text-ink-dim hover:text-ink">
            Cancelar
          </button>
          <button
            onClick={send}
            disabled={sending || busy || ((draft.type === 'free' || working) && !draft.notes.trim())}
            className={`text-xs font-semibold px-3.5 py-2 rounded-md disabled:opacity-50 ${working ? 'bg-logic text-[#1a1203]' : 'bg-trigger text-[#0b1512]'}`}
          >
            {sending ? 'Despegando…' : working ? '🔧 Empezar a trabajar' : '🚀 Enviar misión'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ReportViewer({ report, projectName, onClose, footer }) {
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/50 pointer-events-auto" onClick={onClose}>
      <div
        className="w-[720px] max-w-[calc(100%-32px)] max-h-[80vh] flex flex-col bg-panel border border-line rounded-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-line">
          <div className="text-sm font-bold text-ink truncate">
            Informe · {report.mission.agent} → {projectName ?? report.mission.project}
          </div>
          <button onClick={onClose} className="text-ink-dim hover:text-ink text-sm px-2">
            ✕
          </button>
        </div>
        <pre className="flex-1 overflow-y-auto px-5 py-4 text-[12.5px] leading-relaxed text-ink-dim whitespace-pre-wrap font-sans">
          {report.text}
        </pre>
        <div className="px-5 py-2 border-t border-line text-[11px] text-ink-faint font-mono truncate">{report.mission.report}</div>
        {footer}
      </div>
    </div>
  );
}

function SectionHeader({ title, onAdd, addLabel, className = '' }) {
  return (
    <div className={`flex items-center justify-between mb-1 px-1 ${className}`}>
      <span className="text-[11px] font-semibold text-ink-dim uppercase tracking-wider">{title}</span>
      <button
        onClick={onAdd}
        title={addLabel}
        aria-label={addLabel}
        className="text-[13px] leading-none w-5 h-5 rounded-md text-ink-dim hover:text-ink hover:bg-panel2"
      >
        ＋
      </button>
    </div>
  );
}
