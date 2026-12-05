export const PITCH = {
  LENGTH: 88,
  WIDTH: 54,
  HALF_L: 44,
  HALF_W: 27,
  GOAL_W: 9.2,
  GOAL_HALF_W: 4.6,
  GOAL_H: 3.2,
  GOAL_D: 2.8,
  BOX_DEPTH: 13.5,
  BOX_HALF_W: 13,
  SIX_YARD_DEPTH: 5.5,
  SIX_YARD_HALF_W: 7.2,
  PENALTY_SPOT_DIST: 10.5,
  CENTER_CIRCLE_R: 7.5,
};

export const PHYSICS = {
  GRAVITY: 26,
  BALL_RADIUS: 0.34,
  GROUND_FRICTION: 0.985,
  AIR_DRAG: 0.996,
  BOUNCE_RESTITUTION: 0.62,
  PLAYER_RADIUS: 0.58,
  BASE_SPEED: 10.4,
  SPRINT_MULT: 1.32,
  DRIBBLE_SPEED_MULT: 0.92,
  TACKLE_SPEED: 16.5,
  TACKLE_DURATION: 0.44,
  TACKLE_COOLDOWN: 0.95,
  MATCH_DURATION: 180, // 3 minutes
};

export const CAMERA_MODES = [
  { id: 'fifa', label: 'FIFA Broadcast' },
  { id: 'wide', label: 'FIFA Cooperativa' },
  { id: 'pro', label: 'Cámara Pro' },
];

export const TEAM_KITS = [
  { id: 'blue', label: 'Azul', primary: '#1d4ed8', secondary: '#facc15', shorts: '#0f172a', gkColor: '#10b981' },
  { id: 'red', label: 'Rojo', primary: '#dc2626', secondary: '#f8fafc', shorts: '#1e293b', gkColor: '#f59e0b' },
  { id: 'white', label: 'Blanco', primary: '#f8fafc', secondary: '#2563eb', shorts: '#1e293b', gkColor: '#10b981' },
  { id: 'dark', label: 'Negro/Oro', primary: '#111827', secondary: '#facc15', shorts: '#030712', gkColor: '#38bdf8' },
  { id: 'green', label: 'Verde', primary: '#15803d', secondary: '#fef08a', shorts: '#052e16', gkColor: '#f97316' },
];

