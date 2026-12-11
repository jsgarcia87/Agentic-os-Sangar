// Geometría del mapa: el puerto en el centro, ciudades en anillo y la bóveda como un hueco más del anillo.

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
      return {
        ...h,
        city: city.id,
        position: [center[0] + (col - (cols - 1) / 2) * HOUSE_GAP, 0, center[2] + (row - (rows - 1) / 2) * HOUSE_GAP],
        height: houseHeight(h.memMB, h.state),
      };
    });
    const radius = Math.max(1.5, (Math.max(cols, rows) * HOUSE_GAP) / 2 + 0.75);
    return { ...city, center, houses, radius };
  });

  return {
    ring,
    port: [0, 0, 0],
    vault: { ...(world?.vault ?? {}), position: at(0), radius: 1.7 },
    cities: placed,
    cityMap: Object.fromEntries(placed.map((c) => [c.id, c])),
    houseMap: Object.fromEntries(placed.flatMap((c) => c.houses.map((h) => [h.id, h]))),
  };
}

// Paradas para navegar con flechas o con el directorio: puerto, bóveda y ciudades.
export function stopsOf(layout) {
  return [{ kind: 'port', id: 'port' }, { kind: 'vault', id: 'vault' }, ...layout.cities.map((c) => ({ kind: 'city', id: c.id }))];
}

// Encuadre de cámara para cada parada. `shift` desplaza el objetivo a la derecha de la cámara
// para que el edificio quede a la izquierda del panel lateral.
export function poseFor(stop, layout, { far = 1, shift = 0 } = {}) {
  const ring = layout.ring;
  if (!stop || stop.kind === 'overview') {
    // Desplazado a la izquierda para que el anillo quede a la derecha del directorio.
    const focus = [far > 1 ? 0 : -ring * 0.14, 0, ring * 0.14];
    return { target: focus, position: [focus[0] + ring * 0.15 * far, ring * 1.85 * far, focus[2] + ring * 2.15 * far] };
  }
  let center;
  let radius;
  if (stop.kind === 'port') {
    center = [0, 0, 0];
    radius = 2.3;
  } else if (stop.kind === 'vault') {
    center = layout.vault.position;
    radius = 1.7;
  } else {
    const c = layout.cityMap[stop.id];
    if (!c) return poseFor(null, layout, { far, shift });
    center = c.center;
    radius = c.radius;
  }
  // La cámara mira desde fuera del anillo hacia el puerto: así se ven llegar las naves.
  let dx = center[0];
  let dz = center[2];
  const len = Math.hypot(dx, dz);
  if (len < 0.01) {
    dx = 0.25;
    dz = 1;
  } else {
    dx /= len;
    dz /= len;
  }
  const dist = (9 + radius * 3) * far;
  const right = [dz, 0, -dx];
  const target = [center[0] + right[0] * shift, 0.7, center[2] + right[2] * shift];
  return { target, position: [target[0] + dx * dist * 0.8, dist * 0.72, target[2] + dz * dist * 0.8] };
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
