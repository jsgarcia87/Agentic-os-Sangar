import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, Line, OrbitControls, Stars } from '@react-three/drei';
import * as THREE from 'three';
import { missionTarget, poseFor } from '../layout.js';
import { conditionColor } from '../themes.js';
import { serverNow } from '../clock.js';
import { Stations, Traffic, Ufos } from './Life.jsx';

// ── Fachadas ────────────────────────────────────────────────────────────────
// Dos texturas compartidas: la máscara de ventanas (lo que brilla) y la fachada pintada (temas de día).
const textures = {};
function windowPattern(draw) {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 64;
  const g = c.getContext('2d');
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  draw(g, rnd);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function getTexture(kind) {
  if (textures[kind]) return textures[kind];
  textures[kind] = windowPattern((g, rnd) => {
    g.fillStyle = kind === 'mask' ? '#000' : '#FFFFFF';
    g.fillRect(0, 0, 32, 64);
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 3; col++) {
        const lit = rnd() < 0.62;
        if (kind === 'mask' && !lit) continue;
        g.fillStyle = kind === 'mask' ? `rgba(255,255,255,${0.55 + rnd() * 0.45})` : lit ? '#AFC0D2' : '#C9D5E1';
        g.fillRect(4 + col * 9, 3 + row * 8, 6, 4);
      }
    }
  });
  return textures[kind];
}

function House({ house, theme, selected, onSelect }) {
  const s = theme.scene;
  const body = useRef();
  const beacon = useRef();
  const [hover, setHover] = useState(false);
  const mood = house.condition === 'ok' && house.busy ? 'busy' : house.condition;
  const repeat = Math.max(1, Math.round(house.height / 0.55));
  const [mask, facade] = useMemo(() => {
    const m = getTexture('mask').clone();
    const f = getTexture('facade').clone();
    for (const t of [m, f]) {
      t.repeat.set(1, repeat);
      t.needsUpdate = true;
    }
    return [m, f];
  }, [repeat]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (body.current) {
      const flicker = mood === 'busy' ? 0.15 * Math.sin(t * 9 + house.position[0] * 3) : 0;
      body.current.material.emissiveIntensity = s.light[mood] + flicker + (hover || selected ? 0.2 : 0);
    }
    if (beacon.current) {
      const speed = mood === 'restarting' ? 8 : mood === 'down' ? 1.6 : 3;
      beacon.current.material.opacity = mood === 'busy' ? 0.95 : 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * speed));
    }
  });

  const [x, , z] = house.position;
  // Forma según la función: datos = silo, web = torre con antena, el resto = casa con tejado.
  const role = house.role ?? (house.height < 1.15 ? 'tool' : 'web');
  const h = role === 'tool' ? Math.min(house.height, 0.95) : house.height;
  const roofed = role === 'tool';
  const glow = mood === 'warn' || mood === 'restarting' ? theme.mission.restart : s.windowGlow;
  const top = role === 'data' ? h + 0.16 : roofed ? h + 0.42 : h + 0.48;

  return (
    <group position={[x, 0, z]}>
      <mesh
        ref={body}
        castShadow
        receiveShadow
        position={[0, h / 2, 0]}
        onClick={(e) => (e.stopPropagation(), onSelect())}
        onPointerOver={(e) => (e.stopPropagation(), setHover(true), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (setHover(false), (document.body.style.cursor = ''))}
      >
        {role === 'data' ? <cylinderGeometry args={[0.34, 0.36, h, 24]} /> : <boxGeometry args={[role === 'tool' ? 0.62 : 0.7, h, role === 'tool' ? 0.62 : 0.7]} />}
        <meshStandardMaterial
          color={house.condition === 'down' ? s.buildingDown : s.building}
          map={s.facade && house.condition !== 'down' ? facade : null}
          roughness={0.85}
          metalness={0.05}
          emissive={glow}
          emissiveMap={mask}
          emissiveIntensity={s.light[mood]}
        />
      </mesh>
      {role === 'data' && (
        <mesh castShadow position={[0, h, 0]}>
          <sphereGeometry args={[0.34, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={s.roof} roughness={0.7} />
        </mesh>
      )}
      {roofed && (
        <mesh castShadow position={[0, h + 0.17, 0]} rotation={[0, Math.PI / 4, 0]}>
          <coneGeometry args={[0.5, 0.34, 4]} />
          <meshStandardMaterial color={s.roof} roughness={0.9} />
        </mesh>
      )}
      {role === 'web' && (
        <mesh position={[0, h + 0.22, 0]}>
          <cylinderGeometry args={[0.014, 0.014, 0.44, 4]} />
          <meshBasicMaterial color={s.orbit} />
        </mesh>
      )}
      {mood !== 'ok' && (
        <mesh ref={beacon} position={[0, top, 0]}>
          <sphereGeometry args={[0.075, 12, 12]} />
          <meshBasicMaterial color={conditionColor(theme, house.condition, house.busy)} transparent />
        </mesh>
      )}
      {(hover || selected) && (
        <Html position={[0, h + 0.75, 0]} center zIndexRange={[20, 10]}>
          <div className="tag tag--house">
            <b>{house.name}</b> {house.state === 'running' ? `${Math.round(house.cpu)} %` : 'parada'}
          </div>
        </Html>
      )}
    </group>
  );
}

function Town({ city, theme, selected, selectedHouse, onSelectCity, onSelectHouse }) {
  const s = theme.scene;
  const ringColor = conditionColor(theme, city.condition, city.busy);
  return (
    <group>
      <group position={city.center}>
        <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} onClick={(e) => (e.stopPropagation(), onSelectCity())}>
          <circleGeometry args={[city.radius, 48]} />
          <meshStandardMaterial color={selected ? s.cityDiscSelected : s.cityDisc} roughness={1} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[city.radius - (selected ? 0.08 : 0.05), city.radius, 64]} />
          <meshBasicMaterial color={ringColor} />
        </mesh>
        <Html position={[0, 0, city.radius + 0.55]} center zIndexRange={[10, 0]}>
          <button className={`citytag${selected ? ' is-selected' : ''}`} onClick={onSelectCity}>
            <span className="citytag__name">{city.name}</span>
            <span className="citytag__meta">
              {city.houses.length} {city.houses.length === 1 ? 'casa' : 'casas'} · {Math.round(city.cpu)}&nbsp;%
            </span>
          </button>
        </Html>
      </group>
      {city.houses.map((h) => (
        <House key={h.id} house={h} theme={theme} selected={selectedHouse === h.id} onSelect={() => onSelectHouse(h.id)} />
      ))}
    </group>
  );
}

