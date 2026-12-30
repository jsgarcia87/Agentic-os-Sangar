import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { agentTarget } from '../layout.js';
import { agentColor } from '../themes.js';

// ── Tráfico: la vida de la ciudad ──────────────────────────────────────────
// Cada ciudad tiene una carretera hasta el puerto. Los vehículos son su tráfico de red real:
// carril de entrada = datos que recibe (rx), carril de salida = datos que envía (tx).
// Cuantos más bytes por segundo, más vehículos y más rápidos. Sin tráfico, carretera vacía.
// Dentro de la ciudad, puntos de luz van y vienen entre la web y su base de datos mientras trabaja.

const PORT_EDGE = 2.5;
const LANE = 0.11;
const MAX_CARS = 7;

function carsFor(rate) {
  if (!rate || rate < 50) return { n: 0, speed: 0 };
  return {
    n: Math.max(1, Math.min(MAX_CARS, Math.round(1 + Math.log10(rate / 200) * 1.6))),
    speed: 0.7 + Math.log10(1 + rate / 1000) * 0.55,
  };
}

function useRoutes(layout, copying) {
  return useMemo(() => {
    const roads = [];
    const lanes = [];
    const add = (center, radius, rxRate, txRate, key) => {
      const len0 = Math.hypot(center[0], center[2]);
      if (len0 < 0.1) return;
      const dir = [center[0] / len0, center[2] / len0];
      const perp = [-dir[1], dir[0]];
      const a = [dir[0] * PORT_EDGE, dir[1] * PORT_EDGE];
      const b = [center[0] - dir[0] * (radius + 0.15), center[2] - dir[1] * (radius + 0.15)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      roads.push({ key, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], len, angle: Math.atan2(dir[1], dir[0]) });
      const inbound = carsFor(rxRate);
      const outbound = carsFor(txRate);
      // Entrada: del puerto a la ciudad por el carril derecho; salida: de vuelta por el otro.
      if (inbound.n) lanes.push({ from: a, to: b, off: [perp[0] * LANE, perp[1] * LANE], len, ...inbound, kind: 'in', seed: lanes.length * 0.37 });
      if (outbound.n) lanes.push({ from: b, to: a, off: [-perp[0] * LANE, -perp[1] * LANE], len, ...outbound, kind: 'out', seed: lanes.length * 0.53 });
    };
    for (const c of layout.cities) add(c.center, c.radius, c.rxRate, c.txRate, c.id);
    // A la bóveda solo se va con camiones de copia mientras hay una copia en curso.
    add(layout.vault.position, 1.7, 0, copying ? 60000 : 0, 'vault');
    return { roads, lanes };
  }, [layout, copying]);
}

function useFlows(layout) {
  return useMemo(() => {
    const flows = [];
    for (const c of layout.cities) {
      if (!c.busy && c.cpu < 2) continue;
      const webs = c.houses.filter((h) => h.role === 'web' && h.state === 'running');
      const datas = c.houses.filter((h) => h.role === 'data' && h.state === 'running');
      for (const w of webs) {
        for (const d of datas) {
          flows.push({ a: [w.position[0], w.height * 0.55, w.position[2]], b: [d.position[0], d.height * 0.55, d.position[2]], speed: 0.35 + Math.min(c.cpu, 60) / 60 });
        }
      }
    }
    return flows.slice(0, 16);
  }, [layout]);
}

