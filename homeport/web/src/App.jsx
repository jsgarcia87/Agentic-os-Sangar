import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Scene, { FLY_MS } from './scene/Scene.jsx';
import { AuthError, api, tokenStore } from './api.js';
import { computeLayout } from './layout.js';
import { serverNow } from './clock.js';
import { Masthead, Dock, FlightBoard, CityPanel, MissionPanel, RoutinesPanel, Confirm, TokenPrompt, Toast } from './ui/Panels.jsx';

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

export default function App() {
  const [meta, setMeta] = useState(null);
  const [world, setWorld] = useState(null);
  const [missions, setMissions] = useState([]);
  const [routines, setRoutines] = useState([]);
  const [selection, setSelection] = useState(null); // {kind:'city', id, house?} | {kind:'mission', id} | {kind:'routines'}
  const [confirm, setConfirm] = useState(null);
  const [askToken, setAskToken] = useState(null); // acción pendiente de código
  const [toast, setToast] = useState(null);
  const [searchScope, setSearchScope] = useState('*');
  const [, tick] = useState(0);
  const searchInput = useRef(null);

  const notify = useCallback((text, tone = 'info') => {
    setToast({ text, tone, at: Date.now() });
  }, []);

  const refreshWorld = useCallback(() => api.world().then(setWorld).catch((e) => notify(`Sin conexión con Homeport: ${e.message}`, 'alarm')), [notify]);
  const refreshMissions = useCallback(() => api.missions().then(setMissions).catch(() => {}), []);
  const refreshRoutines = useCallback(() => api.routines().then(setRoutines).catch(() => {}), []);

  useEffect(() => {
    api.meta().then(setMeta).catch(() => {});
    refreshWorld();
    refreshMissions();
    refreshRoutines();
    const w = setInterval(refreshWorld, 5000);
    const m = setInterval(refreshMissions, 2000);
    const r = setInterval(refreshRoutines, 30000);
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => [w, m, r, t].forEach(clearInterval);
  }, [refreshWorld, refreshMissions, refreshRoutines]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && (setSelection(null), setConfirm(null));
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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

  const layout = useMemo(() => computeLayout(world), [world]);
  const transient = useTransientFlights(world, missions);
  const now = serverNow();
  const flights = [...missions.filter((m) => m.status === 'running' || (m.endedAt && now - m.endedAt < FLY_MS * 1.5)), ...transient];

  const selectedCity = selection?.kind === 'city' ? layout.cityMap[selection.id] : null;
  const selectedMission = selection?.kind === 'mission' ? missions.find((m) => m.id === selection.id) ?? transient.find((m) => m.id === selection.id) : null;

  const askBackup = () =>
    setConfirm({
      title: 'Lanzar copia de seguridad',
      body: `Proxmox hará un vzdump de ${world?.backupVmids?.map((v) => `CT${v}`).join(', ') ?? 'CT100'} en ${world?.vault?.id ?? 'el almacenamiento de copias'}, en modo snapshot. Los servicios siguen funcionando mientras tanto.`,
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

  const searchHere = (cityId) => {
    setSearchScope(cityId);
    searchInput.current?.focus();
  };

  return (
    <div className={`app${selection ? ' has-drawer' : ''}`}>
      <div className="stage">
        {world && (
          <Scene
            layout={layout}
            flights={flights}
            node={world.node}
            selection={selection}
            onSelectCity={(id) => setSelection({ kind: 'city', id })}
            onSelectHouse={(id, house) => setSelection({ kind: 'city', id, house })}
            onSelectMission={(m) => setSelection({ kind: 'mission', id: m.id })}
            onClear={() => setSelection(null)}
          />
        )}
      </div>

      <Masthead world={world} meta={meta} />

      {selectedCity && (
        <CityPanel
          city={selectedCity}
          selectedHouse={selection.house}
          onClose={() => setSelection(null)}
          onSelectHouse={(house) => setSelection({ kind: 'city', id: selectedCity.id, house })}
          onRestart={askRestart}
          onSearch={() => searchHere(selectedCity.id)}
          onPatrol={() => launch('patrol', selectedCity.id)}
        />
      )}
      {selectedMission && <MissionPanel mission={selectedMission} onClose={() => setSelection(null)} />}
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
        onBackup={askBackup}
        onSearch={(term, hours) => launch('search', searchScope, { term, hours })}
        onPatrol={() => launch('patrol', '*')}
        onRoutines={() => setSelection(selection?.kind === 'routines' ? null : { kind: 'routines' })}
        routinesActive={routines.filter((r) => r.enabled).length}
        routinesOpen={selection?.kind === 'routines'}
      />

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