// ── Puerto espacial (el nodo de Proxmox) ───────────────────────────────────
function Spaceport({ node, ring, theme, selected, onSelect }) {
  const s = theme.scene;
  const dish = useRef();
  const sweep = useRef();
  useFrame((_, delta) => {
    if (dish.current) dish.current.rotation.y += delta * 0.9;
    if (sweep.current) sweep.current.rotation.z -= delta * 0.35;
  });
  const click = (e) => (e.stopPropagation(), onSelect());
  return (
    <group>
      <mesh ref={sweep} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
        <circleGeometry args={[ring + 4, 48, 0, 0.55]} />
        <meshBasicMaterial color={s.sweep} transparent opacity={s.sweepOpacity} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]}>
        <ringGeometry args={[ring - 0.02, ring + 0.02, 128]} />
        <meshBasicMaterial color={s.orbit} transparent opacity={0.7} />
      </mesh>
      <mesh castShadow receiveShadow position={[0, 0.15, 0]} onClick={click}>
        <cylinderGeometry args={[2.1, 2.3, 0.3, 6]} />
        <meshStandardMaterial color={selected ? s.cityDiscSelected : s.pad} roughness={0.75} metalness={0.15} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.31, 0]}>
        <ringGeometry args={[1.25, 1.33, 6]} />
        <meshBasicMaterial color={s.padRing} transparent opacity={0.5} />
      </mesh>
      <mesh castShadow position={[0, 1.1, 0]} onClick={click}>
        <cylinderGeometry args={[0.16, 0.28, 1.6, 8]} />
        <meshStandardMaterial color={s.tower} roughness={0.6} />
      </mesh>
      <group ref={dish} position={[0, 2.0, 0]}>
        <mesh castShadow rotation={[0.6, 0, 0]}>
          <sphereGeometry args={[0.42, 20, 10, 0, Math.PI * 2, 0, Math.PI / 3]} />
          <meshStandardMaterial color={s.dish} side={THREE.DoubleSide} roughness={0.4} metalness={0.4} />
        </mesh>
      </group>
      <Html position={[0, 2.8, 0]} center zIndexRange={[10, 0]}>
        <button className={`tag tag--port${selected ? ' is-selected' : ''}`} onClick={onSelect}>
          <b>{node?.name ?? 'puerto'}</b>
          {node ? ` · ${Math.round(node.cpu)} % CPU` : ' · sin Proxmox'}
        </button>
      </Html>
    </group>
  );
}