export function Traffic({ layout, theme, copying }) {
  const s = theme.scene;
  const { roads, lanes } = useRoutes(layout, copying);
  const flows = useFlows(layout);
  const cars = useRef();
  const dots = useRef();
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const total = lanes.reduce((a, l) => a + l.n, 0);
  const dotCount = flows.length * 3;

  useEffect(() => {
    if (!cars.current) return;
    const cin = new THREE.Color(s.carIn);
    const cout = new THREE.Color(s.carOut);
    let k = 0;
    for (const l of lanes) for (let i = 0; i < l.n; i++) cars.current.setColorAt(k++, l.kind === 'in' ? cin : cout);
    if (cars.current.instanceColor) cars.current.instanceColor.needsUpdate = true;
  }, [lanes, s.carIn, s.carOut]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (cars.current && total) {
      let k = 0;
      for (const l of lanes) {
        const ang = Math.atan2(l.to[1] - l.from[1], l.to[0] - l.from[0]);
        for (let i = 0; i < l.n; i++) {
          const p = (((t * l.speed) / l.len + i / l.n + l.seed) % 1 + 1) % 1;
          dummy.position.set(l.from[0] + (l.to[0] - l.from[0]) * p + l.off[0], 0.06, l.from[1] + (l.to[1] - l.from[1]) * p + l.off[1]);
          dummy.rotation.set(0, -ang, 0);
          dummy.updateMatrix();
          cars.current.setMatrixAt(k++, dummy.matrix);
        }
      }
      cars.current.instanceMatrix.needsUpdate = true;
    }
    if (dots.current && dotCount) {
      let k = 0;
      flows.forEach((f, fi) => {
        for (let i = 0; i < 3; i++) {
          // Ida y vuelta: consulta de la web a la base de datos y respuesta.
          const raw = (t * f.speed * 0.5 + i / 3 + fi * 0.13) % 2;
          const p = raw < 1 ? raw : 2 - raw;
          const x = f.a[0] + (f.b[0] - f.a[0]) * p;
          const z = f.a[2] + (f.b[2] - f.a[2]) * p;
          const y = f.a[1] + (f.b[1] - f.a[1]) * p + Math.sin(p * Math.PI) * 0.35;
          dummy.position.set(x, y, z);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          dots.current.setMatrixAt(k++, dummy.matrix);
        }
      });
      dots.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {roads.map((r) => (
        <mesh key={r.key} receiveShadow rotation={[-Math.PI / 2, 0, -r.angle]} position={[r.mid[0], 0.008, r.mid[1]]}>
          <planeGeometry args={[r.len, 0.36]} />
          <meshStandardMaterial color={s.road} roughness={1} />
        </mesh>
      ))}
      {total > 0 && (
        <instancedMesh key={`cars-${total}`} ref={cars} args={[undefined, undefined, total]} castShadow>
          <boxGeometry args={[0.2, 0.08, 0.1]} />
          <meshStandardMaterial roughness={0.5} emissive="#ffffff" emissiveIntensity={0} />
        </instancedMesh>
      )}
      {dotCount > 0 && (
        <instancedMesh key={`dots-${dotCount}`} ref={dots} args={[undefined, undefined, dotCount]}>
          <sphereGeometry args={[0.05, 8, 8]} />
          <meshBasicMaterial color={s.flow} />
        </instancedMesh>
      )}
    </group>
  );
}

// ── Estaciones: proyectos del Agentic OS que no están en este servidor ─────
export function Stations({ layout, theme, focusId, onSelect }) {
  const s = theme.scene;
  return layout.stations.map((st) => (
    <group key={st.id} position={st.position}>
      <mesh castShadow onClick={(e) => (e.stopPropagation(), onSelect(st.id))}>
        <cylinderGeometry args={[0.9, 0.55, 0.28, 6]} />
        <meshStandardMaterial color={s.station} roughness={0.7} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0.3, 0]}>
        <octahedronGeometry args={[0.22]} />
        <meshStandardMaterial color={s.station} emissive={theme.mission.patrol} emissiveIntensity={focusId === st.id ? 0.9 : 0.35} />
      </mesh>
      <Html position={[0, -0.5, 0]} center zIndexRange={[10, 0]}>
        <button className="citytag citytag--station" onClick={() => onSelect(st.id)}>
          <span className="citytag__name">{st.title}</span>
          <span className="citytag__meta">fuera del servidor</span>
        </button>
      </Html>
    </group>
  ));
}

// ── OVNIs: los agentes ──────────────────────────────────────────────────────
// En reposo dan vueltas sobre la torre del puerto (el hangar). Al trabajar vuelan al núcleo de su
// proyecto y lo iluminan con un haz: si revisan, las partículas suben (absorben información);
// si editan, bajan (escriben en el proyecto).

const PARTICLES = 12;

