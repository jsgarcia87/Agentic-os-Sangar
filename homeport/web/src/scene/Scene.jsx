import { useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, Line, OrbitControls, Stars } from '@react-three/drei';
import * as THREE from 'three';
import { CONDITION_COLOR, MISSION_COLOR, PALETTE, missionTarget } from '../layout.js';
import { serverNow } from '../clock.js';

// ── Ventanas ────────────────────────────────────────────────────────────────
// Una textura de ventanas compartida: las casas se iluminan más cuanto más trabaja su servicio.
let windowTexture;
function getWindowTexture() {
  if (windowTexture) return windowTexture;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 32, 64);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 3; col++) {
      if (rnd() < 0.62) {
        g.fillStyle = `rgba(255,255,255,${0.55 + rnd() * 0.45})`;
        g.fillRect(4 + col * 9, 3 + row * 8, 6, 4);
      }
    }
  }
  windowTexture = new THREE.CanvasTexture(c);
  windowTexture.magFilter = THREE.NearestFilter;
  windowTexture.wrapS = windowTexture.wrapT = THREE.RepeatWrapping;
  windowTexture.colorSpace = THREE.SRGBColorSpace;
  return windowTexture;
}

const LIGHT = { ok: 0.55, busy: 1.35, warn: 0.7, restarting: 0.4, down: 0 };
const WINDOW_TINT = { ok: '#FFD59A', busy: '#FFE2B0', warn: PALETTE.restart, restarting: PALETTE.restart, down: '#000000' };

function House({ house, selected, onSelect }) {
  const body = useRef();
  const beacon = useRef();
  const [hover, setHover] = useState(false);
  const mood = house.condition === 'ok' && house.busy ? 'busy' : house.condition;
  const texture = useMemo(() => {
    const t = getWindowTexture().clone();
    t.repeat.set(1, Math.max(1, Math.round(house.height / 0.55)));
    t.needsUpdate = true;
    return t;
  }, [house.height]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (body.current) {
      const flicker = mood === 'busy' ? 0.18 * Math.sin(t * 9 + house.position[0] * 3) : 0;
      body.current.material.emissiveIntensity = LIGHT[mood] + flicker + (hover || selected ? 0.25 : 0);
    }
    if (beacon.current) {
      const speed = mood === 'restarting' ? 8 : mood === 'down' ? 1.6 : 3;
      beacon.current.material.opacity = mood === 'busy' ? 0.95 : 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * speed));
    }
  });

  const [x, , z] = house.position;
  const h = house.height;
  const roofed = h < 1.15;
  const beaconColor = mood === 'busy' ? PALETTE.work : CONDITION_COLOR[house.condition];
  const showBeacon = mood !== 'ok';

  return (
    <group position={[x, 0, z]}>
      <mesh
        ref={body}
        position={[0, h / 2, 0]}
        onClick={(e) => (e.stopPropagation(), onSelect())}
        onPointerOver={(e) => (e.stopPropagation(), setHover(true), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (setHover(false), (document.body.style.cursor = ''))}
      >
        <boxGeometry args={[0.7, h, 0.7]} />
        <meshStandardMaterial color={house.condition === 'down' ? '#171B23' : PALETTE.hull} roughness={0.85} metalness={0.1} emissive={WINDOW_TINT[mood]} emissiveMap={texture} emissiveIntensity={LIGHT[mood]} />
      </mesh>
      {roofed ? (
        <mesh position={[0, h + 0.17, 0]} rotation={[0, Math.PI / 4, 0]}>
          <coneGeometry args={[0.53, 0.34, 4]} />
          <meshStandardMaterial color="#2C3442" roughness={0.9} />
        </mesh>
      ) : (
        <mesh position={[0, h + 0.22, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.44, 4]} />
          <meshBasicMaterial color={PALETTE.faint} />
        </mesh>
      )}
      {showBeacon && (
        <mesh ref={beacon} position={[0, h + (roofed ? 0.42 : 0.48), 0]}>
          <sphereGeometry args={[0.07, 12, 12]} />
          <meshBasicMaterial color={beaconColor} transparent />
        </mesh>
      )}
      {(hover || selected) && (
        <Html position={[0, h + 0.75, 0]} center distanceFactor={20} zIndexRange={[20, 10]}>
          <div className="tag tag--house">{house.name}</div>
        </Html>
      )}
    </group>
  );
}