export const PLAYER_POOL = [
  {
    id: 'steevin',
    name: 'Steevin',
    shortName: 'STEEVIN',
    number: 99,
    role: 'FWD',
    posLabel: 'DEL',
    trait: 'Super Estrella · Potencia + Curva',
    star: true,
    superStar: true,
    stats: { pace: 1.18, shoot: 1.28, dribble: 1.24 },
    look: { skin: 0xd49c73, hair: 0x141210, hairTips: 0x38bdf8, hairStyle: 'steevin', height: 1.03, boots: 0xfacc15 },
  },
  {
    id: 'cristiano',
    name: 'Cristiano',
    shortName: 'CRISTIANO',
    number: 7,
    role: 'FWD',
    posLabel: 'DEL',
    trait: 'Tiro potente',
    star: true,
    stats: { pace: 1.1, shoot: 1.2, dribble: 1.08 },
    look: { skin: 0xd49c73, hair: 0x1b1612, hairStyle: 'cristiano', height: 1.06, boots: 0x22d3ee },
  },
  {
    id: 'messi',
    name: 'Lionel Messi',
    shortName: 'MESSI',
    number: 10,
    role: 'FWD',
    posLabel: 'DEL',
    trait: 'Regate & curva',
    star: true,
    stats: { pace: 1.06, shoot: 1.15, dribble: 1.18 },
    look: { skin: 0xe5b798, hair: 0x261c15, beard: true, hairStyle: 'messi', height: 0.94, boots: 0xfacc15 },
  },
  {
    id: 'yamal',
    name: 'Lamine Yamal',
    shortName: 'YAMAL',
    number: 19,
    role: 'MID',
    posLabel: 'EXT',
    trait: 'Velocidad & giro',
    star: true,
    stats: { pace: 1.09, shoot: 1.04, dribble: 1.12 },
    look: { skin: 0x9b6442, hair: 0x1a1512, hairTips: 0xd4a44a, hairStyle: 'yamal', height: 0.99, boots: 0xf43f5e },
  },
  {
    id: 'silva',
    name: 'Silva',
    shortName: 'SILVA',
    number: 4,
    role: 'DEF',
    posLabel: 'DEF',
    trait: 'Marca firme',
    star: false,
    stats: { pace: 0.95, shoot: 0.85, dribble: 0.86 },
    look: { skin: 0xc68652, hair: 0x1b1714, hairStyle: 'short', height: 1.01 },
  },
  {
    id: 'torres',
    name: 'Torres',
    shortName: 'TORRES',
    number: 5,
    role: 'DEF',
    posLabel: 'DEF',
    trait: 'Cruce rápido',
    star: false,
    stats: { pace: 0.96, shoot: 0.84, dribble: 0.85 },
    look: { skin: 0xe6b89c, hair: 0x3b2a1e, hairStyle: 'short', height: 1.0 },
  },
  {
    id: 'mendes',
    name: 'Mendes',
    shortName: 'MENDES',
    number: 3,
    role: 'DEF',
    posLabel: 'DEF',
    trait: 'Juego aéreo',
    star: false,
    stats: { pace: 0.95, shoot: 0.84, dribble: 0.84 },
    look: { skin: 0x8d5524, hair: 0x151210, hairStyle: 'short', height: 1.02 },
  },
  {
    id: 'costa',
    name: 'Costa',
    shortName: 'COSTA',
    number: 6,
    role: 'DEF',
    posLabel: 'DEF',
    trait: 'Salida limpia',
    star: false,
    stats: { pace: 0.94, shoot: 0.86, dribble: 0.86 },
    look: { skin: 0xe0b394, hair: 0x3a2a1d, hairStyle: 'short', height: 1.0 },
  },
  {
    id: 'diaz',
    name: 'Diaz',
    shortName: 'DIAZ',
    number: 8,
    role: 'MID',
    posLabel: 'MED',
    trait: 'Pase preciso',
    star: false,
    stats: { pace: 0.99, shoot: 0.92, dribble: 0.94 },
    look: { skin: 0xc68652, hair: 0x1c1816, hairStyle: 'short', height: 0.99 },
  },
  {
    id: 'navarro',
    name: 'Navarro',
    shortName: 'NAVARRO',
    number: 11,
    role: 'MID',
    posLabel: 'MED',
    trait: 'Desborde',
    star: false,
    stats: { pace: 1.01, shoot: 0.93, dribble: 0.95 },
    look: { skin: 0xd9a077, hair: 0x2b2019, hairStyle: 'short', height: 0.98 },
  },
  {
    id: 'moreno',
    name: 'Moreno',
    shortName: 'MORENO',
    number: 9,
    role: 'FWD',
    posLabel: 'DEL',
    trait: 'Rematador',
    star: false,
    stats: { pace: 1.0, shoot: 0.98, dribble: 0.94 },
    look: { skin: 0xd8a57e, hair: 0x221a14, hairStyle: 'short', height: 1.02 },
  },
];

const HOME_GK = {
  id: 'gk_rojas',
  name: 'Rojas',
  shortName: 'ROJAS',
  number: 1,
  role: 'GK',
  star: false,
  homePos: [-41.8, 0],
  stats: { pace: 0.92, shoot: 0.8, dribble: 0.7 },
  look: { skin: 0xd9a077, hair: 0x1e1b18, hairStyle: 'short', height: 1.04 },
};

const AWAY_GK = {
  id: 'gk_vega',
  name: 'Vega',
  shortName: 'VEGA',
  number: 1,
  role: 'GK',
  star: false,
  homePos: [41.8, 0],
  stats: { pace: 0.93, shoot: 0.8, dribble: 0.7 },
  look: { skin: 0xdcb08e, hair: 0x29201a, hairStyle: 'short', height: 1.04 },
};