// ── Bóveda (almacenamiento de copias) ──────────────────────────────────────
function Vault({ vault, receiving, theme, selected, onSelect }) {
  const s = theme.scene;
  const glow = useRef();
  const fill = vault.total ? vault.used / vault.total : 0;
  useFrame((state) => {
    if (glow.current) glow.current.material.opacity = receiving ? 0.55 + 0.35 * Math.sin(state.clock.elapsedTime * 4) : selected ? 0.9 : 0.35;
  });
  const [x, , z] = vault.position;
  const click = (e) => (e.stopPropagation(), onSelect());
  return (
    <group position={[x, 0, z]}>
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} onClick={click}>
        <circleGeometry args={[1.7, 48]} />
        <meshStandardMaterial color={selected ? s.cityDiscSelected : s.vaultDisc} roughness={1} />
      </mesh>
      <mesh ref={glow} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[1.62, 1.7, 64]} />
        <meshBasicMaterial color={theme.mission.backup} transparent opacity={0.35} />
      </mesh>
      <mesh castShadow receiveShadow position={[0, 0.35, 0]} onClick={click}>
        <cylinderGeometry args={[1.05, 1.15, 0.7, 24]} />
        <meshStandardMaterial color={s.vaultBody} roughness={0.8} />
      </mesh>
      <mesh castShadow position={[0, 0.7, 0]} onClick={click}>
        <sphereGeometry args={[1.05, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={s.vaultDome} roughness={0.55} metalness={0.2} />
      </mesh>
      {/* Indicador de ocupación: el anillo sube con el disco lleno */}
      <mesh position={[0, 0.05 + fill * 0.62, 0]}>
        <torusGeometry args={[1.12, 0.04, 8, 48]} />
        <meshBasicMaterial color={theme.mission.backup} />
      </mesh>
      <Html position={[0, 0, 2.2]} center zIndexRange={[10, 0]}>
        <button className={`citytag citytag--vault${selected ? ' is-selected' : ''}`} onClick={onSelect}>
          <span className="citytag__name">{vault.id}</span>
          <span className="citytag__meta">{vault.total ? `${Math.round(fill * 100)} % ocupado` : 'sin datos'}</span>
        </button>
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

function Ship({ mission, layout, theme, selected, onSelect }) {
  const color = theme.mission[mission.type] ?? theme.mission.work;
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
      beam.current.material.opacity = (mission.type === 'restart' ? 0.22 : mission.type === 'work' ? 0.1 : 0.15) + 0.07 * Math.sin(state.clock.elapsedTime * (mission.type === 'search' ? 7 : 3.5));
    }
    if (route.current) {
      route.current.visible = phase === 'out' || phase === 'work';
      route.current.material.dashOffset -= delta * 0.8;
    }
  });

  return (
    <group ref={group}>
      <Line ref={route} points={routePoints} color={color} lineWidth={1.4} dashed dashSize={0.22} gapSize={0.28} transparent opacity={0.75} />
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
          <mesh castShadow rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.16, 0.62, 6]} />
            <meshStandardMaterial color={theme.scene.hull} roughness={0.35} metalness={0.45} />
          </mesh>
          <mesh castShadow position={[0, 0, -0.1]}>
            <boxGeometry args={[0.72, 0.025, 0.2]} />
            <meshStandardMaterial color={theme.scene.wing} roughness={0.5} metalness={0.3} />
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
        <Html position={[0, 0.55, 0]} center zIndexRange={[30, 20]}>
          <button className={`shiptag${selected ? ' is-selected' : ''}`} style={{ '--c': `var(--${mission.type})` }} onClick={onSelect}>
            {mission.code}
          </button>
        </Html>
      </group>
    </group>
  );
}

