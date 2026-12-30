import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Scene, { FLY_MS } from './scene/Scene.jsx';
import { AuthError, api, downloadBackup, tokenStore } from './api.js';
import { agentTarget, computeLayout, stopsOf } from './layout.js';
import { serverNow } from './clock.js';
import { THEMES, loadTheme, saveTheme } from './themes.js';
import {
  Masthead,
  Directory,
  Dock,
  ThemeSwitch,
  FlightBoard,
  CityPanel,
  PortPanel,
  VaultPanel,
  MissionPanel,
  RoutinesPanel,
  ChatPanel,
  AgentPanel,
  IncidentsPanel,
  StationPanel,
  Confirm,
  TokenPrompt,
  Toast,
} from './ui/Panels.jsx';

const LINGER_MS = 15000; // una ciudad sigue "trabajando" este tiempo tras el último pico de CPU

// Vuelos que no son misiones: actividad de una ciudad y copias que lanza Proxmox por su cuenta.
function useTransientFlights(world, missions) {
  const store = useRef(new Map());
  return useMemo(() => {
    if (!world) return [];
    const now = serverNow();
    const map = store.current;
    const seen = new Set();
    const ours = new Set(missions.map((m) => m.upid).filter(Boolean));

    const keep = (id, make) => {
      seen.add(id);
      const prev = map.get(id);
      if (!prev || (prev.endedAt && now - prev.endedAt > FLY_MS)) map.set(id, { ...make(), id, startedAt: now, endedAt: null, status: 'running', lastSeen: now });
      else Object.assign(prev, make(), { lastSeen: now });
    };

    for (const city of world.cities) {
      if (city.busy) keep(`work:${city.id}`, () => ({ type: 'work', code: `${Math.round(city.cpu)} % CPU`, target: { kind: 'city', id: city.id, label: city.name } }));
    }
    for (const t of world.tasks ?? []) {
      if (!ours.has(t.upid)) keep(`pve:${t.upid}`, () => ({ type: 'backup', code: 'PVE', target: { kind: 'vault', id: world.vault.id, label: world.vault.id }, external: true }));
    }
    for (const [id, f] of map) {
      const linger = id.startsWith('work:') ? LINGER_MS : 0;
      if (!seen.has(id) && !f.endedAt && now - f.lastSeen > linger) Object.assign(f, { endedAt: now, status: 'done' });
      if (f.endedAt && now - f.endedAt > FLY_MS * 1.5) map.delete(id);
    }
    return [...map.values()].map((f) => ({ ...f }));
  }, [world, missions]);
}

const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