function Town({ city, selected, onSelectCity, onSelectHouse, selectedHouse }) {
  const ringColor = city.condition !== 'ok' ? CONDITION_COLOR[city.condition] : city.busy ? PALETTE.work : '#2A3140';
  return (
    <group>
      <group position={city.center}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} onClick={(e) => (e.stopPropagation(), onSelectCity())}>
          <circleGeometry args={[city.radius, 48]} />
          <meshBasicMaterial color={selected ? '#1A2030' : '#121722'} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[city.radius - 0.04, city.radius, 64]} />
          <meshBasicMaterial color={ringColor} transparent opacity={selected ? 1 : 0.7} />
        </mesh>
        <Html position={[0, 0, city.radius + 0.55]} center distanceFactor={24} zIndexRange={[10, 0]}>
          <button className={`citytag${selected ? ' is-selected' : ''}`} onClick={onSelectCity}>
            <span className="citytag__name">{city.name}</span>
            <span className="citytag__meta">
              {city.houses.length} {city.houses.length === 1 ? 'casa' : 'casas'} · {Math.round(city.cpu)} %
            </span>
          </button>
        </Html>
      </group>
      {city.houses.map((h) => (
        <House key={h.id} house={h} selected={selectedHouse === h.id} onSelect={() => onSelectHouse(h.id)} />
      ))}
    </group>
  );
}

// ── Puerto espacial (el nodo de Proxmox) ───────────────────────────────────
function Spaceport({ node, ring }) {
  const dish = useRef();
  const sweep = useRef();
  useFrame((_, delta) => {
    if (dish.current) dish.current.rotation.y += delta * 0.9;
    if (sweep.current) sweep.current.rotation.z -= delta * 0.35;
  });
  return (
    <group>
      {/* Barrido de radar sobre todo el mapa */}
      <mesh ref={sweep} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
        <circleGeometry args={[ring + 4, 48, 0, 0.55]} />
        <meshBasicMaterial color={PALETTE.signal} transparent opacity={0.04} depthWrite={false} />
      </mesh>
      {/* Órbita de las ciudades */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
        <ringGeometry args={[ring - 0.015, ring + 0.015, 128]} />
        <meshBasicMaterial color={PALETTE.faint} transparent opacity={0.45} />
      </mesh>
      <mesh position={[0, 0.15, 0]}>
        <cylinderGeometry args={[2.1, 2.3, 0.3, 6]} />
        <meshStandardMaterial color="#2A3242" roughness={0.75} metalness={0.2} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.31, 0]}>
        <ringGeometry args={[1.25, 1.33, 6]} />
        <meshBasicMaterial color={PALETTE.signal} transparent opacity={0.5} />
      </mesh>
      <mesh position={[0, 1.1, 0]}>
        <cylinderGeometry args={[0.16, 0.28, 1.6, 8]} />
        <meshStandardMaterial color="#3A4356" roughness={0.6} />
      </mesh>
      <group ref={dish} position={[0, 2.0, 0]}>
        <mesh rotation={[0.6, 0, 0]}>
          <sphereGeometry args={[0.42, 20, 10, 0, Math.PI * 2, 0, Math.PI / 3]} />
          <meshStandardMaterial color="#C9CFDA" side={THREE.DoubleSide} roughness={0.4} metalness={0.6} />
        </mesh>
      </group>
      <Html position={[0, 2.8, 0]} center distanceFactor={22} zIndexRange={[10, 0]}>
        <div className="tag tag--port">
          <b>{node?.name ?? 'puerto'}</b>
          {node ? ` · ${Math.round(node.cpu)} % CPU` : ' · sin Proxmox'}
        </div>
      </Html>
    </group>
  );
}