// ── Cámara ─────────────────────────────────────────────────────────────────
// Vuela al encuadre pedido en ~1 s; si el usuario arrastra a mitad, el vuelo se cancela.
function CameraRig({ pose, poseKey }) {
  const { camera, controls } = useThree();
  const anim = useRef(null);
  const first = useRef(true);

  useEffect(() => {
    if (!controls) return;
    const stop = () => (anim.current = null);
    controls.addEventListener('start', stop);
    return () => controls.removeEventListener('start', stop);
  }, [controls]);

  useEffect(() => {
    if (!controls || !pose) return;
    const toP = new THREE.Vector3(...pose.position);
    const toT = new THREE.Vector3(...pose.target);
    if (first.current) {
      first.current = false;
      camera.position.copy(toP);
      controls.target.copy(toT);
      controls.update();
      return;
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    anim.current = { t: reduced ? 1 : 0, fromP: camera.position.clone(), fromT: controls.target.clone(), toP, toT };
  }, [poseKey, controls]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((_, delta) => {
    const a = anim.current;
    if (!a || !controls) return;
    a.t = Math.min(1, a.t + delta / 1.1);
    const e = ease(a.t);
    camera.position.lerpVectors(a.fromP, a.toP, e);
    controls.target.lerpVectors(a.fromT, a.toT, e);
    controls.update();
    if (a.t >= 1) anim.current = null;
  });
  return null;
}

export default function Scene({ layout, theme, flights, node, agents = [], selection, focus, onSelectCity, onSelectHouse, onSelectMission, onSelectPort, onSelectVault, onSelectAgent, onSelectStation, onClear }) {
  const s = theme.scene;
  const ring = layout.ring;
  const receiving = flights.some((f) => f.target.kind === 'vault' && f.status === 'running');
  const copying = receiving || flights.some((f) => f.type === 'snapshot' && f.status === 'running');

  // En vertical (móvil) la cámara se aleja para que quepa el anillo entero a lo ancho.
  const aspect = typeof window === 'undefined' ? 1.6 : window.innerWidth / window.innerHeight;
  const far = aspect < 1 ? Math.min(2.8, 1.15 / aspect) : 1;
  const wide = typeof window !== 'undefined' && window.innerWidth > 900;
  const overview = !focus || focus.kind === 'overview';
  const pose = poseFor(focus, layout, { far: overview ? far : Math.max(1, far * 0.8), shift: wide && !overview ? 1.7 : 0 });
  const poseKey = `${focus?.kind ?? 'overview'}:${focus?.id ?? ''}:${Math.round(ring)}`;

  // Un clic en una etiqueta HTML (nombre de ciudad, código de nave) no cuenta como clic en el vacío.
  const missed = (e) => e.target?.tagName === 'CANVAS' && onClear();
  const sel = (kind, id) => selection?.kind === kind && (id === undefined || selection.id === id);

  return (
    <Canvas
      camera={{ position: pose.position, fov: 40 }}
      shadows={s.shadows}
      gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}
      dpr={[1, 2]}
      onPointerMissed={missed}
    >
      <fog attach="fog" args={[s.fog, ring * s.fogNear * far, ring * s.fogFar * far]} />
      <ambientLight intensity={s.ambient} />
      <hemisphereLight args={s.hemi} />
      <directionalLight
        position={s.sun[2]}
        intensity={s.sun[1]}
        color={s.sun[0]}
        castShadow={s.shadows}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-ring - 4}
        shadow-camera-right={ring + 4}
        shadow-camera-top={ring + 4}
        shadow-camera-bottom={-ring - 4}
        shadow-camera-far={80}
        shadow-bias={-0.0004}
      />
      <directionalLight position={s.fill[2]} intensity={s.fill[1]} color={s.fill[0]} />
      {s.stars > 0 && <Stars radius={90} depth={40} count={s.stars} factor={3.2} saturation={0} fade speed={0.4} />}
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <circleGeometry args={[ring + 6, 96]} />
        <meshStandardMaterial color={s.ground} roughness={1} />
      </mesh>

      <Spaceport node={node} ring={ring} theme={theme} selected={sel('port')} onSelect={onSelectPort} />
      <Vault vault={layout.vault} receiving={receiving} theme={theme} selected={sel('vault')} onSelect={onSelectVault} />
      {layout.cities.map((city) => (
        <Town
          key={city.id}
          city={city}
          theme={theme}
          selected={sel('city', city.id)}
          selectedHouse={sel('city', city.id) ? selection.house : null}
          onSelectCity={() => onSelectCity(city.id)}
          onSelectHouse={(houseId) => onSelectHouse(city.id, houseId)}
        />
      ))}
      <Traffic layout={layout} theme={theme} copying={copying} />
      <Stations layout={layout} theme={theme} focusId={focus?.kind === 'station' ? focus.id : null} onSelect={onSelectStation} />
      <Ufos agents={agents} layout={layout} theme={theme} selectedId={selection?.kind === 'agent' ? selection.id : null} onSelect={onSelectAgent} />
      {flights.map((m) => (
        <Ship key={m.id} mission={m} layout={layout} theme={theme} selected={sel('mission', m.id)} onSelect={() => onSelectMission(m)} />
      ))}

      <OrbitControls makeDefault enableDamping dampingFactor={0.08} maxPolarAngle={Math.PI / 2 - 0.08} minDistance={4} maxDistance={ring * 4 * far} />
      <CameraRig pose={pose} poseKey={poseKey} />
    </Canvas>
  );
}
