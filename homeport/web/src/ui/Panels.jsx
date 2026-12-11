import { useEffect, useRef, useState } from 'react';
import { api, serviceUrl } from '../api.js';
import { MISSION_COLOR, PALETTE } from '../layout.js';
import { serverNow } from '../clock.js';
import { FLY_MS } from '../scene/Scene.jsx';
import { clock, duration, gb, mb, pct, relative, uptime } from '../format.js';

const TYPE_LABEL = { backup: 'Copia de seguridad', search: 'Búsqueda en logs', restart: 'Reinicio', patrol: 'Patrulla', work: 'Actividad' };
const CONDITION_TEXT = { ok: 'En orden', restarting: 'Arrancando', warn: 'Con problemas', down: 'Parada' };

function Dot({ color, pulse }) {
  return <span className={`dot${pulse ? ' dot--pulse' : ''}`} style={{ '--c': color }} aria-hidden="true" />;
}

const houseColor = (h) => (h.condition === 'down' ? PALETTE.alarm : h.condition !== 'ok' ? PALETTE.restart : h.busy ? PALETTE.work : PALETTE.search);

// ── Cabecera ────────────────────────────────────────────────────────────────
export function Masthead({ world, meta }) {
  const node = world?.node;
  return (
    <header className="masthead">
      <h1 className="masthead__title">Homeport</h1>
      <p className="masthead__node">
        {node ? (
          <>
            <b>{node.name}</b> · CPU {pct(node.cpu)} · RAM {gb(node.memUsed)} de {gb(node.memTotal)} · en marcha {uptime(node.uptime)}
          </>
        ) : world ? (
          'Proxmox sin conectar: solo se ven los contenedores'
        ) : (
          'Conectando con la torre…'
        )}
      </p>
      <p className="masthead__legend">
        {['backup', 'search', 'restart', 'patrol', 'work'].map((t) => (
          <span key={t}>
            <Dot color={MISSION_COLOR[t]} /> {TYPE_LABEL[t].split(' ')[0].toLowerCase()}
          </span>
        ))}
      </p>
      {meta?.demo && <p className="masthead__demo">Modo demo · datos de ejemplo</p>}
      {world?.errors?.map((e) => (
        <p key={e} className="masthead__error">
          {e}
        </p>
      ))}
    </header>
  );
}

// ── Torre de control (órdenes) ─────────────────────────────────────────────
export function Dock({ cities, searchScope, setSearchScope, searchInput, onBackup, onSearch, onPatrol, onRoutines, routinesActive, routinesOpen }) {
  const [term, setTerm] = useState('');
  const [hours, setHours] = useState(24);
  const submit = (e) => {
    e.preventDefault();
    if (!term.trim()) return searchInput.current?.focus();
    onSearch(term.trim(), hours);
  };
  return (
    <nav className="dock" aria-label="Órdenes">
      <button className="order" style={{ '--c': PALETTE.backup }} onClick={onBackup}>
        <Dot color={PALETTE.backup} /> Copia ahora
      </button>
      <form className="seek" style={{ '--c': PALETTE.search }} onSubmit={submit}>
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
        <button type="submit" className="order order--inline">
          <Dot color={PALETTE.search} /> Buscar
        </button>
      </form>
      <button className="order" style={{ '--c': PALETTE.patrol }} onClick={onPatrol}>
        <Dot color={PALETTE.patrol} /> Patrulla
      </button>
      <button className={`order order--quiet${routinesOpen ? ' is-on' : ''}`} onClick={onRoutines} aria-pressed={routinesOpen}>
        Rutinas <span className="count">{routinesActive}</span>
      </button>
    </nav>
  );
}

// ── Tablón de salidas ──────────────────────────────────────────────────────
function phaseOf(m, now) {
  if (m.status === 'running') return now - m.startedAt < FLY_MS ? ['en vuelo', 'live'] : ['trabajando', 'live'];
  return m.status === 'failed' ? ['fallida', 'alarm'] : ['completada', 'ok'];
}

export function FlightBoard({ missions, selectedId, onSelect }) {
  const now = serverNow();
  const rows = missions.slice(0, 5);
  return (
    <section className="board" aria-label="Salidas">
      <header className="board__head">
        <h2>Salidas</h2>
        <time>{new Date(now).toLocaleTimeString('es-ES')}</time>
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
                  <td className="code" style={{ color: MISSION_COLOR[m.type] }}>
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
    </section>
  );
}

// ── Panel lateral ──────────────────────────────────────────────────────────
function Drawer({ eyebrow, title, onClose, children, accent }) {
  return (
    <aside className="drawer" style={{ '--c': accent ?? PALETTE.signal }}>
      <header className="drawer__head">
        <p className="drawer__eyebrow">{eyebrow}</p>
        <h2 className="drawer__title">{title}</h2>
        <button className="drawer__close" onClick={onClose} aria-label="Cerrar panel">
          ×
        </button>
      </header>
      {children}
    </aside>
  );
}

