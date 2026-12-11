// Geometría del mapa: el puerto en el centro, ciudades en anillo y la bóveda como un hueco más del anillo.

export const PALETTE = {
  void: '#07090D',
  ground: '#0E1219',
  hull: '#232A36',
  signal: '#EFE6D2',
  dim: '#8A8F9C',
  faint: '#4A505E',
  backup: '#6C9BFF',
  search: '#4FD1AE',
  restart: '#E8B355',
  patrol: '#B9A3FF',
  work: '#F2C98B',
  alarm: '#E8656B',
};

export const MISSION_COLOR = {
  backup: PALETTE.backup,
  search: PALETTE.search,
  restart: PALETTE.restart,
  patrol: PALETTE.patrol,
  work: PALETTE.work,
};

export const CONDITION_COLOR = { ok: '#3A4253', restarting: PALETTE.restart, warn: PALETTE.restart, down: PALETTE.alarm };

const HOUSE_GAP = 1.05;

function houseHeight(memMB, state) {
  if (state !== 'running' && state !== 'restarting') return 0.55;
  return 0.6 + Math.log2(Math.max(memMB, 1) + 1) * 0.17;
}

export function computeLayout(world) {
  const cities = world?.cities ?? [];
  const slots = cities.length + 1;
  const ring = Math.max(8.5, cities.length * 1.55 + 4);
  // El hueco justo delante de la cámara (abajo en pantalla, donde está la torre de control) queda libre:
  // la bóveda va a su derecha y la primera ciudad a su izquierda.
  const vaultAngle = Math.PI / 2 - Math.PI / slots;
  const at = (i) => {
    const a = vaultAngle + (i / slots) * Math.PI * 2;
    return [Math.cos(a) * ring, 0, Math.sin(a) * ring];
  };

  const placed = cities.map((city, i) => {
    const center = at(i + 1);
    const n = city.houses.length;
    const cols = Math.ceil(Math.sqrt(n));
    const rows = Math.ceil(n / cols);
    const houses = city.houses.map((h, k) => {
      const col = k % cols;
      const row = Math.floor(k / cols);
      const h3 = houseHeight(h.memMB, h.state);
      return {
        ...h,
        city: city.id,
        position: [center[0] + (col - (cols - 1) / 2) * HOUSE_GAP, 0, center[2] + (row - (rows - 1) / 2) * HOUSE_GAP],
        height: h3,
      };
    });
    const radius = Math.max(1.5, (Math.max(cols, rows) * HOUSE_GAP) / 2 + 0.75);
    return { ...city, center, houses, radius };
  });

  return {
    ring,
    port: [0, 0, 0],
    vault: { ...(world?.vault ?? {}), position: at(0) },
    cities: placed,
    cityMap: Object.fromEntries(placed.map((c) => [c.id, c])),
    houseMap: Object.fromEntries(placed.flatMap((c) => c.houses.map((h) => [h.id, h]))),
  };
}

// Punto sobre el que trabaja una nave: bóveda, ciudad (la que está visitando ahora) o casa concreta.
export function missionTarget(mission, layout) {
  const t = mission.target;
  if (t.kind === 'vault') return { pos: layout.vault.position, alt: 2.6 };
  if (t.kind === 'house') {
    const h = layout.houseMap[t.id];
    if (h) return { pos: h.position, alt: h.height + 1.3 };
  }
  const cityId = t.kind === 'city' ? t.id : mission.at ?? layout.cities[0]?.id;
  const c = layout.cityMap[cityId];
  if (c) return { pos: c.center, alt: 3.1 };
  return { pos: [0, 0, 0], alt: 4 };
}
