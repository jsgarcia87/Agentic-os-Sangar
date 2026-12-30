import { useEffect, useRef, useState } from 'react';
import { api, serviceUrl, streamChat } from '../api.js';
import { serverNow } from '../clock.js';
import { FLY_MS } from '../scene/Scene.jsx';
import { THEMES, THEME_ORDER, agentColor } from '../themes.js';
import { agentTarget } from '../layout.js';
import { Chart, Spark, niceMax } from './Chart.jsx';
import { clock, duration, gb, mb, pct, relative, uptime } from '../format.js';

const TYPE_LABEL = { backup: 'Copia del servidor', snapshot: 'Copia de proyecto', search: 'Búsqueda en logs', restart: 'Reinicio', patrol: 'Patrulla', work: 'Actividad' };
const CONDITION_TEXT = { ok: 'En orden', restarting: 'Arrancando', warn: 'Con problemas', down: 'Parada' };
const v = (name) => `var(--${name})`;
const rate = (b) => (b >= 1e6 ? `${(b / 1e6).toLocaleString('es-ES', { maximumFractionDigits: 1 })}\u00A0MB/s` : b >= 1e3 ? `${Math.round(b / 1e3)}\u00A0KB/s` : `${Math.round(b ?? 0)}\u00A0B/s`);

function Dot({ color, pulse }) {
  return <span className={`dot${pulse ? ' dot--pulse' : ''}`} style={{ '--c': color }} aria-hidden="true" />;
}

// Color de estado en CSS (mismo criterio que la escena).
const stateColor = (x) => (x.condition === 'down' ? v('alarm') : x.condition !== 'ok' ? v('restart') : x.busy ? v('work') : v('ok'));

// ── Cabecera ────────────────────────────────────────────────────────────────
// Resumen de un vistazo: cuántos servicios van bien y cuál necesita atención (con enlace a su ciudad).
function StatusLine({ world, onOpenCity }) {
  const houses = world.cities.flatMap((c) => c.houses.map((h) => ({ ...h, city: c.id })));
  const bad = houses.filter((h) => h.condition !== 'ok');
  const running = houses.filter((h) => h.state === 'running').length;
  return (
    <p className={`status${bad.length ? ' status--warn' : ''}`}>
      <Dot color={bad.some((h) => h.condition === 'down') ? v('alarm') : bad.length ? v('restart') : v('ok')} />
      <span>
        {running} de {houses.length} servicios en marcha
        {bad.length === 0 && ' · todo en orden'}
      </span>
      {bad.slice(0, 3).map((h) => (
        <button key={h.id} onClick={() => onOpenCity(h.city)} title={`Ir a ${h.city}`}>
          {h.name} {h.condition === 'down' ? 'parado' : 'con problemas'}
        </button>
      ))}
    </p>
  );
}

export function Masthead({ world, meta, history, onOpenPort, onOpenCity }) {
  const node = world?.node;
  const cores = history?.cores ?? [];
  return (
    <header className="masthead">
      <h1 className="masthead__title">Homeport</h1>
      {node ? (
        <button className="masthead__node" onClick={onOpenPort} title="Ver el puerto: núcleos, memoria y máquinas">
          <b>{node.name}</b> · CPU {pct(node.cpu)} · RAM {gb(node.memUsed)} de {gb(node.memTotal)}
          {cores.length > 0 && (
            <span className="cores" aria-label="Uso por núcleo">
              {cores.map((serie, i) => {
                const last = [...serie].reverse().find((x) => x != null) ?? 0;
                return (
                  <span key={i} className="cores__bar" title={`Núcleo ${i}: ${Math.round(last)} %`}>
                    <span style={{ height: `${Math.max(6, Math.min(100, last))}%` }} />
                  </span>
                );
              })}
            </span>
          )}
        </button>
      ) : (
        <p className="masthead__plain">{world ? 'Proxmox sin conectar: solo se ven los contenedores' : 'Conectando con la torre…'}</p>
      )}
      {world && <StatusLine world={world} onOpenCity={onOpenCity} />}
      {meta?.demo && <p className="masthead__demo">Modo demo · datos de ejemplo</p>}
      {world?.errors?.map((e) => (
        <p key={e} className="masthead__error">
          {e}
        </p>
      ))}
    </header>
  );
}