export function CityPanel({ city, selectedHouse, onClose, onSelectHouse, onRestart, onSearch, onPatrol }) {
  const problems = city.houses.filter((h) => h.condition !== 'ok').length;
  const status = problems ? `${problems} ${problems === 1 ? 'casa con problemas' : 'casas con problemas'}` : city.busy ? 'Trabajando ahora' : 'Todo en orden';
  return (
    <Drawer eyebrow="Ciudad" title={city.name} onClose={onClose} accent={problems ? PALETTE.restart : city.busy ? PALETTE.work : PALETTE.search}>
      <p className="drawer__lead">
        {status} · CPU {pct(city.cpu)} · {mb(city.memMB)}
      </p>
      <ul className="houses">
        {city.houses.map((h) => {
          const url = serviceUrl(h);
          return (
            <li key={h.id} className={h.id === selectedHouse ? 'is-selected' : ''} onClick={() => onSelectHouse(h.id)}>
              <Dot color={houseColor(h)} pulse={h.busy || h.condition === 'restarting'} />
              <div className="houses__main">
                <span className="houses__name">{h.name}</span>
                <span className="houses__meta">
                  {h.state === 'running' ? `${pct(h.cpu)} · ${mb(h.memMB)}` : CONDITION_TEXT[h.condition]}
                  {h.health && ` · ${h.health}`}
                </span>
              </div>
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
      <footer className="drawer__actions">
        <button className="order" style={{ '--c': PALETTE.search }} onClick={onSearch}>
          <Dot color={PALETTE.search} /> Buscar aquí
        </button>
        <button className="order" style={{ '--c': PALETTE.patrol }} onClick={onPatrol}>
          <Dot color={PALETTE.patrol} /> Patrullar
        </button>
        {city.houses.length > 1 && (
          <button className="order" style={{ '--c': PALETTE.restart }} onClick={() => onRestart(city.id, `toda ${city.name}`, city.houses.length)}>
            <Dot color={PALETTE.restart} /> Reiniciar ciudad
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

export function MissionPanel({ mission, onClose }) {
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
  const color = MISSION_COLOR[m.type];
  const [label] = phaseOf(m, now);

  return (
    <Drawer eyebrow={TYPE_LABEL[m.type]} title={m.code} onClose={onClose} accent={color}>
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
                {clock(m.startedAt)} · {m.source?.startsWith('routine') ? 'rutina' : 'manual'}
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
                  <Dot color={c.ok ? PALETTE.search : PALETTE.alarm} />
                  <span>{c.house}</span>
                  <span className="num">
                    {c.code} · {c.ms}&nbsp;ms
                  </span>
                </li>
              ))}
            </ul>
          )}
          {m.log?.length > 0 && !m.result && (
            <pre className="log">{m.log.slice(-40).join('\n')}</pre>
          )}
        </>
      )}
    </Drawer>
  );
}

// ── Rutinas ────────────────────────────────────────────────────────────────
const SCHEDULE_HINT = '«cada 30m», «cada 6h», «diario 03:30» o «lunes 04:00»';

export function RoutinesPanel({ routines, cities, vaultId, order, onChange, onClose, notify }) {
  const [draft, setDraft] = useState({ name: '', type: 'patrol', target: '*', term: '', schedule: 'cada 1h' });
  const now = serverNow();
  const set = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value }));

  const create = (e) => {
    e.preventDefault();
    const body = {
      name: draft.name || undefined,
      type: draft.type,
      target: draft.type === 'backup' ? vaultId : draft.target,
      params: draft.type === 'search' ? { term: draft.term, hours: 24 } : {},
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
              <span className="sr-only">{r.enabled ? 'Desactivar' : 'Activar'} {r.name}</span>
            </label>
            <div className="routines__main">
              <span className="routines__name">
                <Dot color={MISSION_COLOR[r.type]} /> {r.name}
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
            <option value="backup">Copia de seguridad</option>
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
          Horario
          <input value={draft.schedule} onChange={set('schedule')} aria-describedby="schedule-hint" required />
        </label>
        <p id="schedule-hint" className="hint">
          {SCHEDULE_HINT}
        </p>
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

// ── Diálogos ───────────────────────────────────────────────────────────────
export function Confirm({ title, body, action, tone = 'backup', onConfirm, onCancel }) {
  const ok = useRef(null);
  useEffect(() => ok.current?.focus(), []);
  return (
    <div className="scrim" onClick={onCancel}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title" onClick={(e) => e.stopPropagation()} style={{ '--c': PALETTE[tone] }}>
        <h2 id="dlg-title">{title}</h2>
        <p>{body}</p>
        <div className="dialog__actions">
          <button onClick={onCancel}>Cancelar</button>
          <button ref={ok} className="order" onClick={onConfirm}>
            <Dot color={PALETTE[tone]} /> {action}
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
