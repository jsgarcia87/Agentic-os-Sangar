import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, Line, OrbitControls, Stars } from '@react-three/drei';
import * as THREE from 'three';
import { Building, GridGround, Ufo } from './UfoSystemView.jsx';

// Escena 3D del Agentic OS: cada proyecto es una ciudad con una casa por área (Diseño, Código…),
// los agentes son OVNIs y el tablón de reservas se ve como anillos y líneas de comunicación.

const FALLBACK_COLOR = '#9CA3AF';
const WORK_BEAM = '#F5A524'; // haz ámbar: el OVNI está escribiendo código, no solo inspeccionando
const RING_RADIUS = 9.5; // ciudades alrededor del hangar
const CITY_RADIUS = 2.6; // tamaño de cada ciudad
const HOUSE_RING = 1.45; // casas alrededor de la plaza de la ciudad
const HOUSE_HEIGHT = { code: 1.9, data: 1.7, design: 1.5, ux: 1.35, content: 1.1, config: 0.85 };

// Posiciones de ciudades y casas a partir de los proyectos y sus áreas.
export function useCityLayout(projects) {
  return useMemo(() => {
    const cities = projects.map((p, i) => {
      const angle = (i / projects.length) * Math.PI * 2 - Math.PI / 2;
      const center = [Math.cos(angle) * RING_RADIUS, 0, Math.sin(angle) * RING_RADIUS];
      const color = p.color ?? FALLBACK_COLOR;
      const areas = p.areas?.length ? p.areas : [{ id: 'all', label: 'Todo el proyecto', icon: '🏠', paths: ['.'] }];
      const houses = areas.map((a, j) => {
        const t = (j / areas.length) * Math.PI * 2 + angle;
        const h = HOUSE_HEIGHT[a.id] ?? 1.3;
        return {
          ...a,
          key: `${p.id}/${a.id}`,
          project: p.id,
          name: `${a.icon} ${a.label}`,
          color,
          position: [center[0] + Math.cos(t) * HOUSE_RING, 0, center[2] + Math.sin(t) * HOUSE_RING],
          size: [0.78, h, 0.78],
        };
      });
      // La plaza: a donde va un OVNI que trabaja en el proyecto sin casa concreta.
      const plaza = { id: `${p.id}/plaza`, position: center, size: [0.6, 0.4, 0.6], color };
      return { ...p, color, center, houses, plaza };
    });
    const houseMap = Object.fromEntries(cities.flatMap((c) => c.houses.map((h) => [h.key, h])));
    const cityMap = Object.fromEntries(cities.map((c) => [c.id, c]));
    return { cities, houseMap, cityMap };
  }, [projects]);
}

function Hangar() {
  return (
    <group>
      <mesh position={[0, 0.15, 0]}>
        <cylinderGeometry args={[1.6, 1.8, 0.3, 32]} />
        <meshStandardMaterial color="#161922" roughness={0.5} metalness={0.7} />
      </mesh>
      <mesh position={[0, 0.31, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.2, 1.4, 32]} />
        <meshBasicMaterial color="#4FD1AE" transparent opacity={0.35} />
      </mesh>
      <Html position={[0, 0.9, 0]} center distanceFactor={15} zIndexRange={[5, 0]}>
        <div className="text-[10px] font-bold tracking-wider uppercase text-ink-faint whitespace-nowrap pointer-events-none">Hangar</div>
      </Html>
    </group>
  );
}

// Suelo de la ciudad: disco tenue del color del proyecto con su nombre.
function CityGround({ city, selected, onSelect }) {
  return (
    <group position={city.center}>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.015, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <circleGeometry args={[CITY_RADIUS, 48]} />
        <meshBasicMaterial color={city.color} transparent opacity={selected ? 0.12 : 0.05} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[CITY_RADIUS - 0.05, CITY_RADIUS, 64]} />
        <meshBasicMaterial color={city.color} transparent opacity={selected ? 0.8 : 0.35} />
      </mesh>
      <Html position={[0, 0.05, CITY_RADIUS + 0.35]} center distanceFactor={18} zIndexRange={[5, 0]}>
        <div className="text-[11px] font-bold text-ink whitespace-nowrap pointer-events-none drop-shadow">{city.name}</div>
      </Html>
    </group>
  );
}

// Icono flotante sobre cada casa (el nombre completo sale al pasar el ratón, en Building).
function HouseIcon({ house }) {
  return (
    <Html position={[house.position[0], house.size[1] + 0.35, house.position[2]]} center distanceFactor={16} zIndexRange={[5, 0]}>
      <div className="text-[13px] pointer-events-none select-none">{house.icon}</div>
    </Html>
  );
}

// Anillo pulsante: casa reservada en el tablón (color del agente que la tiene).
function LockRing({ house, color, waiting }) {
  const ref = useRef();
  useFrame((state) => {
    if (ref.current) ref.current.material.opacity = 0.45 + Math.sin(state.clock.getElapsedTime() * (waiting ? 6 : 3)) * 0.25;
  });
  return (
    <mesh ref={ref} position={[house.position[0], 0.03, house.position[2]]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.62, 0.78, 32]} />
      <meshBasicMaterial color={color} transparent opacity={0.6} side={THREE.DoubleSide} />
    </mesh>
  );
}