function Ufo({ agent, index, total, layout, theme, selected, onSelect }) {
  const color = agentColor(agent.id, index);
  const group = useRef();
  const lights = useRef();
  const beam = useRef();
  const parts = useRef();
  const pos = useRef(new THREE.Vector3(0, 4.2, 0));
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const [arrived, setArrived] = useState(false);
  const target = agentTarget(agent, layout);
  const writing = agent.mode === 'work';

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    if (target) {
      const w = t * 0.6 + index * 2.1;
      tmp.set(target.pos[0] + Math.cos(w) * 0.45, target.alt + Math.sin(t * 1.7 + index) * 0.08, target.pos[2] + Math.sin(w) * 0.45);
    } else {
      const w = t * 0.35 + (index / Math.max(total, 1)) * Math.PI * 2;
      tmp.set(Math.cos(w) * 1.5, 4.1 + Math.sin(t * 1.3 + index) * 0.12, Math.sin(w) * 1.5);
    }
    pos.current.lerp(tmp, 1 - Math.exp(-delta * (target ? 0.9 : 2)));
    if (group.current) {
      group.current.position.copy(pos.current);
      group.current.rotation.z = THREE.MathUtils.lerp(group.current.rotation.z, (tmp.x - pos.current.x) * 0.25, 0.1);
    }
    if (lights.current) lights.current.rotation.y += delta * (target ? 2.4 : 0.8);
    const near = Boolean(target) && pos.current.distanceTo(tmp) < 1;
    if (near !== arrived) setArrived(near);

    if (beam.current) {
      beam.current.visible = near;
      if (near) {
        const ground = target.ground ?? 0;
        const h = Math.max(0.2, pos.current.y - ground - 0.1);
        beam.current.position.set(pos.current.x, ground + h / 2, pos.current.z);
        beam.current.scale.set(1, h, 1);
        beam.current.material.opacity = 0.14 + 0.06 * Math.sin(t * 3);
      }
    }
    if (parts.current) {
      parts.current.visible = near;
      if (near) {
        const ground = target.ground ?? 0;
        const h = pos.current.y - ground;
        for (let i = 0; i < PARTICLES; i++) {
          const p = (t * 0.45 + i / PARTICLES) % 1;
          const up = writing ? 1 - p : p; // revisar: sube · editar: baja
          const r = 0.4 * (1 - up) + 0.05;
          const a = i * 2.4 + t;
          dummy.position.set(pos.current.x + Math.cos(a) * r, ground + 0.1 + up * (h - 0.25), pos.current.z + Math.sin(a) * r);
          dummy.scale.setScalar(0.6 + 0.4 * Math.sin(p * Math.PI));
          dummy.updateMatrix();
          parts.current.setMatrixAt(i, dummy.matrix);
        }
        parts.current.instanceMatrix.needsUpdate = true;
      }
    }
  });

  const s = theme.scene;
  return (
    <>
      <group ref={group} scale={selected ? 1.6 : 1.3}>
        <group onClick={(e) => (e.stopPropagation(), onSelect())} onPointerOver={() => (document.body.style.cursor = 'pointer')} onPointerOut={() => (document.body.style.cursor = '')}>
          <mesh castShadow scale={[1, 0.24, 1]}>
            <sphereGeometry args={[0.5, 32, 16]} />
            <meshStandardMaterial color={s.hull} roughness={0.25} metalness={0.7} />
          </mesh>
          <mesh position={[0, 0.07, 0]}>
            <sphereGeometry args={[0.22, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={agent.status === 'working' ? 0.9 : 0.25} transparent opacity={0.85} roughness={0.1} />
          </mesh>
          <group ref={lights}>
            {Array.from({ length: 8 }, (_, i) => (
              <mesh key={i} position={[Math.cos((i / 8) * Math.PI * 2) * 0.44, -0.02, Math.sin((i / 8) * Math.PI * 2) * 0.44]}>
                <sphereGeometry args={[0.035, 8, 8]} />
                <meshBasicMaterial color={i % 2 && agent.status !== 'working' ? s.wing : color} />
              </mesh>
            ))}
          </group>
        </group>
        <Html position={[0, 0.5, 0]} center zIndexRange={[30, 20]}>
          <button className={`ufotag${selected ? ' is-selected' : ''}${agent.status === 'working' ? ' is-working' : ''}`} style={{ '--c': color }} onClick={onSelect}>
            {agent.id}
            {agent.status === 'working' && <small>{arrived ? (writing ? (agent.local ? 'reparando' : 'editando') : 'revisando') : 'en vuelo'}</small>}
          </button>
        </Html>
      </group>
      <mesh ref={beam} visible={false}>
        <cylinderGeometry args={[0.16, 0.7, 1, 24, 1, true]} />
        <meshBasicMaterial color={color} transparent opacity={0.15} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <instancedMesh ref={parts} args={[undefined, undefined, PARTICLES]} visible={false}>
        <sphereGeometry args={[0.04, 8, 8]} />
        <meshBasicMaterial color={color} />
      </instancedMesh>
    </>
  );
}

export function Ufos({ agents, layout, theme, selectedId, onSelect }) {
  return agents.map((a, i) => <Ufo key={a.id} agent={a} index={i} total={agents.length} layout={layout} theme={theme} selected={selectedId === a.id} onSelect={() => onSelect(a.id)} />);
}