const ROLE_ORDER = { DEF: 0, MID: 1, FWD: 2 };

function assignFormation(outfieldPlayers, side) {
  // Sort from defensive to offensive so forwards take front slots
  const sorted = [...outfieldPlayers].sort((a, b) => (ROLE_ORDER[a.role] ?? 1) - (ROLE_ORDER[b.role] ?? 1));
  const slots =
    side === 0
      ? [
          [-24, -10],
          [-24, 10],
          [-8, 10],
          [-5, -2],
        ]
      : [
          [24, -10],
          [24, 10],
          [8, -10],
          [5, 2],
        ];
  return sorted.map((p, idx) => ({
    ...p,
    role: idx < 2 ? 'DEF' : idx === 2 ? 'MID' : 'FWD',
    homePos: slots[idx],
  }));
}

function makeShortCode(teamName) {
  const clean = teamName.trim().toUpperCase().replace(/[^A-Z0-9\s]/g, '');
  if (clean === 'STEEFC') return 'SFC';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2 && words[0].length >= 2) {
    return (words[0].slice(0, 2) + words[1][0]).slice(0, 3);
  }
  return (clean.replace(/\s+/g, '').slice(0, 3) || 'SFC').padEnd(3, 'X');
}

export function buildCustomMatchConfig({
  teamName = 'SteeFC',
  kitId = 'blue',
  selectedPlayerIds = ['steevin', 'messi', 'yamal', 'silva'],
  awayTeamName = '',
  awayKitId = '',
} = {}) {
  const cleanName = teamName.trim().slice(0, 18) || 'SteeFC';
  const homeKit = TEAM_KITS.find((k) => k.id === kitId) || TEAM_KITS[0];
  let awayKit = TEAM_KITS.find((k) => k.id === awayKitId && k.id !== homeKit.id);
  if (!awayKit) {
    awayKit =
      homeKit.id === 'red' || homeKit.id === 'white'
        ? TEAM_KITS.find((k) => k.id === 'dark')
        : TEAM_KITS.find((k) => k.id === 'white');
  }

  const chosenSet = new Set(selectedPlayerIds);
  let homeOutfield = PLAYER_POOL.filter((p) => chosenSet.has(p.id)).slice(0, 4);
  if (homeOutfield.length < 4) {
    for (const p of PLAYER_POOL) {
      if (homeOutfield.length >= 4) break;
      if (!homeOutfield.some((h) => h.id === p.id)) homeOutfield.push(p);
    }
  }

  // Remaining players for CPU / Player 2: prioritize any unpicked stars first!
  const remaining = PLAYER_POOL.filter((p) => !homeOutfield.some((h) => h.id === p.id));
  const awayStars = remaining.filter((p) => p.star);
  const awayGenerics = remaining.filter((p) => !p.star);
  const awayOutfield = [...awayStars, ...awayGenerics].slice(0, 4);

  const cleanAwayName = awayTeamName.trim().slice(0, 18);
  const finalAwayName = cleanAwayName ? cleanAwayName.toUpperCase() : awayStars.length ? 'TITANS FC' : 'RIVALS FC';
  const finalAwayShort = cleanAwayName ? makeShortCode(cleanAwayName) : awayStars.length ? 'TIT' : 'RIV';

  return {
    home: {
      name: cleanName.toUpperCase(),
      short: makeShortCode(cleanName),
      primary: homeKit.primary,
      secondary: homeKit.secondary,
      shorts: homeKit.shorts,
      gkColor: homeKit.gkColor,
      players: [HOME_GK, ...assignFormation(homeOutfield, 0)],
    },
    away: {
      name: finalAwayName,
      short: finalAwayShort,
      primary: awayKit.primary,
      secondary: awayKit.id === 'white' ? '#dc2626' : awayKit.secondary,
      shorts: awayKit.shorts,
      gkColor: awayKit.gkColor,
      players: [AWAY_GK, ...assignFormation(awayOutfield, 1)],
    },
  };
}