// Línea de comunicación entre dos puntos, con trazos que avanzan.
function CommsLink({ from, to, color, dashed = true, width = 1.5, speed = 1 }) {
  const ref = useRef();
  useFrame((_, delta) => {
    if (ref.current?.material) ref.current.material.dashOffset -= delta * speed;
  });
  const mid = [(from[0] + to[0]) / 2, Math.max(from[1], to[1]) + 1.2, (from[2] + to[2]) / 2];
  const points = useMemo(() => new THREE.QuadraticBezierCurve3(new THREE.Vector3(...from), new THREE.Vector3(...mid), new THREE.Vector3(...to)).getPoints(24), [from, mid, to]);
  return <Line ref={ref} points={points} color={color} lineWidth={width} dashed={dashed} dashSize={0.25} gapSize={0.18} transparent opacity={0.85} />;
}

export default function CityScene({ layout, agents, locks, selection, onSelectCity, onSelectHouse, onSelectAgent }) {
  const { cities, houseMap, cityMap } = layout;
  const agentColor = (id) => agents.find((a) => a.id === id)?.color ?? FALLBACK_COLOR;

  // Dónde está cada OVNI: casa (si trabaja en una), plaza de la ciudad o su hueco del hangar.
  const targets = agents.map((agent, i) => {
    if (agent.status === 'working') {
      const house = houseMap[`${agent.project}/${agent.area}`];
      if (house) return { agent, building: house, active: true, altitude: house.size[1] + 1.35 };
      const city = cityMap[agent.project];
      if (city) return { agent, building: city.plaza, active: true, altitude: 2.2 };
    }
    const angle = (i / Math.max(agents.length, 1)) * Math.PI * 2;
    return { agent, building: { id: 'hangar', position: [Math.cos(angle) * 0.9, 0, Math.sin(angle) * 0.9], size: [1, 0.3, 1] }, active: false, altitude: 1.6 };
  });
  const ufoPos = (t) => [t.building.position[0], t.altitude, t.building.position[2]];

  // Líneas: naves que trabajan en la misma ciudad se coordinan por el tablón (cian tenue);
  // una nave esperando turno apunta en ámbar a la casa reservada por la otra.
  const links = [];
  const busy = targets.filter((t) => t.active);
  for (let a = 0; a < busy.length; a++) {
    for (let b = a + 1; b < busy.length; b++) {
      if (busy[a].agent.project === busy[b].agent.project) {
        links.push({ key: `${busy[a].agent.id}-${busy[b].agent.id}`, from: ufoPos(busy[a]), to: ufoPos(busy[b]), color: '#7DD3FC', width: 1.2, speed: 0.6 });
      }
    }
  }
  for (const t of busy) {
    const w = t.agent.waitingOn;
    if (!w) continue;
    const lock = locks.find((l) => l.agent === w.agent && l.project === t.agent.project);
    const house = lock && houseMap[`${lock.project}/${lock.area}`];
    const holder = targets.find((x) => x.agent.id === w.agent);
    const to = house ? [house.position[0], house.size[1] + 0.2, house.position[2]] : holder && ufoPos(holder);
    if (to) links.push({ key: `wait-${t.agent.id}`, from: ufoPos(t), to, color: WORK_BEAM, width: 2.2, speed: 2 });
  }

  // preserveDrawingBuffer (en <Canvas>): conserva el fotograma para que las capturas no salgan en negro.
  const waitingHolders = new Set(busy.filter((t) => t.agent.waitingOn).map((t) => t.agent.waitingOn.agent));

  return (
    <Canvas camera={{ position: [15, 15, 19], fov: 42 }} gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}>
      <color attach="background" args={['#080A0F']} />
      <fog attach="fog" args={['#080A0F', 28, 60]} />
      <ambientLight intensity={0.55} />
      <directionalLight position={[12, 16, 12]} intensity={1.2} color="#FFFFFF" />
      <directionalLight position={[-10, 5, -10]} intensity={0.4} color="#38BDF8" />
      <Stars radius={70} depth={40} count={1800} factor={4} saturation={0.8} fade speed={1} />
      <GridGround />
      <Hangar />

      {cities.map((city) => (
        <group key={city.id}>
          <CityGround city={city} selected={selection?.project === city.id && !selection?.area} onSelect={() => onSelectCity(city.id)} />
          {city.houses.map((house) => (
            <group key={house.key}>
              <Building data={house} selected={selection?.project === city.id && selection?.area === house.id} onSelect={() => onSelectHouse(city.id, house.id)} />
              <HouseIcon house={house} />
            </group>
          ))}
        </group>
      ))}

      {locks.map((l) => {
        const house = houseMap[`${l.project}/${l.area}`];
        return house ? <LockRing key={l.missionId} house={house} color={agentColor(l.agent)} waiting={waitingHolders.has(l.agent)} /> : null;
      })}

      {links.map(({ key, ...link }) => (
        <CommsLink key={key} {...link} />
      ))}

      {targets.map((t, i) => (
        <Ufo
          key={t.agent.id}
          building={t.building}
          color={t.agent.color ?? FALLBACK_COLOR}
          active={t.active && !t.agent.waitingOn}
          altitude={t.altitude}
          speed={0.8 + i * 0.15}
          orbitOffset={i * 2.2}
          label={t.agent.waitingOn ? `${t.agent.id} · esperando` : t.agent.id}
          beamColor={t.agent.mode === 'work' ? WORK_BEAM : undefined}
          selected={selection?.agent === t.agent.id}
          onSelect={() => onSelectAgent(t.agent.id)}
        />
      ))}

      <OrbitControls enablePan enableZoom enableRotate maxPolarAngle={Math.PI / 2 - 0.05} minDistance={6} maxDistance={48} target={[0, 1, 0]} />
    </Canvas>
  );
}
