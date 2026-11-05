import React, { useRef, useState, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Stars, Html, Float } from '@react-three/drei';
import * as THREE from 'three';

// Mapeo de categorías y colores según los tokens del sistema y tailwind.config.js
const CATEGORY_META = {
  trigger: {
    color: '#4FD1AE', // verde teal trigger
    size: [1.6, 3.2, 1.6],
    label: 'Disparador',
  },
  logic: {
    color: '#E8B355', // ámbar logic
    size: [1.7, 2.8, 1.7],
    label: 'Lógica IF',
  },
  action: {
    color: '#6C9BFF', // azul cian action
    size: [1.5, 3.5, 1.5],
    label: 'Acción',
  },
  data: {
    color: '#D1957D', // terracota data
    size: [1.8, 4.0, 1.8],
    label: 'Datos',
  },
  ai: {
    color: '#EC4899', // magenta IA (Brand Kit / Generativo)
    size: [1.8, 4.4, 1.8],
    label: 'IA · Brand Kit',
  },
};

// Torres de infraestructura por defecto si el workflow está vacío
const DEFAULT_BUILDINGS = [
  {
    id: 'taskoria',
    name: 'TaSkoria Core',
    type: 'data',
    color: '#E05A33',
    position: [0, 0, 0],
    size: [1.8, 4.2, 1.8],
    description: 'Motor central de tareas y orquestación de datos de Sangar Studio.',
    fields: { role: 'Orquestador Core', status: 'Activo' },
  },
  {
    id: 'notion',
    name: 'Notion Workspace',
    type: 'data',
    color: '#E4E4E7',
    position: [-4.2, 0, -2.5],
    size: [1.5, 3.2, 1.5],
    description: 'Base de conocimiento e historial de rendimiento editorial.',
    fields: { database: 'Editorial 2026', sync: 'Realtime' },
  },
  {
    id: 'linkedin',
    name: 'LinkedIn Publishing',
    type: 'action',
    color: '#6C9BFF',
    position: [4.0, 0, -2.0],
    size: [1.6, 3.6, 1.6],
    description: 'Destino de publicación social autónoma con Brand Kit Sangar.',
    fields: { account: 'Sangar Studio', mode: 'Autónomo' },
  },
  {
    id: 'wordpress',
    name: 'Blog WordPress',
    type: 'trigger',
    color: '#4FD1AE',
    position: [3.2, 0, 3.2],
    size: [1.4, 2.8, 1.4],
    description: 'Fuente editorial original (Trigger: Nuevo artículo publicado).',
    fields: { webhook: '/wp-json/webhook', ssl: 'Enabled' },
  },
  {
    id: 'slack',
    name: 'Slack Alerts',
    type: 'action',
    color: '#A855F7',
    position: [-3.5, 0, 3.0],
    size: [1.5, 2.4, 1.5],
    description: 'Canal de notificaciones rápidas y aprobación humana en móvil.',
    fields: { channel: '#leads-nuevos', notify: 'Instant' },
  },
];

