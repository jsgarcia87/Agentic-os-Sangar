import { useId, useRef, useState } from 'react';

// Gráficas de una sola serie (sin leyenda): área suave + línea de 2 px, rejilla discreta,
// cruceta y tooltip al pasar el ratón. Escala fija 0–max para poder comparar núcleos entre sí.

const W = 300;

function path(values, max, h, close) {
  const n = values.length;
  if (n < 2) return '';
  let d = '';
  let open = false;
  let lastX = 0;
  let firstX = null;
  values.forEach((v, i) => {
    const x = (i / (n - 1)) * W;
    if (v == null) {
      open = false;
      return;
    }
    const y = h - (Math.min(v, max) / max) * h;
    d += `${open ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
    if (firstX == null) firstX = x;
    lastX = x;
    open = true;
  });
  return close && firstX != null ? `${d}L${lastX.toFixed(1)},${h}L${firstX.toFixed(1)},${h}Z` : d;
}

const ago = (ms) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `hace ${s} s` : `hace ${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ''}`.trim();
};

export function Chart({ values = [], times = [], max = 100, height = 64, label, unit = '%', color = 'var(--chart)', grid = [0.5, 1] }) {
  const [hover, setHover] = useState(null);
  const box = useRef(null);
  const gradId = useId();
  const last = [...values].reverse().find((v) => v != null);
  const enough = values.filter((v) => v != null).length >= 3;

  const onMove = (e) => {
    const r = box.current.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (values.length - 1));
    setHover(values[i] == null ? null : { i, x: (i / (values.length - 1)) * 100 });
  };

  return (
    <figure className="chart">
      {label && (
        <figcaption className="chart__head">
          <span className="chart__label">{label}</span>
          <span className="chart__value">{last == null ? '—' : `${Math.round(last)} ${unit}`}</span>
        </figcaption>
      )}
      <div className="chart__plot" ref={box} style={{ height }} onMouseMove={enough ? onMove : undefined} onMouseLeave={() => setHover(null)}>
        {enough ? (
          <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" role="img" aria-label={`${label ?? 'Serie'}: último valor ${Math.round(last ?? 0)} ${unit}`}>
            <defs>
              <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={color} stopOpacity="0.28" />
                <stop offset="1" stopColor={color} stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {grid.map((g) => (
              <line key={g} x1="0" x2={W} y1={height - g * height + 0.5} y2={height - g * height + 0.5} className="chart__grid" />
            ))}
            <line x1="0" x2={W} y1={height - 0.5} y2={height - 0.5} className="chart__base" />
            <path d={path(values, max, height, true)} fill={`url(#${gradId})`} />
            <path d={path(values, max, height, false)} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
        ) : (
          <p className="chart__empty">Recogiendo datos…</p>
        )}
        {hover && (
          <>
            <span className="chart__cross" style={{ left: `${hover.x}%` }} />
            <span className="chart__tip" style={{ left: `${Math.min(Math.max(hover.x, 18), 82)}%` }}>
              <b>
                {Math.round(values[hover.i])}&nbsp;{unit}
              </b>{' '}
              {times[hover.i] ? ago(times[times.length - 1] - times[hover.i]) || 'ahora' : ''}
            </span>
          </>
        )}
      </div>
    </figure>
  );
}

// Miniatura para listas: sin ejes ni interacción, solo la forma de los últimos minutos.
export function Spark({ values = [], max = 100, width = 56, height = 16, color = 'var(--chart)' }) {
  if (values.filter((v) => v != null).length < 3) return <span className="spark spark--empty" style={{ width, height }} />;
  const tail = values.slice(-60);
  return (
    <svg className="spark" width={width} height={height} viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={path(tail, max, height, true)} fill={color} fillOpacity="0.16" />
      <path d={path(tail, max, height, false)} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// Escala "bonita" para series que pueden pasar de 100 (CPU sumada de varios contenedores).
export function niceMax(values, floor = 20) {
  const m = Math.max(floor, ...values.filter((v) => v != null));
  const step = m > 100 ? 50 : m > 40 ? 20 : 10;
  return Math.ceil((m * 1.15) / step) * step;
}