// ── Directorio: lista de paradas para navegar ─────────────────────────────
export function Directory({ world, layout, history, focus, onGo, onOverview, agents = [], selectedAgent, onAgent }) {
  const node = world?.node;
  const vault = layout.vault;
  const active = (kind, id) => focus?.kind === kind && (focus.id === id || kind !== 'city');
  const item = (key, kind, id, name, meta, color, serie, max) => (
    <li key={key}>
      <button className={`dir__item${active(kind, id) ? ' is-active' : ''}`} onClick={() => onGo({ kind, id })} aria-current={active(kind, id) ? 'true' : undefined}>
        <Dot color={color} />
        <span className="dir__name">{name}</span>
        {serie ? <Spark values={serie} max={max} width={48} /> : <span />}
        <span className="dir__meta">{meta}</span>
      </button>
    </li>
  );
  return (
    <nav className="dir" aria-label="Edificios">
      <button className={`dir__overview${!focus || focus.kind === 'overview' ? ' is-active' : ''}`} onClick={onOverview}>
        Vista general
      </button>
      <ul>
        {item('port', 'port', 'port', node?.name ?? 'Puerto', node ? pct(node.cpu) : '—', v('signal'), history?.cpu, 100)}
        {item('vault', 'vault', 'vault', vault.id, vault.total ? pct((vault.used / vault.total) * 100) : '—', v('backup'))}
      </ul>
      <p className="dir__group">Ciudades</p>
      <ul>
        {layout.cities.map((c) => {
          const serie = history?.cities?.[c.id];
          return item(c.id, 'city', c.id, c.name, pct(c.cpu), stateColor(c), serie, serie ? niceMax(serie) : 100);
        })}
      </ul>
      {agents.length > 0 && (
        <>
          <p className="dir__group">Agentes</p>
          <ul>
            {agents.map((a, i) => (
              <li key={a.id}>
                <button className={`dir__item dir__item--agent${selectedAgent === a.id ? ' is-active' : ''}`} onClick={() => onAgent(a.id)}>
                  <span className={`ufodot${a.status === 'working' ? ' is-working' : ''}`} style={{ '--c': agentColor(a.id, i) }} aria-hidden="true" />
                  <span className="dir__name">{a.id}</span>
                  <span className="dir__meta">{a.status === 'working' ? a.project ?? 'trabajando' : 'hangar'}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="dir__keys">
        <kbd>←</kbd> <kbd>→</kbd> recorrer · <kbd>Esc</kbd> volver
      </p>
    </nav>
  );
}

// ── Torre de control (órdenes) ─────────────────────────────────────────────
export function Dock({ cities, searchScope, setSearchScope, searchInput, onCopies, onSearch, onPatrol, onRoutines, routinesActive, routinesOpen, onChat, chatOpen, onIncidents, incidentsOpen, incidentCount }) {
  const [term, setTerm] = useState('');
  const [hours, setHours] = useState(24);
  const submit = (e) => {
    e.preventDefault();
    if (!term.trim()) return searchInput.current?.focus();
    onSearch(term.trim(), hours);
  };
  return (
    <nav className="dock" aria-label="Órdenes">
      <button className="order order--ask" onClick={onChat} aria-pressed={chatOpen}>
        <span className="ask__icon" aria-hidden="true">
          ✦
        </span>{' '}
        Preguntar
      </button>
      <button className="order" style={{ '--c': incidentCount ? v('alarm') : v('ok') }} onClick={onIncidents} aria-pressed={incidentsOpen}>
        <Dot color={incidentCount ? v('alarm') : v('ok')} /> Incidencias <span className="count">{incidentCount}</span>
      </button>
      <button className="order" style={{ '--c': v('backup') }} onClick={onCopies}>
        <Dot color={v('backup')} /> Copias
      </button>
      <form className="seek" onSubmit={submit}>
        <input ref={searchInput} value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Buscar en los logs…" aria-label="Texto a buscar en los logs" />
        <select value={searchScope} onChange={(e) => setSearchScope(e.target.value)} aria-label="Dónde buscar">
          <option value="*">en todas</option>
          {cities.map((c) => (
            <option key={c.id} value={c.id}>
              en {c.name}
            </option>
          ))}
        </select>
        <select value={hours} onChange={(e) => setHours(Number(e.target.value))} aria-label="Desde cuándo">
          <option value={1}>última hora</option>
          <option value={24}>últimas 24 h</option>
          <option value={168}>última semana</option>
        </select>
        <button type="submit" className="order order--inline" style={{ '--c': v('search') }}>
          <Dot color={v('search')} /> Buscar
        </button>
      </form>
      <button className="order" style={{ '--c': v('patrol') }} onClick={onPatrol}>
        <Dot color={v('patrol')} /> Patrulla
      </button>
      <button className={`order order--quiet${routinesOpen ? ' is-on' : ''}`} onClick={onRoutines} aria-pressed={routinesOpen}>
        Rutinas <span className="count">{routinesActive}</span>
      </button>
    </nav>
  );
}

export function ThemeSwitch({ value, onChange }) {
  return (
    <div className="themes" role="radiogroup" aria-label="Tema">
      {THEME_ORDER.map((id) => (
        <button key={id} role="radio" aria-checked={value === id} className={value === id ? 'is-on' : ''} onClick={() => onChange(id)} title={THEMES[id].hint}>
          <span className={`themes__swatch themes__swatch--${id}`} aria-hidden="true" />
          {THEMES[id].label}
        </button>
      ))}
    </div>
  );
}

// ── Tablón de salidas ──────────────────────────────────────────────────────
function phaseOf(m, now) {
  if (m.status === 'running') return now - m.startedAt < FLY_MS ? ['en vuelo', 'live'] : ['trabajando', 'live'];
  return m.status === 'failed' ? ['fallida', 'alarm'] : ['completada', 'ok'];
}

// Reloj grande del tablón, como en una terminal de aeropuerto: horas y minutos en grande, segundos aparte.
function BigClock({ now }) {
  const d = new Date(now);
  const hm = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const ss = String(d.getSeconds()).padStart(2, '0');
  const date = d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <div className="clock">
      <time className="clock__time" dateTime={d.toISOString()}>
        {hm}
        <span className="clock__sec">{ss}</span>
      </time>
      <span className="clock__date">{date.charAt(0).toUpperCase() + date.slice(1)}</span>
    </div>
  );
}

export function FlightBoard({ missions, selectedId, onSelect }) {
  const now = serverNow();
  const rows = missions.slice(0, 5);
  return (
    <section className="board" aria-label="Salidas">
      <BigClock now={now} />
      <header className="board__head">
        <h2>Salidas</h2>
      </header>
      {rows.length === 0 ? (
        <p className="board__empty">Pista despejada. Lanza una orden desde la torre.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Vuelo</th>
              <th>Destino</th>
              <th>Estado</th>
              <th className="num">Hora</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const [label, tone] = phaseOf(m, now);
              return (
                <tr key={m.id} className={m.id === selectedId ? 'is-selected' : ''} onClick={() => onSelect(m)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onSelect(m)}>
                  <td className="code" style={{ color: v(m.type) }}>
                    {m.code}
                    {m.source?.startsWith('routine') && <span className="auto" title="Lanzada por una rutina">↻</span>}
                  </td>
                  <td className="dest">{m.target.label}</td>
                  <td className={`state state--${tone}`}>{label}</td>
                  <td className="num">{clock(m.startedAt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="board__legend" aria-label="Colores de las naves">
        {[
          ['snapshot', 'copia'],
          ['search', 'búsqueda'],
          ['restart', 'reinicio'],
          ['patrol', 'patrulla'],
          ['work', 'actividad'],
        ].map(([t, l]) => (
          <span key={t}>
            <Dot color={v(t)} /> {l}
          </span>
        ))}
        <span className="board__legend-sep">vehículos:</span>
        <span>
          <Dot color="var(--car-in)" /> datos que entran
        </span>
        <span>
          <Dot color="var(--car-out)" /> que salen
        </span>
      </p>
    </section>
  );
}

// ── Panel lateral ──────────────────────────────────────────────────────────
function Drawer({ eyebrow, title, onClose, children, accent, nav }) {
  return (
    <aside className="drawer" style={{ '--c': accent ?? v('signal') }}>
      <header className="drawer__head">
        <p className="drawer__eyebrow">{eyebrow}</p>
        <h2 className="drawer__title">{title}</h2>
        <div className="drawer__tools">
          {nav && (
            <>
              <button onClick={nav.prev} aria-label={`Anterior: ${nav.prevName}`} title={`Anterior: ${nav.prevName}`}>
                ‹
              </button>
              <button onClick={nav.next} aria-label={`Siguiente: ${nav.nextName}`} title={`Siguiente: ${nav.nextName}`}>
                ›
              </button>
            </>
          )}
          <button onClick={onClose} aria-label="Cerrar panel">
            ×
          </button>
        </div>
      </header>
      {children}
    </aside>
  );
}

const Section = ({ title, note, children }) => (
  <section className="sect">
    <header className="sect__head">
      <h3>{title}</h3>
      {note && <span>{note}</span>}
    </header>
    {children}
  </section>
);

export function PortPanel({ world, history, nav, onClose }) {
  const node = world?.node;
  const cores = history?.cores ?? [];
  return (
    <Drawer eyebrow="Puerto · nodo de Proxmox" title={node?.name ?? 'Puerto'} onClose={onClose} nav={nav}>
      <p className="drawer__lead">{node ? `CPU ${pct(node.cpu)} · RAM ${gb(node.memUsed)} de ${gb(node.memTotal)} · en marcha ${uptime(node.uptime)}` : 'Proxmox sin conectar.'}</p>
      {cores.length > 0 && (
        <Section title="Núcleos" note="últimos 15 min · 0–100 %">
          <div className="grid2">
            {cores.map((serie, i) => (
              <Chart key={i} label={`Núcleo ${i}`} values={serie} times={history.t} height={56} />
            ))}
          </div>
        </Section>
      )}
      {history?.mem?.some((x) => x != null) && (
        <Section title="Memoria" note="últimos 15 min">
          <Chart values={history.mem} times={history.t} height={56} color={v('backup')} />
        </Section>
      )}
      {world?.guests?.length > 0 && (
        <Section title="Máquinas">
          <ul className="rows">
            {world.guests.map((g) => (
              <li key={g.vmid}>
                <Dot color={g.status === 'running' ? v('ok') : v('alarm')} />
                <span className="rows__name">
                  {g.name} <small>{g.type === 'lxc' ? 'CT' : 'VM'} {g.vmid}</small>
                </span>
                <span className="rows__meta">
                  CPU {pct(g.cpu)} · {gb(g.memUsed)} de {gb(g.memTotal)}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {world?.storages?.length > 0 && (
        <Section title="Almacenamiento">
          <ul className="rows">
            {world.storages.map((s) => {
              const p = s.total ? (s.used / s.total) * 100 : 0;
              return (
                <li key={s.id} className="rows--bar">
                  <span className="rows__name">{s.id}</span>
                  <span className="rows__meta">
                    {gb(s.used)} de {gb(s.total)}
                  </span>
                  <span className="meter" aria-label={`${Math.round(p)} % ocupado`}>
                    <span style={{ width: `${p}%`, background: p > 85 ? v('alarm') : p > 70 ? v('restart') : v('chart') }} />
                  </span>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
    </Drawer>
  );
}

// ── Copias ─────────────────────────────────────────────────────────────────
export const projectSlug = (s) => String(s).toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'proyecto';

const PRESETS = [
  { value: '', label: 'Sin programar' },
  { value: 'diario 04:00', label: 'Cada día a las 04:00' },
  { value: 'cada 12h', label: 'Cada 12 horas' },
  { value: 'cada 6h', label: 'Cada 6 horas' },
  { value: 'lunes 04:00', label: 'Cada lunes a las 04:00' },
  { value: 'domingo 04:00', label: 'Cada domingo a las 04:00' },
];
const KEEPS = [3, 7, 14, 30];
const scheduleLabel = (sch) => PRESETS.find((p) => p.value === sch)?.label ?? sch;
const sizeOf = (b) => (b > 1e9 ? `${(b / 1e9).toLocaleString('es-ES', { maximumFractionDigits: 1 })}\u00A0GB` : `${Math.max(1, Math.round(b / 1e6))}\u00A0MB`);

// Programación de la copia de un proyecto (o de todos): un desplegable con horarios típicos y cuántas guardar.
function ScheduleControl({ routine, keepDefault = 7, onChange, compact }) {
  const current = routine?.enabled ? routine.schedule : '';
  const keep = routine?.params?.keep ?? keepDefault;
  const options = PRESETS.some((p) => p.value === current) ? PRESETS : [...PRESETS, { value: current, label: current }];
  return (
    <div className={`schedule${compact ? ' schedule--compact' : ''}`}>
      <select value={current} onChange={(e) => onChange(e.target.value, keep)} aria-label="Cuándo se copia">
        {options.map((o) => (
          <option key={o.value || 'off'} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {current && (
        <select value={keep} onChange={(e) => onChange(current, Number(e.target.value))} aria-label="Cuántas copias se guardan">
          {KEEPS.map((k) => (
            <option key={k} value={k}>
              guardar {k}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

export function VaultPanel({ vault, missions, backups, routines, cities, nav, onClose, onServerBackup, onProjectBackup, onSchedule, onGoCity, onSelectMission, onDownload }) {
  const now = serverNow();
  const p = vault.total ? (vault.used / vault.total) * 100 : null;
  const list = backups?.backups ?? [];
  const lastOf = (cityId) => list.find((b) => b.project === projectSlug(cityId));
  const routineOf = (target) => routines.find((r) => r.type === 'snapshot' && r.target === target);
  const all = routineOf('*');
  const running = missions.find((m) => m.type === 'snapshot' && m.status === 'running');
  const serverRuns = missions.filter((m) => m.type === 'backup').slice(0, 3);
  const totalSize = list.reduce((a, b) => a + b.size, 0);

  return (
    <Drawer eyebrow="Bóveda · copias de seguridad" title={vault.id} onClose={onClose} accent={v('backup')} nav={nav}>
      <p className="drawer__lead">{p == null ? 'Sin datos de ocupación del NAS.' : `${gb(vault.used)} de ${gb(vault.total)} ocupado (${Math.round(p)}\u00A0%)`}</p>
      {p != null && (
        <span className="meter meter--big">
          <span style={{ width: `${p}%`, background: v('backup') }} />
        </span>
      )}

      <Section title="Proyectos" note={list.length ? `${list.length} copias · ${sizeOf(totalSize)}` : 'sin copias aún'}>
        {backups && !backups.writable && <p className="notice">La carpeta de copias ({backups.dir}) no está conectada al NAS. Hasta que lo esté, las copias de proyecto no se lanzan.</p>}
        <ul className="copies">
          {cities.map((c) => {
            const last = lastOf(c.id);
            const r = routineOf(c.id);
            const busy = running && (running.target.id === c.id || (running.target.kind === 'all' && running.at === c.id));
            return (
              <li key={c.id}>
                <button className="copies__name" onClick={() => onGoCity(c.id)} title={`Ir a ${c.name}`}>
                  {c.name}
                </button>
                <span className="copies__meta">
                  {busy ? 'copiando…' : last ? `${relative(last.date, now)} · ${sizeOf(last.size)}` : 'nunca'}
                  {r?.enabled ? ` · ${scheduleLabel(r.schedule).toLowerCase()}` : ''}
                </span>
                <button className="link" onClick={() => onProjectBackup(c.id)} disabled={Boolean(running)}>
                  Copiar
                </button>
              </li>
            );
          })}
        </ul>
        <div className="copies__all">
          <span>Todos los proyectos</span>
          <ScheduleControl routine={all} keepDefault={backups?.keepDefault} onChange={(sch, keep) => onSchedule('*', sch, keep)} compact />
          <button className="order" style={{ '--c': v('backup') }} onClick={() => onProjectBackup('*')} disabled={Boolean(running)}>
            <Dot color={v('backup')} /> Copiar todos ahora
          </button>
        </div>
        <p className="hint">Cada copia es un .tar.gz con las carpetas del proyecto y un volcado de sus bases de datos. Se descargan desde la ciudad.</p>
      </Section>

      <Section title="Servidor completo" note="vzdump de Proxmox">
        <p className="hint">Copia entera de CT100, con todo dentro. Proxmox tiene además sus propias copias programadas, que se ven volar solas.</p>
        {serverRuns.length > 0 && (
          <ul className="rows">
            {serverRuns.map((m) => (
              <li key={m.id} className="rows--click" onClick={() => onSelectMission(m)}>
                <Dot color={m.status === 'failed' ? v('alarm') : m.status === 'running' ? v('work') : v('backup')} />
                <span className="rows__name">{m.code}</span>
                <span className="rows__meta">
                  {clock(m.startedAt)} · {m.status === 'running' ? 'en curso' : m.status === 'failed' ? 'fallida' : 'completada'}
                </span>
              </li>
            ))}
          </ul>
        )}
        <button className="order" style={{ '--c': v('backup'), marginTop: 10 }} onClick={onServerBackup}>
          <Dot color={v('backup')} /> Copiar el servidor ahora
        </button>
      </Section>
    </Drawer>
  );
}

function ProjectCopies({ city, backups, routines, missions, onBackup, onSchedule, onDownload }) {
  const now = serverNow();
  const mine = (backups?.backups ?? []).filter((b) => b.project === projectSlug(city.id));
  const routine = routines.find((r) => r.type === 'snapshot' && r.target === city.id);
  const all = routines.find((r) => r.type === 'snapshot' && r.target === '*' && r.enabled);
  const running = missions.find((m) => m.type === 'snapshot' && m.status === 'running');
  return (
    <Section title="Copias del proyecto" note={mine.length ? `${mine.length} guardadas` : 'ninguna todavía'}>
      <div className="copybar">
        <button className="order" style={{ '--c': v('backup') }} onClick={onBackup} disabled={Boolean(running)}>
          <Dot color={v('backup')} /> {running ? 'Copiando…' : 'Copiar ahora'}
        </button>
        <ScheduleControl routine={routine} keepDefault={backups?.keepDefault} onChange={onSchedule} />
      </div>
      {all && !routine?.enabled && <p className="hint">Ya entra en la copia de todos los proyectos ({scheduleLabel(all.schedule).toLowerCase()}).</p>}
      {mine.length > 0 && (
        <ul className="rows">
          {mine.slice(0, 4).map((b) => (
            <li key={b.file}>
              <Dot color={v('backup')} />
              <span className="rows__name">
                {new Date(b.date).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} <small>{relative(b.date, now)}</small>
              </span>
              <span className="rows__meta">
                {sizeOf(b.size)}{' '}
                <button className="link" onClick={() => onDownload(b)}>
                  Descargar
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function CityPanel({ city, history, selectedHouse, nav, onClose, onSelectHouse, onRestart, onSearch, onPatrol, backups, routines, missions, onBackup, onSchedule, onDownload }) {
  const problems = city.houses.filter((h) => h.condition !== 'ok').length;
  const status = problems ? `${problems} ${problems === 1 ? 'casa con problemas' : 'casas con problemas'}` : city.busy ? 'Trabajando ahora' : 'Todo en orden';
  const serie = history?.cities?.[city.id] ?? [];
  return (
    <Drawer eyebrow="Ciudad" title={city.name} onClose={onClose} accent={stateColor(city)} nav={nav}>
      <p className="drawer__lead">
        {status} · CPU {pct(city.cpu)} · {mb(city.memMB)}
        <br />
        <span className="net">
          <span className="net__in">↓ {rate(city.rxRate)}</span> entra · <span className="net__out">↑ {rate(city.txRate)}</span> sale
        </span>
      </p>
      <Section title="CPU de la ciudad" note="últimos 15 min">
        <Chart values={serie} times={history?.t} max={niceMax(serie)} height={64} />
      </Section>
      <ProjectCopies city={city} backups={backups} routines={routines} missions={missions} onBackup={onBackup} onSchedule={onSchedule} onDownload={onDownload} />
      <Section title="Casas">
        <ul className="houses">
          {city.houses.map((h) => {
            const url = serviceUrl(h);
            const hs = history?.houses?.[h.id] ?? [];
            return (
              <li key={h.id} className={h.id === selectedHouse ? 'is-selected' : ''} onClick={() => onSelectHouse(h.id)}>
                <Dot color={stateColor(h)} pulse={h.busy || h.condition === 'restarting'} />
                <div className="houses__main">
                  <span className="houses__name">{h.name}</span>
                  <span className="houses__meta">
                    {h.state === 'running' ? `${pct(h.cpu)} · ${mb(h.memMB)}` : CONDITION_TEXT[h.condition]}
                    {h.health && ` · ${h.health}`}
                  </span>
                </div>
                {h.state === 'running' && <Spark values={hs} max={niceMax(hs, 10)} />}
                <div className="houses__actions">
                  {url && (
                    <a href={url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} aria-label={`Abrir ${h.name}`}>
                      Abrir ↗
                    </a>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRestart(h.id, h.name, 1);
                    }}
                  >
                    Reiniciar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </Section>
      <footer className="drawer__actions">
        <button className="order" style={{ '--c': v('search') }} onClick={onSearch}>
          <Dot color={v('search')} /> Buscar aquí
        </button>
        <button className="order" style={{ '--c': v('patrol') }} onClick={onPatrol}>
          <Dot color={v('patrol')} /> Patrullar
        </button>
        {city.houses.length > 1 && (
          <button className="order" style={{ '--c': v('restart') }} onClick={() => onRestart(city.id, `toda ${city.name}`, city.houses.length)}>
            <Dot color={v('restart')} /> Reiniciar ciudad
          </button>
        )}
      </footer>
    </Drawer>
  );
}

function highlight(line, term) {
  if (!term) return line;
  const i = line.toLowerCase().indexOf(term.toLowerCase());
  if (i === -1) return line;
  return (
    <>
      {line.slice(0, i)}
      <mark>{line.slice(i, i + term.length)}</mark>
      {line.slice(i + term.length)}
    </>
  );
}

export function MissionPanel({ mission, onClose, onDownload }) {
  const [detail, setDetail] = useState(null);
  const transient = mission.type === 'work' || mission.external;
  useEffect(() => {
    if (transient) return;
    let alive = true;
    const load = () => api.mission(mission.id).then((d) => alive && setDetail(d)).catch(() => {});
    load();
    const t = mission.status === 'running' ? setInterval(load, 2000) : null;
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [mission.id, mission.status, transient]);

  const m = detail ?? mission;
  const now = serverNow();
  const [label] = phaseOf(m, now);

  return (
    <Drawer eyebrow={TYPE_LABEL[m.type]} title={m.code} onClose={onClose} accent={v(m.type)}>
      {transient ? (
        <p className="drawer__lead">
          {m.type === 'work'
            ? `${m.target.label} está trabajando: alguno de sus servicios supera el umbral de CPU. La nave se queda mientras dure el pico.`
            : `Proxmox está haciendo una copia programada hacia ${m.target.label}.`}
        </p>
      ) : (
        <>
          <dl className="facts">
            <div>
              <dt>Destino</dt>
              <dd>{m.target.label}</dd>
            </div>
            <div>
              <dt>Estado</dt>
              <dd>{label}</dd>
            </div>
            <div>
              <dt>Salida</dt>
              <dd>
                {clock(m.startedAt)} · {m.source?.startsWith('routine') ? 'rutina' : m.source === 'mecanico' ? 'mecánico' : 'manual'}
              </dd>
            </div>
            <div>
              <dt>Duración</dt>
              <dd>{duration((m.endedAt ?? now) - m.startedAt)}</dd>
            </div>
          </dl>
          {m.summary && <p className={`drawer__lead${m.status === 'failed' ? ' is-alarm' : ''}`}>{m.summary}</p>}
          {m.result?.matches?.length > 0 && (
            <ol className="matches">
              {m.result.matches.slice(0, 120).map((x, i) => (
                <li key={i}>
                  <span className="matches__meta">
                    {x.house} · {x.time ? new Date(x.time).toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
                  </span>
                  <code>{highlight(x.line, m.result.term)}</code>
                </li>
              ))}
            </ol>
          )}
          {m.result?.checks && (
            <ul className="checks">
              {m.result.checks.map((c) => (
                <li key={c.house + c.url}>
                  <Dot color={c.ok ? v('ok') : v('alarm')} />
                  <span>{c.house}</span>
                  <span className="num">
                    {c.code} · {c.ms}&nbsp;ms
                  </span>
                </li>
              ))}
            </ul>
          )}
          {m.result?.files?.length > 0 && (
            <ul className="rows">
              {m.result.files.map((f) => (
                <li key={f.file}>
                  <Dot color={v('backup')} />
                  <span className="rows__name">
                    {f.project} <small>{f.databases ? `${f.databases} BD · ` : ''}{f.folders} carpetas</small>
                  </span>
                  <span className="rows__meta">
                    {sizeOf(f.size)}{' '}
                    <button className="link" onClick={() => onDownload(f)}>
                      Descargar
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {m.log?.length > 0 && (!m.result || m.type === 'snapshot') && <pre className="log">{m.log.slice(-40).join('\n')}</pre>}
        </>
      )}
    </Drawer>
  );
}

// ── Rutinas ────────────────────────────────────────────────────────────────
const SCHEDULE_HINT = 'Escribe «cada 30m», «cada 6h», «diario 03:30» o «lunes 04:00»';
const ROUTINE_PRESETS = ['cada 30m', 'cada 1h', 'cada 6h', 'cada 12h', 'diario 04:00', 'diario 08:00', 'lunes 04:00', 'domingo 04:00'];

export function RoutinesPanel({ routines, cities, vaultId, order, onChange, onClose, notify }) {
  const [draft, setDraft] = useState({ name: '', type: 'patrol', target: '*', term: '', schedule: 'cada 1h', custom: false });
  const now = serverNow();
  const set = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value }));

  const create = (e) => {
    e.preventDefault();
    const body = {
      name: draft.name || undefined,
      type: draft.type,
      target: draft.type === 'backup' ? vaultId : draft.target,
      params: draft.type === 'search' ? { term: draft.term, hours: 24 } : draft.type === 'snapshot' ? { keep: 7 } : {},
      schedule: draft.schedule,
    };
    order(
      () => api.createRoutine(body),
      (r) => {
        notify(`Rutina «${r.name}» activada`);
        setDraft((d) => ({ ...d, name: '', term: '' }));
        onChange();
      },
    );
  };

  return (
    <Drawer eyebrow="Torre de control" title="Rutinas" onClose={onClose}>
      <p className="drawer__lead">Órdenes que salen solas a su hora. Cada salida aparece en el tablón con ↻.</p>
      <ul className="routines">
        {routines.map((r) => (
          <li key={r.id} className={r.enabled ? '' : 'is-off'}>
            <label className="switch">
              <input type="checkbox" checked={r.enabled} onChange={() => order(() => api.updateRoutine(r.id, { enabled: !r.enabled }), onChange)} />
              <span aria-hidden="true" />
              <span className="sr-only">
                {r.enabled ? 'Desactivar' : 'Activar'} {r.name}
              </span>
            </label>
            <div className="routines__main">
              <span className="routines__name">
                <Dot color={v(r.type)} /> {r.name}
              </span>
              <span className="routines__meta">
                {r.schedule}
                {r.enabled && r.nextRun ? ` · próxima ${relative(r.nextRun, now)}` : ''}
                {r.lastMission ? ` · última ${r.lastMission}` : ''}
              </span>
            </div>
            <div className="routines__actions">
              <button onClick={() => order(() => api.runRoutine(r.id), onChange)}>Lanzar</button>
              <button onClick={() => order(() => api.deleteRoutine(r.id), onChange)} aria-label={`Borrar ${r.name}`}>
                Borrar
              </button>
            </div>
          </li>
        ))}
      </ul>

      <form className="newroutine" onSubmit={create}>
        <h3>Nueva rutina</h3>
        <label>
          Orden
          <select value={draft.type} onChange={set('type')}>
            <option value="patrol">Patrulla</option>
            <option value="search">Búsqueda en logs</option>
            <option value="snapshot">Copia de proyecto</option>
            <option value="backup">Copia del servidor</option>
            <option value="restart">Reinicio</option>
          </select>
        </label>
        {draft.type !== 'backup' && (
          <label>
            Destino
            <select value={draft.target} onChange={set('target')}>
              {draft.type !== 'restart' && <option value="*">Todas las ciudades</option>}
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {draft.type === 'search' && (
          <label>
            Buscar
            <input value={draft.term} onChange={set('term')} placeholder="error" required />
          </label>
        )}
        <label>
          Cuándo
          <select
            value={draft.custom ? '__otro' : draft.schedule}
            onChange={(e) => setDraft((d) => (e.target.value === '__otro' ? { ...d, custom: true } : { ...d, custom: false, schedule: e.target.value }))}
          >
            {ROUTINE_PRESETS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
            <option value="__otro">Otro horario…</option>
          </select>
        </label>
        {draft.custom && (
          <>
            <input value={draft.schedule} onChange={set('schedule')} aria-label="Horario personalizado" aria-describedby="schedule-hint" required />
            <p id="schedule-hint" className="hint">
              {SCHEDULE_HINT}
            </p>
          </>
        )}
        <label>
          Nombre <span className="hint">(opcional)</span>
          <input value={draft.name} onChange={set('name')} placeholder="Patrulla de madrugada" />
        </label>
        <button type="submit" className="order">
          Crear rutina
        </button>
      </form>
    </Drawer>
  );
}

// ── Agentes ────────────────────────────────────────────────────────────────
export function AgentPanel({ agent, index, info, layout, onClose, onGo, onIncidents }) {
  const now = serverNow();
  const color = agentColor(agent.id, index);
  const target = agentTarget(agent, layout);
  const working = agent.status === 'working';
  return (
    <Drawer eyebrow="Agente · OVNI" title={agent.id} onClose={onClose} accent={color}>
      <p className="drawer__lead">{agent.description || 'Agente del Agentic OS.'}</p>
      <dl className="facts">
        <div>
          <dt>Estado</dt>
          <dd>{working ? (agent.mode === 'work' ? (agent.local ? 'Reparando' : 'Editando') : 'Revisando') : 'En el hangar'}</dd>
        </div>
        <div>
          <dt>Proyecto</dt>
          <dd>
            {working && agent.project ? (
              target ? (
                <button className="link" onClick={() => onGo({ kind: target.kind, id: target.id })}>
                  {agent.project}
                </button>
              ) : (
                agent.project
              )
            ) : (
              '—'
            )}
          </dd>
        </div>
        <div>
          <dt>Tarea</dt>
          <dd>{working ? agent.task || 'sin descripción' : agent.lastTask ? `Última: ${agent.lastTask}` : '—'}</dd>
        </div>
        <div>
          <dt>Desde</dt>
          <dd>{agent.since ? relative(Date.parse(agent.since), now) : '—'}</dd>
        </div>
      </dl>
      {agent.local && (
        <div className="drawer__actions">
          <button className="order" onClick={onIncidents}>
            Ver incidencias
          </button>
        </div>
      )}
      {working && !agent.local && (
        <p className="hint" style={{ marginTop: 14 }}>
          {agent.mode === 'work' ? 'Las partículas bajan por el haz: está escribiendo en el proyecto.' : 'Las partículas suben por el haz: está leyendo el proyecto.'}
          {target?.kind === 'station' ? ' El proyecto no vive en este servidor; flota como estación al fondo del mapa.' : ''}
        </p>
      )}
      {!agent.local && info && !info.connected && !info.demo && (
        <p className="notice" style={{ marginTop: 14 }}>
          El Agentic OS de tu Mac aún no envía el estado de los agentes. Añade <code>HOMEPORT_URL=http://192.168.0.79:3100</code> a su <code>.env</code> y los OVNIs
          volarán aquí cuando trabajen.
        </p>
      )}
    </Drawer>
  );
}

// ── Incidencias ────────────────────────────────────────────────────────────
const ENGINE = { api: 'API de Claude', local: 'modelo local', reglas: 'reglas' };

function Incident({ i, max, onRepair, onDiagnose, onIgnore, onGoCity }) {
  const now = serverNow();
  const d = i.diagnosis;
  const tries = i.repairs?.length ?? 0;
  const lastTry = i.repairs?.[tries - 1];
  return (
    <article className="incident">
      <header>
        <Dot color={v('alarm')} pulse={!d || i.repairing} />
        <h4>{i.house}</h4>
        {i.city && (
          <button className="link" onClick={() => onGoCity(i.city)}>
            {i.city}
          </button>
        )}
        <span>{relative(i.openedAt, now)}</span>
      </header>
      <p>
        {i.detail}
        {i.relapses ? ` · ha recaído ${i.relapses} ${i.relapses === 1 ? 'vez' : 'veces'}` : ''}
      </p>
      {d ? (
        <>
          <dl>
            <dt>Causa probable</dt>
            <dd>{d.cause}</dd>
            <dt>Arreglo propuesto</dt>
            <dd>{d.fix}</dd>
          </dl>
          <p className="hint">
            Confianza {d.confidence} · {ENGINE[d.engine]}
            {d.notes?.length ? ` · ${d.notes.join(' ')}` : ''}
          </p>
          {d.tail?.length > 0 && (
            <details>
              <summary>Ver el final del log</summary>
              <pre className="log">{d.tail.join('\n')}</pre>
            </details>
          )}
        </>
      ) : (
        <p className="hint">El médico está leyendo los logs. Con el modelo local puede tardar unos minutos.</p>
      )}
      {lastTry && (
        <p className={lastTry.ok === false ? 'incident__fail' : 'hint'}>
          Intento {tries} de {max}: {lastTry.note}
        </p>
      )}
      <div className="drawer__actions">
        {i.containerId && tries < max && (
          <button className="order" style={{ '--c': v('restart') }} disabled={i.repairing} onClick={() => onRepair(i)}>
            <Dot color={v('restart')} /> {i.repairing ? 'Reiniciando…' : 'Reiniciar'}
          </button>
        )}
        {i.containerId && d && (
          <button className="order order--quiet" disabled={i.repairing} onClick={() => onDiagnose(i)}>
            Diagnosticar otra vez
          </button>
        )}
        <button className="order order--quiet" disabled={i.repairing} onClick={() => onIgnore(i.key, true)}>
          {i.kind === 'down' ? 'Está parado a propósito' : 'No vigilar'}
        </button>
      </div>
    </article>
  );
}

export function IncidentsPanel({ info, onClose, onRepair, onDiagnose, onIgnore, onGoCity }) {
  const now = serverNow();
  const open = info?.incidents.filter((i) => i.status === 'open') ?? [];
  const past = info?.incidents.filter((i) => i.status === 'resolved').slice(0, 12) ?? [];
  return (
    <Drawer eyebrow="Vigía · Médico · Mecánico" title="Incidencias" onClose={onClose} accent={open.length ? v('alarm') : v('ok')}>
      <p className="drawer__lead">
        {!info ? 'Cargando…' : !info.everyMin ? 'El vigía está apagado (VIGIA_MINUTOS=0).' : !info.lastCheck ? 'El vigía hará su primera ronda en unos segundos.' : open.length ? `${open.length} ${open.length === 1 ? 'servicio necesita' : 'servicios necesitan'} atención.` : 'Sin incidencias abiertas.'}
      </p>
      {open.map((i) => (
        <Incident key={i.id} i={i} max={info.maxRepairs} onRepair={onRepair} onDiagnose={onDiagnose} onIgnore={onIgnore} onGoCity={onGoCity} />
      ))}
      {info?.ignored.length > 0 && (
        <Section title="Sin vigilar">
          <ul className="rows">
            {info.ignored.map((k) => (
              <li key={k}>
                <Dot color={v('restart')} />
                <span className="rows__name">{k}</span>
                <span className="rows__meta">
                  <button className="link" onClick={() => onIgnore(k, false)}>
                    Volver a vigilar
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {past.length > 0 && (
        <Section title="Resueltas">
          <ul className="rows">
            {past.map((i) => (
              <li key={i.id}>
                <Dot color={v('ok')} />
                <span className="rows__name">
                  {i.house} <small>{i.detail}</small>
                </span>
                <span className="rows__meta">{relative(i.resolvedAt, now)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {info && (
        <p className="hint" style={{ marginTop: 18 }}>
          Médico con {ENGINE[info.engine]} · Telegram {info.telegram ? 'activado' : 'sin configurar'}
          {info.lastCheck ? ` · última ronda ${relative(info.lastCheck, now)}` : ''}
        </p>
      )}
    </Drawer>
  );
}

export function StationPanel({ station, agents, onClose, onAgent }) {
  const here = agents.filter((a) => a.status === 'working' && a.project === station.id);
  return (
    <Drawer eyebrow="Proyecto fuera del servidor" title={station.title} onClose={onClose} accent={v('patrol')}>
      <p className="drawer__lead">No tiene servicios en este servidor. Flota al fondo del mapa para que los agentes que trabajan en él tengan adónde volar.</p>
      <Section title="Agentes aquí">
        {here.length ? (
          <ul className="rows">
            {here.map((a) => (
              <li key={a.id} className="rows--click" onClick={() => onAgent(a.id)}>
                <Dot color={v('work')} />
                <span className="rows__name">{a.id}</span>
                <span className="rows__meta">{a.mode === 'work' ? 'editando' : 'revisando'}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hint">Ninguno ahora.</p>
        )}
      </Section>
    </Drawer>
  );
}

// ── Chat de la torre ───────────────────────────────────────────────────────
function Bubble({ m }) {
  const lines = String(m.content || '').split('\n');
  return (
    <li className={`msg msg--${m.role}`}>
      <div className="msg__body">
        {m.content ? (
          lines.map((l, i) => (l.startsWith('· ') ? <p key={i} className="msg__item">{l.slice(2)}</p> : <p key={i}>{l}</p>))
        ) : (
          <p className="msg__wait">{m.engine === 'modelo' ? 'El modelo local está pensando…' : 'Consultando…'}</p>
        )}
      </div>
      {m.role === 'assistant' && m.engine && <span className="msg__engine">{m.engine === 'modelo' ? `Modelo local · ${m.model ?? ''}` : 'Datos en vivo'}</span>}
    </li>
  );
}

export function ChatPanel({ messages, setMessages, cities, onClose }) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  useEffect(() => {
    api.chatStatus().then(setStatus).catch(() => {});
    inputRef.current?.focus();
  }, []);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const biggest = [...cities].sort((a, b) => b.houses.length - a.houses.length)[0];
  const suggestions = ['¿Hay algo caído?', biggest && `¿Cómo va ${biggest.name}?`, '¿Cuándo fue la última copia?', '¿Qué consume más?'].filter(Boolean);

  const ask = async (text) => {
    const q = text.trim();
    if (!q || busy) return;
    setInput('');
    setBusy(true);
    const history = [...messages, { role: 'user', content: q }];
    setMessages([...history, { role: 'assistant', content: '' }]);
    const patch = (fn) => setMessages((list) => list.map((m, i) => (i === list.length - 1 ? fn(m) : m)));
    try {
      await streamChat(
        history.map(({ role, content }) => ({ role, content })),
        (ev) => {
          if (ev.type === 'meta') patch((m) => ({ ...m, engine: ev.engine, model: ev.model }));
          if (ev.type === 'delta') patch((m) => ({ ...m, content: m.content + ev.text }));
          if (ev.type === 'error') patch((m) => ({ ...m, content: `${m.content}\nNo se pudo terminar la respuesta: ${ev.text}` }));
        },
      );
    } catch (e) {
      patch((m) => ({ ...m, content: `No hay respuesta de Homeport: ${e.message}` }));
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  return (
    <Drawer eyebrow="Torre de control" title="Pregunta" onClose={onClose}>
      <p className="drawer__lead">
        Respondo con el estado en vivo del servidor, las copias y las fichas de tus proyectos.
        {status?.available ? ` Lo que no sé al momento lo piensa un modelo local (${status.model}); nada sale de tu red.` : ' Sin modelo local activo: contesto solo con datos.'}
      </p>
      <ul className="chat" ref={listRef} aria-live="polite">
        {messages.map((m, i) => (
          <Bubble key={i} m={m} />
        ))}
      </ul>
      {messages.length === 0 && (
        <div className="chips">
          {suggestions.map((s) => (
            <button key={s} onClick={() => ask(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
      <form
        className="ask"
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
      >
        <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Escribe tu pregunta…" aria-label="Pregunta" disabled={busy} />
        <button type="submit" className="order" disabled={busy || !input.trim()}>
          {busy ? '…' : 'Enviar'}
        </button>
      </form>
      {messages.length > 0 && (
        <button className="link chat__clear" onClick={() => setMessages([])} disabled={busy}>
          Empezar de nuevo
        </button>
      )}
    </Drawer>
  );
}

// ── Diálogos ───────────────────────────────────────────────────────────────
export function Confirm({ title, body, action, tone = 'backup', onConfirm, onCancel }) {
  const ok = useRef(null);
  useEffect(() => ok.current?.focus(), []);
  return (
    <div className="scrim" onClick={onCancel}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title" onClick={(e) => e.stopPropagation()} style={{ '--c': v(tone) }}>
        <h2 id="dlg-title">{title}</h2>
        <p>{body}</p>
        <div className="dialog__actions">
          <button onClick={onCancel}>Cancelar</button>
          <button ref={ok} className="order" style={{ '--c': v(tone) }} onClick={onConfirm}>
            <Dot color={v(tone)} /> {action}
          </button>
        </div>
      </div>
    </div>
  );
}

export function TokenPrompt({ onSubmit, onCancel }) {
  const [value, setValue] = useState('');
  return (
    <div className="scrim" onClick={onCancel}>
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (value) onSubmit(value);
        }}
      >
        <h2>Código de la torre</h2>
        <p>Este Homeport pide un código para dar órdenes. Es el valor de HOMEPORT_TOKEN y se guarda en este navegador.</p>
        <input type="password" autoFocus value={value} onChange={(e) => setValue(e.target.value)} aria-label="Código" />
        <div className="dialog__actions">
          <button type="button" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" className="order">
            Guardar y seguir
          </button>
        </div>
      </form>
    </div>
  );
}

export function Toast({ text, tone, onDone }) {
  useEffect(() => {
    const t = setTimeout(onDone, 4200);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div className={`toast toast--${tone}`} role="status">
      {text}
    </div>
  );
}
