// Reloj compartido con el servidor: las naves se animan con los tiempos de las misiones,
// así que se corrige la diferencia entre el reloj del navegador y el del servidor.
let offset = 0;

export function syncClock(serverTime) {
  const next = serverTime - Date.now();
  // Suavizado: evita saltos por la latencia de cada petición.
  offset = offset === 0 ? next : offset * 0.8 + next * 0.2;
}

export const serverNow = () => Date.now() + offset;