export default function App() {
  const [meta, setMeta] = useState(null);
  const [world, setWorld] = useState(null);
  const [history, setHistory] = useState(null);
  const [missions, setMissions] = useState([]);
  const [routines, setRoutines] = useState([]);
  const [backups, setBackups] = useState(null);
  const [agentsInfo, setAgentsInfo] = useState(null);
  const [incidents, setIncidents] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [selection, setSelection] = useState(null); // {kind:'city'|'port'|'vault'|'mission'|'routines', id, house?}
  const [focus, setFocus] = useState({ kind: 'overview' }); // a dónde mira la cámara
  const [themeId, setThemeId] = useState(loadTheme);
  const [confirm, setConfirm] = useState(null);
  const [askToken, setAskToken] = useState(null);
  const [toast, setToast] = useState(null);
  const [searchScope, setSearchScope] = useState('*');
  const [, tick] = useState(0);
  const searchInput = useRef(null);
  const theme = THEMES[themeId];

  useEffect(() => {
    document.documentElement.dataset.theme = themeId;
    saveTheme(themeId);
  }, [themeId]);

  const notify = useCallback((text, tone = 'info') => setToast({ text, tone, at: Date.now() }), []);

  const refreshWorld = useCallback(() => api.world().then(setWorld).catch((e) => notify(`Sin conexión con Homeport: ${e.message}`, 'alarm')), [notify]);
  const refreshHistory = useCallback(() => api.history().then(setHistory).catch(() => {}), []);
  const refreshMissions = useCallback(() => api.missions().then(setMissions).catch(() => {}), []);
  const refreshRoutines = useCallback(() => api.routines().then(setRoutines).catch(() => {}), []);
  const refreshBackups = useCallback(() => api.backups().then(setBackups).catch(() => {}), []);
  const refreshAgents = useCallback(() => api.agents().then(setAgentsInfo).catch(() => {}), []);

  const refreshIncidents = useCallback(() => api.incidents().then(setIncidents).catch(() => {}), []);

  useEffect(() => {
    api.meta().then(setMeta).catch(() => {});
    refreshWorld();
    refreshHistory();
    refreshMissions();
    refreshRoutines();
    refreshBackups();
    refreshAgents();
    refreshIncidents();
    const timers = [
      setInterval(refreshIncidents, 4000),
      setInterval(refreshAgents, 4000),
      setInterval(refreshBackups, 15000),
      setInterval(refreshWorld, 5000),
      setInterval(refreshHistory, 5000),
      setInterval(refreshMissions, 2000),
      setInterval(refreshRoutines, 30000),
      setInterval(() => tick((x) => x + 1), 1000),
    ];
    return () => timers.forEach(clearInterval);
  }, [refreshWorld, refreshHistory, refreshMissions, refreshRoutines, refreshBackups, refreshAgents, refreshIncidents]);

  // Al terminar una copia de proyecto, la lista de copias se actualiza enseguida.
  const runningSnapshots = missions.filter((m) => m.type === 'snapshot' && m.status === 'running').length;
  useEffect(() => {
    if (runningSnapshots === 0) refreshBackups();
  }, [runningSnapshots, refreshBackups]);

  const osProjects = agentsInfo?.projects;
  const layout = useMemo(() => computeLayout(world, osProjects ?? []), [world, osProjects]);
  const agents = agentsInfo?.agents ?? [];

  // Al elegir un agente, la cámara va adonde trabaja (o al puerto, si está en el hangar).
  const goAgent = useCallback(
    (id) => {
      const a = agents.find((x) => x.id === id);
      const t = a && agentTarget(a, layout);
      setFocus(t ? { kind: t.kind, id: t.id } : { kind: 'port', id: 'port' });
      setSelection({ kind: 'agent', id });
    },
    [agents, layout],
  );
  const stops = useMemo(() => stopsOf(layout), [layout]);

  // Ir a una parada: la cámara vuela y se abre su panel.
  const go = useCallback((stop) => {
    setFocus(stop);
    setSelection(stop.kind === 'city' ? { kind: 'city', id: stop.id } : { kind: stop.kind, id: stop.id });
  }, []);
  const overview = useCallback(() => {
    setFocus({ kind: 'overview' });
    setSelection(null);
  }, []);

  const stopIndex = stops.findIndex((s) => s.kind === focus.kind && s.id === focus.id);
  const step = useCallback(
    (dir) => {
      if (!stops.length) return;
      const i = stopIndex === -1 ? (dir > 0 ? 0 : stops.length - 1) : (stopIndex + dir + stops.length) % stops.length;
      go(stops[i]);
    },
    [stops, stopIndex, go],
  );
  const stopName = (s) => (s.kind === 'port' ? world?.node?.name ?? 'Puerto' : s.kind === 'vault' ? layout.vault.id : s.id);
  const nav =
    stopIndex === -1
      ? null
      : {
          prev: () => step(-1),
          next: () => step(1),
          prevName: stopName(stops[(stopIndex - 1 + stops.length) % stops.length]),
          nextName: stopName(stops[(stopIndex + 1) % stops.length]),
        };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setConfirm(null);
        overview();
        return;
      }
      if (isTyping(document.activeElement) || confirm || askToken) return;
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, overview, confirm, askToken]);

  // Cualquier orden pasa por aquí: si el servidor pide código, se pide y se reintenta.
  const order = useCallback(
    async (fn, onDone) => {
      try {
        const out = await fn();
        onDone?.(out);
        return out;
      } catch (e) {
        if (e instanceof AuthError) setAskToken(() => () => order(fn, onDone));
        else notify(e.message, 'alarm');
        return null;
      }
    },
    [notify],
  );

  const launch = useCallback(
    (type, target, params) =>
      order(
        () => api.launch(type, target, params),
        (m) => {
          notify(`${m.code} despega hacia ${m.target.label}`);
          setMissions((list) => [m, ...list.filter((x) => x.id !== m.id)]);
        },
      ),
    [order, notify],
  );

  const transient = useTransientFlights(world, missions);
  const now = serverNow();
  const flights = [...missions.filter((m) => m.status === 'running' || (m.endedAt && now - m.endedAt < FLY_MS * 1.5)), ...transient];

  const selectedCity = selection?.kind === 'city' ? layout.cityMap[selection.id] : null;
  const selectedMission = selection?.kind === 'mission' ? missions.find((m) => m.id === selection.id) ?? transient.find((m) => m.id === selection.id) : null;

  const askBackup = () =>
    setConfirm({
      title: 'Lanzar copia de seguridad',
      body: `Proxmox hará un vzdump de ${world?.backupVmids?.map((x) => `CT${x}`).join(', ') ?? 'CT100'} en ${world?.vault?.id ?? 'el almacenamiento de copias'}, en modo snapshot. Los servicios siguen funcionando mientras tanto.`,
      action: 'Lanzar copia',
      run: () => launch('backup'),
    });

  const askRestart = (target, label, count) =>
    setConfirm({
      title: `Reiniciar ${label}`,
      body: count > 1 ? `Se reiniciarán ${count} contenedores uno detrás de otro. Cada uno estará unos segundos sin servicio.` : 'El servicio estará unos segundos sin responder mientras arranca de nuevo.',
      action: 'Reiniciar',
      tone: 'restart',
      run: () => launch('restart', target),
    });

  const askRepair = (i) =>
    setConfirm({
      title: `Reiniciar ${i.house}`,
      body: `${i.diagnosis && i.diagnosis.action !== 'reiniciar' ? 'El médico no cree que un reinicio lo arregle. ' : ''}El mecánico lo reiniciará y comprobará que se mantiene en pie.`,
      action: 'Reiniciar',
      tone: 'restart',
      run: () => order(() => api.repair(i.id), () => (notify(`El mecánico va a por ${i.house}`), refreshIncidents())),
    });

  const backupProject = (target) => launch('snapshot', target, { keep: routines.find((r) => r.type === 'snapshot' && r.target === target)?.params?.keep });

  // Programar la copia de un proyecto (o de todos con '*'): crea, cambia o apaga su rutina.
  const scheduleProject = (target, schedule, keep) => {
    const existing = routines.find((r) => r.type === 'snapshot' && r.target === target);
    const label = target === '*' ? 'todos los proyectos' : target;
    if (!schedule) {
      if (existing?.enabled) order(() => api.updateRoutine(existing.id, { enabled: false }), () => (notify(`Copia de ${label} sin programar`), refreshRoutines()));
      return;
    }
    const done = () => (notify(`Copia de ${label} programada: ${schedule}, se guardan ${keep}`), refreshRoutines());
    if (existing) order(() => api.updateRoutine(existing.id, { schedule, enabled: true, params: { keep } }), done);
    else order(() => api.createRoutine({ name: `Copia de ${label}`, type: 'snapshot', target, params: { keep }, schedule }), done);
  };

  const download = (b) => order(() => downloadBackup(b.project, b.file), () => notify(`Descargando ${b.file}`));

  const searchHere = (cityId) => {
    setSearchScope(cityId);
    searchInput.current?.focus();
  };

  return (
    <div className={`app${selection ? ' has-drawer' : ''}`}>
      <div className="stage">
        {world && (
          <Scene
            key={themeId}
            layout={layout}
            theme={theme}
            flights={flights}
            node={world.node}
            selection={selection}
            focus={focus}
            onSelectCity={(id) => go({ kind: 'city', id })}
            onSelectHouse={(id, house) => {
              setFocus({ kind: 'city', id });
              setSelection({ kind: 'city', id, house });
            }}
            onSelectPort={() => go({ kind: 'port', id: 'port' })}
            onSelectVault={() => go({ kind: 'vault', id: 'vault' })}
            onSelectMission={(m) => setSelection({ kind: 'mission', id: m.id })}
            agents={agents}
            onSelectAgent={goAgent}
            onSelectStation={(id) => go({ kind: 'station', id })}
            onClear={() => setSelection(null)}
          />
        )}
      </div>

      <Masthead world={world} meta={meta} history={history} onOpenPort={() => go({ kind: 'port', id: 'port' })} onOpenCity={(id) => go({ kind: 'city', id })} />
      {world && <Directory world={world} layout={layout} history={history} focus={focus} onGo={go} onOverview={overview} agents={agents} selectedAgent={selection?.kind === 'agent' ? selection.id : null} onAgent={goAgent} />}

      {selectedCity && (
        <CityPanel
          city={selectedCity}
          history={history}
          selectedHouse={selection.house}
          nav={nav}
          onClose={() => setSelection(null)}
          onSelectHouse={(house) => setSelection({ kind: 'city', id: selectedCity.id, house })}
          onRestart={askRestart}
          onSearch={() => searchHere(selectedCity.id)}
          onPatrol={() => launch('patrol', selectedCity.id)}
          backups={backups}
          routines={routines}
          missions={missions}
          onBackup={() => backupProject(selectedCity.id)}
          onSchedule={(sch, keep) => scheduleProject(selectedCity.id, sch, keep)}
          onDownload={download}
        />
      )}
      {selection?.kind === 'port' && <PortPanel world={world} history={history} nav={nav} onClose={() => setSelection(null)} />}
      {selection?.kind === 'vault' && (
        <VaultPanel
          vault={layout.vault}
          missions={missions}
          backups={backups}
          routines={routines}
          cities={layout.cities}
          nav={nav}
          onClose={() => setSelection(null)}
          onServerBackup={askBackup}
          onProjectBackup={backupProject}
          onSchedule={scheduleProject}
          onGoCity={(id) => go({ kind: 'city', id })}
          onSelectMission={(m) => setSelection({ kind: 'mission', id: m.id })}
          onDownload={download}
        />
      )}
      {selectedMission && <MissionPanel mission={selectedMission} onClose={() => setSelection(null)} onDownload={download} />}
      {selection?.kind === 'agent' && agents.find((a) => a.id === selection.id) && (
        <AgentPanel agent={agents.find((a) => a.id === selection.id)} index={agents.findIndex((a) => a.id === selection.id)} info={agentsInfo} layout={layout} onClose={() => setSelection(null)} onGo={go} onIncidents={() => setSelection({ kind: 'incidents' })} />
      )}
      {selection?.kind === 'incidents' && (
        <IncidentsPanel
          info={incidents}
          onClose={() => setSelection(null)}
          onRepair={askRepair}
          onDiagnose={(i) => order(() => api.diagnose(i.id), refreshIncidents)}
          onIgnore={(key, ignored) => order(() => api.ignore(key, ignored), setIncidents)}
          onGoCity={(id) => go({ kind: 'city', id })}
        />
      )}
      {selection?.kind === 'station' && layout.stationMap[selection.id] && (
        <StationPanel station={layout.stationMap[selection.id]} agents={agents} onClose={() => setSelection(null)} onAgent={goAgent} />
      )}
      {selection?.kind === 'chat' && <ChatPanel messages={chatMessages} setMessages={setChatMessages} cities={layout.cities} onClose={() => setSelection(null)} />}
      {selection?.kind === 'routines' && (
        <RoutinesPanel
          routines={routines}
          cities={layout.cities}
          vaultId={world?.vault?.id}
          order={order}
          onChange={refreshRoutines}
          onClose={() => setSelection(null)}
          notify={notify}
        />
      )}

      <Dock
        cities={layout.cities}
        searchScope={searchScope}
        setSearchScope={setSearchScope}
        searchInput={searchInput}
        onCopies={() => go({ kind: 'vault', id: 'vault' })}
        onChat={() => setSelection(selection?.kind === 'chat' ? null : { kind: 'chat' })}
        chatOpen={selection?.kind === 'chat'}
        onIncidents={() => setSelection(selection?.kind === 'incidents' ? null : { kind: 'incidents' })}
        incidentsOpen={selection?.kind === 'incidents'}
        incidentCount={incidents?.incidents.filter((i) => i.status === 'open').length ?? 0}
        onSearch={(term, hours) => launch('search', searchScope, { term, hours })}
        onPatrol={() => launch('patrol', '*')}
        onRoutines={() => setSelection(selection?.kind === 'routines' ? null : { kind: 'routines' })}
        routinesActive={routines.filter((r) => r.enabled).length}
        routinesOpen={selection?.kind === 'routines'}
      />
      <ThemeSwitch value={themeId} onChange={setThemeId} />

      <FlightBoard missions={missions} selectedId={selection?.kind === 'mission' ? selection.id : null} onSelect={(m) => setSelection({ kind: 'mission', id: m.id })} />

      {confirm && (
        <Confirm
          {...confirm}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            confirm.run();
            setConfirm(null);
          }}
        />
      )}
      {askToken && (
        <TokenPrompt
          onCancel={() => setAskToken(null)}
          onSubmit={(value) => {
            tokenStore.set(value);
            const retry = askToken;
            setAskToken(null);
            retry();
          }}
        />
      )}
      {toast && <Toast key={toast.at} {...toast} onDone={() => setToast(null)} />}
    </div>
  );
}