// ── Bóveda (almacenamiento de copias) ──────────────────────────────────────
function Vault({ vault, receiving }) {
  const glow = useRef();
  const fill = vault.total ? vault.used / vault.total : 0;
  useFrame((state) => {
    if (glow.current) glow.current.material.opacity = receiving ? 0.35 + 0.25 * Math.sin(state.clock.elapsedTime * 4) : 0.12;
  });
  const [x, , z] = vault.position;
  return (
    <group position={[x, 0, z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <circleGeometry args={[1.7, 48]} />
        <meshBasicMaterial color="#0F1420" />
      </mesh>
      <mesh ref={glow} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[1.62, 1.7, 64]} />
        <meshBasicMaterial color={PALETTE.backup} transparent opacity={0.12} />
      </mesh>
      <mesh position={[0, 0.35, 0]}>
        <cylinderGeometry args={[1.05, 1.15, 0.7, 24]} />
        <meshStandardMaterial color="#1B2230" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.7, 0]}>
        <sphereGeometry args={[1.05, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#34405A" roughness={0.55} metalness={0.25} />
      </mesh>
      {/* Indicador de ocupación: el anillo sube con el disco lleno */}
      <mesh position={[0, 0.05 + fill * 0.62, 0]}>
        <torusGeometry args={[1.12, 0.035, 8, 48]} />
        <meshBasicMaterial color={PALETTE.backup} />
      </mesh>
      <Html position={[0, 0, 2.2]} center distanceFactor={24} zIndexRange={[10, 0]}>
        <div className="citytag citytag--vault">
          <span className="citytag__name">{vault.id}</span>
          <span className="citytag__meta">{vault.total ? `${Math.round(fill * 100)} % ocupado` : 'sin datos'}</span>
        </div>
      </Html>
    </group>
  );
}

// ── Naves ──────────────────────────────────────────────────────────────────
export const FLY_MS = 2600;
const LAUNCH = new THREE.Vector3(0, 2.3, 0);
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

function arcPoint(from, to, t, out) {
  const apex = from.clone().lerp(to, 0.5);
  apex.y = Math.max(from.y, to.y) + 2.2 + from.distanceTo(to) * 0.12;
  const a = 1 - t;
  return out.set(
    a * a * from.x + 2 * a * t * apex.x + t * t * to.x,
    a * a * from.y + 2 * a * t * apex.y + t * t * to.y,
    a * a * from.z + 2 * a * t * apex.z + t * t * to.z,
  );
}

function Ship({ mission, layout, selected, onSelect }) {
  const color = MISSION_COLOR[mission.type] ?? PALETTE.signal;
  const group = useRef();
  const craft = useRef();
  const beam = useRef();
  const route = useRef();
  const pos = useRef(LAUNCH.clone());
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const seed = useMemo(() => [...mission.id].reduce((s, ch) => s + ch.charCodeAt(0), 0) % 100, [mission.id]);

  const tgt = missionTarget(mission, layout);
  const target = useMemo(() => new THREE.Vector3(tgt.pos[0], tgt.alt, tgt.pos[2]), [tgt.pos[0], tgt.pos[2], tgt.alt]);
  const routePoints = useMemo(() => Array.from({ length: 32 }, (_, i) => arcPoint(LAUNCH, target, i / 31, new THREE.Vector3())), [target]);

  useFrame((state, delta) => {
    const now = serverNow();
    const t = now - mission.startedAt;
    let phase;
    let follow = 10;
    if (t < FLY_MS) {
      phase = 'out';
      arcPoint(LAUNCH, target, ease(Math.max(t, 0) / FLY_MS), tmp);
    } else if (mission.status === 'running') {
      phase = 'work';
      const w = state.clock.elapsedTime * 0.9 + seed;
      tmp.set(target.x + Math.cos(w) * 0.75, target.y + Math.sin(w * 2) * 0.1, target.z + Math.sin(w) * 0.75);
      follow = 2.2;
    } else {
      const r = (now - Math.max(mission.endedAt ?? now, mission.startedAt + FLY_MS)) / FLY_MS;
      phase = r >= 1 ? 'gone' : 'back';
      arcPoint(target, LAUNCH, ease(Math.min(Math.max(r, 0), 1)), tmp);
    }

    if (!group.current) return;
    group.current.visible = phase !== 'gone';
    const prev = pos.current.clone();
    pos.current.lerp(tmp, 1 - Math.exp(-delta * follow));
    craft.current.position.copy(pos.current);
    const vel = pos.current.clone().sub(prev);
    if (vel.lengthSq() > 1e-7) craft.current.lookAt(pos.current.clone().add(vel));

    beam.current.visible = phase === 'work';
    if (phase === 'work') {
      const height = pos.current.y;
      beam.current.position.set(pos.current.x, height / 2, pos.current.z);
      beam.current.scale.set(1, height, 1);
      beam.current.material.opacity = (mission.type === 'restart' ? 0.2 : mission.type === 'work' ? 0.07 : 0.12) + 0.07 * Math.sin(state.clock.elapsedTime * (mission.type === 'search' ? 7 : 3.5));
    }
    if (route.current) {
      route.current.visible = phase === 'out' || phase === 'work';
      route.current.material.dashOffset -= delta * 0.8;
    }
  });

  return (
    <group ref={group}>
      <Line ref={route} points={routePoints} color={color} lineWidth={1.2} dashed dashSize={0.22} gapSize={0.28} transparent opacity={0.55} />
      <mesh ref={beam}>
        <cylinderGeometry args={[0.05, 0.45, 1, 20, 1, true]} />
        <meshBasicMaterial color={color} transparent opacity={0.15} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <group ref={craft} scale={selected ? 1.35 : 1.05}>
        <group
          onClick={(e) => (e.stopPropagation(), onSelect())}
          onPointerOver={() => (document.body.style.cursor = 'pointer')}
          onPointerOut={() => (document.body.style.cursor = '')}
        >
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.16, 0.62, 6]} />
            <meshStandardMaterial color="#D7DCE6" roughness={0.35} metalness={0.55} />
          </mesh>
          <mesh position={[0, 0, -0.1]}>
            <boxGeometry args={[0.72, 0.025, 0.2]} />
            <meshStandardMaterial color="#9AA3B4" roughness={0.5} metalness={0.4} />
          </mesh>
          <mesh position={[0, 0.07, 0.04]}>
            <sphereGeometry args={[0.07, 12, 12]} />
            <meshBasicMaterial color={color} />
          </mesh>
          <mesh position={[0, 0, -0.33]}>
            <sphereGeometry args={[0.085, 12, 12]} />
            <meshBasicMaterial color={color} />
          </mesh>
        </group>
        <Html position={[0, 0.55, 0]} center distanceFactor={20} zIndexRange={[30, 20]}>
          <button className={`shiptag${selected ? ' is-selected' : ''}`} style={{ '--c': color }} onClick={onSelect}>
            {mission.code}
          </button>
        </Html>
      </group>
    </group>
  );
}

