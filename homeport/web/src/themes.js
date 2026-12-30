// Temas de Homeport. Cada uno define la escena 3D (hex, para three.js) y el nombre que usa el CSS
// (data-theme en <html>), donde viven los colores de paneles y etiquetas.

const NIGHT_MISSIONS = { backup: '#6C9BFF', snapshot: '#6C9BFF', search: '#4FD1AE', restart: '#E8B355', patrol: '#B9A3FF', work: '#F2C98B', alarm: '#E8656B' };

export const THEMES = {
  maqueta: {
    id: 'maqueta',
    label: 'Maqueta',
    hint: 'De día, como una maqueta de arquitectura',
    mission: { backup: '#2F6BE0', snapshot: '#2F6BE0', search: '#0E9C7E', restart: '#C9831A', patrol: '#7A5BDB', work: '#E0702F', alarm: '#D23F3F' },
    scene: {
      fog: '#E4EAEF',
      fogNear: 3.2,
      fogFar: 7,
      ground: '#F1F4F7',
      orbit: '#AEB8C3',
      sweep: '#1E2733',
      sweepOpacity: 0.018,
      cityDisc: '#E9EDF1',
      cityDiscSelected: '#DCE6F2',
      ringOk: '#C3CCD6',
      building: '#FFFFFF',
      buildingDown: '#C4CAD1',
      facade: true, // ventanas pintadas en la fachada (de día no brillan)
      road: '#DDE3EA',
      carIn: '#2A8FC4',
      carOut: '#E5674E',
      carGlow: 0.15,
      flow: '#2F6BE0',
      station: '#E7ECF2',
      windowGlow: '#FF9F45',
      light: { ok: 0.0, busy: 0.75, warn: 0.5, restarting: 0.3, down: 0 },
      roof: '#D3D9E0',
      pad: '#D2D9E1',
      tower: '#9AA6B4',
      dish: '#FFFFFF',
      padRing: '#1E2733',
      vaultBody: '#C9D5EA',
      vaultDome: '#E3EBF8',
      vaultDisc: '#E4EAF4',
      hull: '#FFFFFF',
      wing: '#7F8B9B',
      ambient: 0.75,
      hemi: ['#FFFFFF', '#BFC8D2', 0.6],
      sun: ['#FFFFFF', 1.45, [-12, 20, 9]],
      fill: ['#CFE0FF', 0.35, [10, 8, -10]],
      shadows: true,
      stars: 0,
    },
  },
  crepusculo: {
    id: 'crepusculo',
    label: 'Crepúsculo',
    hint: 'Atardecer: cielo violeta y ventanas encendidas',
    mission: { backup: '#8FB0FF', snapshot: '#8FB0FF', search: '#5FE0BE', restart: '#FFC566', patrol: '#C9B5FF', work: '#FFD3A0', alarm: '#FF7A7F' },
    scene: {
      road: '#3A4170',
      carIn: '#8FD6FF',
      carOut: '#FFAE8A',
      carGlow: 1.2,
      flow: '#FFE3C8',
      station: '#4A5280',
      fog: '#5A4C78',
      fogNear: 2.6,
      fogFar: 6,
      ground: '#2C3256',
      orbit: '#7D7AA8',
      sweep: '#FFE3C8',
      sweepOpacity: 0.05,
      cityDisc: '#353C66',
      cityDiscSelected: '#424A7C',
      ringOk: '#5F6699',
      building: '#4A5280',
      buildingDown: '#2B3050',
      facade: false,
      windowGlow: '#FFD49A',
      light: { ok: 0.65, busy: 1.4, warn: 0.8, restarting: 0.45, down: 0 },
      roof: '#5C6494',
      pad: '#454D7E',
      tower: '#6B73A6',
      dish: '#E9E4F5',
      padRing: '#FFE3C8',
      vaultBody: '#3D4A85',
      vaultDome: '#56649F',
      vaultDisc: '#323A6A',
      hull: '#F2EEF8',
      wing: '#A9A6C8',
      ambient: 0.55,
      hemi: ['#B9A8FF', '#3A2F4F', 0.55],
      sun: ['#FFB48A', 1.0, [14, 6, 10]],
      fill: ['#8FA8FF', 0.45, [-12, 10, -8]],
      shadows: true,
      stars: 900,
    },
  },
  noche: {
    id: 'noche',
    label: 'Noche',
    hint: 'La versión original, algo más clara',
    mission: NIGHT_MISSIONS,
    scene: {
      road: '#1F2533',
      carIn: '#7FD1FF',
      carOut: '#FF9F7A',
      carGlow: 1.4,
      flow: '#EFE6D2',
      station: '#2A3240',
      fog: '#0B0E15',
      fogNear: 3,
      fogFar: 6,
      ground: '#151A25',
      orbit: '#4A505E',
      sweep: '#EFE6D2',
      sweepOpacity: 0.045,
      cityDisc: '#1A2030',
      cityDiscSelected: '#222A3E',
      ringOk: '#38414F',
      building: '#2A3240',
      buildingDown: '#171B23',
      facade: false,
      windowGlow: '#FFD59A',
      light: { ok: 0.6, busy: 1.4, warn: 0.75, restarting: 0.4, down: 0 },
      roof: '#343D4D',
      pad: '#2A3242',
      tower: '#3A4356',
      dish: '#C9CFDA',
      padRing: '#EFE6D2',
      vaultBody: '#1F2738',
      vaultDome: '#34405A',
      vaultDisc: '#141A28',
      hull: '#D7DCE6',
      wing: '#9AA3B4',
      ambient: 0.5,
      hemi: ['#8FA6D9', '#10131A', 0.35],
      sun: ['#AFC4FF', 0.8, [-10, 14, 6]],
      fill: ['#FFD9A8', 0.3, [8, 6, -10]],
      shadows: false,
      stars: 2200,
    },
  },
};

// Color de cada agente (sus luces y su haz). Taskoria y writer toman el de su proyecto en el Agentic OS.
const AGENT_COLORS = { dev: '#3FB6E8', taskoria: '#E05A33', writer: '#9D7BEA', vigia: '#4FD1AE', medico: '#EC4899', mecanico: '#E8B355' };
const EXTRA = ['#5DC657', '#E8B355', '#EC4899', '#4FD1AE'];
export const agentColor = (id, i = 0) => AGENT_COLORS[id] ?? EXTRA[i % EXTRA.length];

export const THEME_ORDER = ['maqueta', 'crepusculo', 'noche'];
const KEY = 'homeport.theme';

export function loadTheme() {
  try {
    const v = new URLSearchParams(window.location.search).get('tema') || localStorage.getItem(KEY);
    return THEMES[v] ? v : 'maqueta';
  } catch {
    return 'maqueta';
  }
}

export function saveTheme(id) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* sin almacenamiento: se queda solo en esta visita */
  }
}

// Color de estado de una casa o ciudad, en el tema dado.
export function conditionColor(theme, condition, busy) {
  if (condition === 'down') return theme.mission.alarm;
  if (condition !== 'ok') return theme.mission.restart;
  if (busy) return theme.mission.work;
  return theme.scene.ringOk;
}