// Componente de Edificio low-poly interactivo para cada Nodo
export function Building({ data, selected, onSelect }) {
  const meshRef = useRef();
  const [hovered, setHovered] = useState(false);

  const [w, h, d] = data.size;
  const yPos = h / 2;

  useFrame((state, delta) => {
    if (meshRef.current) {
      const mat = meshRef.current.material;
      if (mat) {
        const targetEmissive = selected || hovered ? 0.55 : 0.15;
        mat.emissiveIntensity = THREE.MathUtils.lerp(mat.emissiveIntensity, targetEmissive, delta * 8);
      }
    }
  });

  return (
    <group position={[data.position[0], 0, data.position[2]]}>
      {/* Cuerpo principal de la torre */}
      <mesh
        ref={meshRef}
        position={[0, yPos, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(data);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial
          color="#161922"
          emissive={data.color}
          emissiveIntensity={0.15}
          roughness={0.4}
          metalness={0.7}
        />
      </mesh>

      {/* Grid de aristas lumínicas alrededor del edificio */}
      <mesh position={[0, yPos, 0]}>
        <boxGeometry args={[w + 0.03, h - 0.08, d + 0.03]} />
        <meshBasicMaterial color={data.color} wireframe transparent opacity={selected ? 0.9 : 0.3} />
      </mesh>

      {/* Aro resplandeciente en la base del suelo */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[Math.max(w, d) * 0.7, Math.max(w, d) * 0.95, 32]} />
        <meshBasicMaterial color={data.color} transparent opacity={selected ? 0.6 : 0.3} side={THREE.DoubleSide} />
      </mesh>

      {/* Etiqueta 3D flotante sobre la torre */}
      {(hovered || selected) && (
        <Html position={[0, h + 0.6, 0]} center distanceFactor={15} zIndexRange={[5, 0]}>
          <div className="bg-panel/95 backdrop-blur-md border border-line rounded-lg px-3 py-1.5 text-xs font-semibold text-ink shadow-2xl whitespace-nowrap pointer-events-none flex items-center gap-2">
            <span className="w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: data.color }} />
            <span>{data.name}</span>
          </div>
        </Html>
      )}
    </group>
  );
}

// Conducto de datos físico en el suelo (conectando edificios según los 'edges' del workflow)
function DataConduit({ source, target, color }) {
  const points = useMemo(() => {
    // Elevamos ligeramente sobre el suelo en Y=0.06 para que no interfiera con el grid
    return [
      new THREE.Vector3(source[0], 0.06, source[2]),
      new THREE.Vector3(target[0], 0.06, target[2]),
    ];
  }, [source, target]);

  const lineGeometry = useMemo(() => {
    return new THREE.BufferGeometry().setFromPoints(points);
  }, [points]);

  const photonRef = useRef();

  // Partícula fotónica viajando desde el origen al destino por la fibra
  useFrame((state, delta) => {
    if (photonRef.current) {
      const t = (state.clock.getElapsedTime() * 0.7) % 1;
      photonRef.current.position.lerpVectors(points[0], points[1], t);
    }
  });

  return (
    <group>
      {/* Línea de fibra óptica resplandeciente */}
      <line geometry={lineGeometry}>
        <lineBasicMaterial color={color} transparent opacity={0.65} linewidth={2} />
      </line>

      {/* Fotón de datos animado recorriendo la conexión */}
      <mesh ref={photonRef} position={[source[0], 0.06, source[2]]}>
        <sphereGeometry args={[0.12, 12, 12]} />
        <meshBasicMaterial color={color} />
      </mesh>
    </group>
  );
}

// Partículas de datos ascendiendo en el haz de absorción
function AbsorptionParticles({ targetBuilding, color }) {
  const count = 16;
  const particles = useMemo(() => {
    return Array.from({ length: count }).map(() => ({
      y: Math.random() * targetBuilding.size[1],
      speed: 1.3 + Math.random() * 1.5,
      radius: 0.15 + Math.random() * 0.35,
      angle: Math.random() * Math.PI * 2,
    }));
  }, [targetBuilding, count]);

  const itemsRef = useRef([]);

  useFrame((state, delta) => {
    const maxHeight = 4.8;
    itemsRef.current.forEach((mesh, idx) => {
      if (!mesh) return;
      const p = particles[idx];
      p.y += p.speed * delta;
      if (p.y > maxHeight) {
        p.y = 0.2;
      }
      p.angle += delta * 2;
      mesh.position.x = Math.cos(p.angle) * p.radius;
      mesh.position.z = Math.sin(p.angle) * p.radius;
      mesh.position.y = p.y;
      const mat = mesh.material;
      if (mat) {
        const progress = p.y / maxHeight;
        mat.opacity = Math.sin(progress * Math.PI) * 0.9;
      }
    });
  });

  return (
    <group position={[targetBuilding.position[0], 0, targetBuilding.position[2]]}>
      {particles.map((_, i) => (
        <mesh key={i} ref={(el) => (itemsRef.current[i] = el)} position={[0, 0, 0]}>
          <sphereGeometry args={[0.06, 8, 8]} />
          <meshBasicMaterial color={color} transparent opacity={0.8} />
        </mesh>
      ))}
    </group>
  );
}

// Nave OVNI que orbita la torre y activa la absorción en tiempo real.
// `color` pinta la nave (por defecto, el color del edificio); con `active` en false
// no hay haz ni partículas (p. ej. un agente aparcado en el hangar del Agentic OS).
// Con `onSelect` la nave es clicable; `label` pinta su nombre encima y `selected` la resalta.
export function Ufo({
  building,
  speed = 1,
  orbitOffset = 0,
  color = building.color,
  active = true,
  altitude = 5.2,
  onSelect,
  label,
  selected = false,
  beamColor = color, // color del haz y las partículas (p. ej. ámbar en misiones de trabajo)
}) {
  const [hovered, setHovered] = useState(false);
  const groupRef = useRef();
  const ringRef = useRef();
  const beamRef = useRef();

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime() * speed + orbitOffset;

    if (groupRef.current) {
      const targetX = building.position[0] + Math.sin(t * 0.8) * 0.45;
      const targetZ = building.position[2] + Math.cos(t * 0.6) * 0.45;
      const targetY = altitude + Math.sin(t * 1.8) * 0.25;

      groupRef.current.position.x = THREE.MathUtils.lerp(groupRef.current.position.x, targetX, delta * 3);
      groupRef.current.position.y = THREE.MathUtils.lerp(groupRef.current.position.y, targetY, delta * 3);
      groupRef.current.position.z = THREE.MathUtils.lerp(groupRef.current.position.z, targetZ, delta * 3);

      groupRef.current.rotation.z = Math.sin(t * 0.8) * 0.08;
      groupRef.current.rotation.x = Math.cos(t * 0.6) * 0.08;
    }

    if (ringRef.current) {
      ringRef.current.rotation.y += delta * 4;
    }

    if (beamRef.current) {
      beamRef.current.material.opacity = 0.18 + Math.sin(t * 4) * 0.05;
    }
  });

  return (
    <group>
      {active && <AbsorptionParticles targetBuilding={building} color={beamColor} />}

      <group
        ref={groupRef}
        position={[building.position[0], altitude, building.position[2]]}
        scale={selected || hovered ? 1.25 : 1}
        onClick={
          onSelect &&
          ((e) => {
            e.stopPropagation();
            onSelect();
          })
        }
        onPointerOver={onSelect && ((e) => (e.stopPropagation(), setHovered(true), (document.body.style.cursor = 'pointer')))}
        onPointerOut={onSelect && (() => (setHovered(false), (document.body.style.cursor = '')))}
      >
        {label && (
          <Html position={[0, 1.1, 0]} center distanceFactor={14} zIndexRange={[5, 0]}>
            <div
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap pointer-events-none border ${
                selected ? 'bg-panel text-ink' : 'bg-panel/80 text-ink-dim'
              }`}
              style={{ borderColor: selected ? color : 'transparent' }}
            >
              {selected ? '◉ ' : ''}
              {label}
            </div>
          </Html>
        )}
        <Float speed={2} rotationIntensity={0.2} floatIntensity={0.3}>
          {/* Cúpula superior */}
          <mesh position={[0, 0.22, 0]}>
            <sphereGeometry args={[0.45, 24, 24, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial
              color="#0f172a"
              emissive={color}
              emissiveIntensity={0.65}
              roughness={0.1}
              metalness={0.9}
              transparent
              opacity={0.85}
            />
          </mesh>

          {/* Disco metálico */}
          <mesh position={[0, 0, 0]}>
            <cylinderGeometry args={[0.3, 1.15, 0.18, 32]} />
            <meshStandardMaterial color="#2a2e3d" roughness={0.3} metalness={0.85} />
          </mesh>

          {/* Anillo de luces */}
          <mesh ref={ringRef} position={[0, -0.05, 0]}>
            <torusGeometry args={[1.05, 0.04, 8, 24]} />
            <meshBasicMaterial color={color} />
          </mesh>

          {/* Base inferior */}
          <mesh position={[0, -0.12, 0]}>
            <cylinderGeometry args={[0.5, 0.2, 0.12, 24]} />
            <meshBasicMaterial color={color} />
          </mesh>

          {/* Haz cónico de absorción */}
          <mesh ref={beamRef} visible={active} position={[0, -2.5, 0]} rotation={[Math.PI, 0, 0]}>
            <coneGeometry args={[1.35, 5.0, 32, 1, true]} />
            <meshBasicMaterial
              color={beamColor}
              transparent
              opacity={0.2}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              side={THREE.DoubleSide}
            />
          </mesh>
        </Float>
      </group>
    </group>
  );
}

// Suelo de cuadrícula cósmica
export function GridGround() {
  return (
    <group>
      <gridHelper args={[40, 40, '#282D38', '#181B26']} position={[0, -0.01, 0]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <circleGeometry args={[13, 64]} />
        <meshStandardMaterial color="#0C0E14" roughness={0.9} metalness={0.1} />
      </mesh>
    </group>
  );
}

export default function UfoSystemView({ nodes = [], edges = [], onSelectNode }) {
  // 1. Mapeo dinámico: transformamos los nodos de React Flow en Torres 3D en la ciudad
  const buildings = useMemo(() => {
    if (!nodes || nodes.length === 0) {
      return DEFAULT_BUILDINGS;
    }

    // Calculamos el centroide 2D en React Flow para centrar las torres en 3D
    const meanX = nodes.reduce((acc, n) => acc + (n.position?.x || 0), 0) / nodes.length;
    const meanY = nodes.reduce((acc, n) => acc + (n.position?.y || 0), 0) / nodes.length;

    return nodes.map((node, index) => {
      // Determinamos categoría por prefijo o convención
      let cat = 'data';
      if (node.type?.includes('Trigger')) cat = 'trigger';
      else if (node.type?.includes('Condition')) cat = 'logic';
      else if (node.type?.includes('Request') || node.type?.includes('Action')) cat = 'action';

      const meta = CATEGORY_META[cat] || CATEGORY_META.data;

      // Escalamos y posicionamos en la cuadrícula 3D (X e Z)
      const posX = ((node.position?.x || 0) - meanX) * 0.028;
      const posZ = ((node.position?.y || 0) - meanY) * 0.028;

      return {
        id: node.id,
        name: node.data?.label || node.type || `Nodo ${index + 1}`,
        type: cat,
        color: meta.color,
        size: meta.size,
        position: [posX, 0, posZ],
        description: `Nodo configurado en el workflow activo (${meta.label}).`,
        fields: node.data?.fields || {},
        originalNode: node,
      };
    });
  }, [nodes]);

  const [selectedBuilding, setSelectedBuilding] = useState(() => buildings[0] || null);

  // Mantenemos sincronizada la selección con el primer edificio disponible al cambiar de workflow
  React.useEffect(() => {
    if (buildings.length > 0 && (!selectedBuilding || !buildings.find((b) => b.id === selectedBuilding.id))) {
      setSelectedBuilding(buildings[0]);
    }
  }, [buildings, selectedBuilding]);

  // Mapa rápido para conectar conductos de datos según los 'edges'
  const buildingMap = useMemo(() => {
    return Object.fromEntries(buildings.map((b) => [b.id, b]));
  }, [buildings]);

  // Selección al hacer click en el mundo 3D o en la lista
  const handleSelectBuilding = (b) => {
    setSelectedBuilding(b);
    if (b.originalNode && onSelectNode) {
      onSelectNode(b.originalNode);
    }
  };

  // OVNIs patrullando: si hay pocos edificios, asignamos 1 por edificio; si hay más, los primeros 3
  const activeUfos = useMemo(() => {
    if (buildings.length <= 3) return buildings;
    return buildings.slice(0, 3);
  }, [buildings]);

  return (
    <div className="flex-1 w-full h-full relative bg-[#0B0D13] overflow-hidden select-none">
      {/* Lienzo 3D */}
      <Canvas camera={{ position: [9, 8, 11], fov: 42 }} gl={{ antialias: true, alpha: false }}>
        <color attach="background" args={['#080A0F']} />
        <fog attach="fog" args={['#080A0F', 18, 38]} />

        {/* Iluminación global */}
        <ambientLight intensity={0.5} />
        <directionalLight position={[12, 16, 12]} intensity={1.2} color="#FFFFFF" />
        <directionalLight position={[-10, 5, -10]} intensity={0.4} color="#38BDF8" />

        {/* Fondo de estrellas profundas */}
        <Stars radius={60} depth={40} count={1800} factor={4} saturation={0.8} fade speed={1} />

        {/* Suelo y grid */}
        <GridGround />

        {/* Torres de los nodos del workflow */}
        {buildings.map((b) => (
          <Building
            key={b.id}
            data={b}
            selected={selectedBuilding?.id === b.id}
            onSelect={handleSelectBuilding}
          />
        ))}

        {/* Conductos físicos de fibra en el suelo (según edges en React Flow) */}
        {edges &&
          edges.map((e) => {
            const src = buildingMap[e.source];
            const tgt = buildingMap[e.target];
            if (!src || !tgt) return null;
            return (
              <DataConduit
                key={e.id || `${e.source}-${e.target}`}
                source={src.position}
                target={tgt.position}
                color={src.color}
              />
            );
          })}

        {/* OVNIs patrullando las torres activas */}
        {activeUfos.map((target, index) => (
          <Ufo
            key={`ufo-${target.id}-${index}`}
            building={target}
            speed={0.8 + index * 0.15}
            orbitOffset={index * 2.2}
          />
        ))}

        {/* Cámara orbital */}
        <OrbitControls
          enablePan={true}
          enableZoom={true}
          enableRotate={true}
          maxPolarAngle={Math.PI / 2 - 0.05}
          minDistance={5}
          maxDistance={28}
          target={[0, 1.8, 0]}
        />
      </Canvas>

      {/* HUD SUPERIOR: Badge de Fase 2 (Mapeo Dinámico del Workflow) */}
      <div className="absolute top-5 left-6 z-10 pointer-events-none">
        <div className="flex items-center gap-2.5 bg-panel/85 backdrop-blur-md border border-line px-3.5 py-1.5 rounded-full shadow-xl">
          <span className="w-2.5 h-2.5 rounded-full bg-trigger animate-pulse" />
          <span className="text-xs font-bold tracking-wider text-ink uppercase">
            Modo OVNIs · Mapeo Dinámico (Fase 2)
          </span>
        </div>
        <p className="text-[11.5px] text-ink-dim mt-2 max-w-sm drop-shadow">
          {nodes && nodes.length > 0
            ? `Ciudad mapeada en tiempo real al workflow activo (${nodes.length} nodos conectados por ${edges.length} conductos).`
            : 'Ciudad base de infraestructura (TaSkoria Core y ecosistema Sangar). Crea nodos en el Editor para proyectar nuevas torres.'}
        </p>
      </div>

      {/* HUD LATERAL IZQUIERDO: Lista de Torres / Nodos del Workflow */}
      <div className="absolute top-24 left-6 z-10 w-64 flex flex-col gap-1.5 pointer-events-auto max-h-[calc(100vh-200px)] overflow-y-auto pr-1">
        <div className="text-[11px] font-semibold text-ink-dim uppercase tracking-wider mb-1 px-1">
          Nodos del Grafo Activo
        </div>
        {buildings.map((b) => {
          const isSelected = selectedBuilding?.id === b.id;
          return (
            <button
              key={b.id}
              onClick={() => handleSelectBuilding(b)}
              className={`w-full text-left px-3 py-2 rounded-lg border transition-all flex items-center justify-between ${
                isSelected
                  ? 'bg-panel2 border-line text-ink shadow-lg scale-[1.02]'
                  : 'bg-panel/75 border-transparent hover:bg-panel2/60 text-ink-dim hover:text-ink'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full flex-none" style={{ backgroundColor: b.color }} />
                <span className="text-xs font-semibold truncate">{b.name}</span>
              </div>
              <span className="text-[10px] font-mono opacity-70 flex-none uppercase">
                {b.type}
              </span>
            </button>
          );
        })}
      </div>

      {/* HUD INFERIOR DERECHO: Inspector detallado de la torre y sus campos del workflow */}
      {selectedBuilding && (
        <div className="absolute bottom-6 right-6 z-10 w-80 bg-panel/95 backdrop-blur-lg border border-line rounded-xl p-4 shadow-2xl pointer-events-auto">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <span
                className="w-3 h-3 rounded-full"
                style={{ backgroundColor: selectedBuilding.color }}
              />
              <h3 className="text-sm font-bold text-ink truncate">{selectedBuilding.name}</h3>
            </div>
            <span
              className="text-[10px] font-semibold px-2 py-0.5 rounded uppercase"
              style={{
                backgroundColor: `${selectedBuilding.color}22`,
                color: selectedBuilding.color,
              }}
            >
              {selectedBuilding.type}
            </span>
          </div>

          <p className="text-xs text-ink-dim leading-relaxed mb-3">
            {selectedBuilding.description}
          </p>

          {/* Muestra los campos configurados reales del nodo en el workflow */}
          {selectedBuilding.fields && Object.keys(selectedBuilding.fields).length > 0 && (
            <div className="bg-panel2/70 border border-line/60 rounded-lg p-2.5 mb-3">
              <div className="text-[10px] font-bold text-ink-faint uppercase mb-1.5">
                Configuración Activa
              </div>
              <div className="space-y-1 max-h-24 overflow-y-auto">
                {Object.entries(selectedBuilding.fields).map(([key, val]) => (
                  <div key={key} className="flex items-center justify-between text-xs">
                    <span className="text-ink-dim truncate font-mono">{key}:</span>
                    <span className="text-ink font-semibold truncate max-w-[150px]">
                      {String(val)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-line/60 text-[11px] text-ink-faint">
            <span>ID: {selectedBuilding.id.slice(0, 8)}…</span>
            <span className="text-trigger font-medium">Torre Sincronizada</span>
          </div>
        </div>
      )}

      {/* INSTRUCCIONES DE CONTROL */}
      <div className="absolute bottom-6 left-6 z-10 pointer-events-none text-[11px] text-ink-faint/80 flex items-center gap-3">
        <span>🖱 Click + arrastrar para rotar</span>
        <span>•</span>
        <span>🔍 Scroll para zoom</span>
        <span>•</span>
        <span>🖱 Click en edificio para inspeccionar</span>
      </div>
    </div>
  );
}