export default function Scene({ layout, flights, selection, onSelectCity, onSelectHouse, onSelectMission, onClear, node }) {
  const ring = layout.ring;
  const receiving = flights.some((f) => f.target.kind === 'vault' && f.status === 'running');
  // Encuadre inicial un poco más arriba: abajo vive la torre de control.
  const focus = [0, 0, ring * 0.2];
  // En vertical (móvil) la cámara se aleja para que quepa el anillo entero a lo ancho.
  const aspect = typeof window === 'undefined' ? 1.6 : window.innerWidth / window.innerHeight;
  const far = aspect < 1 ? Math.min(2.8, 1.15 / aspect) : 1;
  // Un clic en una etiqueta HTML (nombre de ciudad, código de nave) no cuenta como clic en el vacío.
  const missed = (e) => e.target?.tagName === 'CANVAS' && onClear();
  return (
    <Canvas
      camera={{ position: [focus[0] + ring * 0.15 * far, ring * 1.85 * far, focus[2] + ring * 2.15 * far], fov: 40 }}
      gl={{ antialias: true, preserveDrawingBuffer: true }}
      dpr={[1, 2]}
      onPointerMissed={missed}
    >
      <color attach="background" args={[PALETTE.void]} />
      <fog attach="fog" args={[PALETTE.void, ring * 3 * far, ring * 6 * far]} />
      <ambientLight intensity={0.35} />
      <directionalLight position={[-10, 14, 6]} intensity={0.7} color="#AFC4FF" />
      <directionalLight position={[8, 6, -10]} intensity={0.25} color="#FFD9A8" />
      <Stars radius={90} depth={40} count={2200} factor={3.2} saturation={0} fade speed={0.4} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <circleGeometry args={[ring + 6, 96]} />
        <meshBasicMaterial color={PALETTE.ground} />
      </mesh>

      <Spaceport node={node} ring={ring} />
      <Vault vault={layout.vault} receiving={receiving} />
      {layout.cities.map((city) => (
        <Town
          key={city.id}
          city={city}
          selected={selection?.kind === 'city' && selection.id === city.id}
          selectedHouse={selection?.kind === 'city' ? selection.house : null}
          onSelectCity={() => onSelectCity(city.id)}
          onSelectHouse={(houseId) => onSelectHouse(city.id, houseId)}
        />
      ))}
      {flights.map((m) => (
        <Ship key={m.id} mission={m} layout={layout} selected={selection?.kind === 'mission' && selection.id === m.id} onSelect={() => onSelectMission(m)} />
      ))}

      <OrbitControls makeDefault enableDamping dampingFactor={0.08} maxPolarAngle={Math.PI / 2 - 0.08} minDistance={5} maxDistance={ring * 4 * far} target={focus} />
    </Canvas>
  );
}
