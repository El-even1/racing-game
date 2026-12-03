// DUSTLINE GP — shared constants: the canvas, the race format, the car
// roster and garage, the four circuits of the Sun-to-Dusk championship and
// their palettes. Every other module reads its numbers from here.

export const VIEW = { width: 1280, height: 800 };

export const RACE = {
  laps: 3,
  racers: 8,
  countdownSeconds: 3,
  // World units per second are turned into the speedometer's km/h by this.
  kmhPerUnit: 0.92,
};

export const STEP = 1 / 60;

/** Championship points for places 1..8, F1-style. */
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

/** The eight entrants: paint, trim, body silhouette and handling differences. */
export const ROSTER = [
  { name: 'YOU', body: 'gt', paint: '#e33f2e', trim: '#ffd23e', topSpeed: 306, accel: 218, grip: 7.4 },
  { name: 'VERA', body: 'proto', paint: '#2e7fe3', trim: '#ffffff', topSpeed: 300, accel: 210, grip: 7.1 },
  { name: 'MILO', body: 'buggy', paint: '#37b24d', trim: '#ffe066', topSpeed: 297, accel: 214, grip: 7.2 },
  { name: 'SABLE', body: 'wedge', paint: '#343a40', trim: '#ff922b', topSpeed: 302, accel: 206, grip: 7.0 },
  { name: 'PILAR', body: 'gt', paint: '#f2f2f2', trim: '#e33f2e', topSpeed: 295, accel: 216, grip: 7.3 },
  { name: 'OTTO', body: 'buggy', paint: '#ff922b', trim: '#343a40', topSpeed: 299, accel: 208, grip: 6.9 },
  { name: 'NIXA', body: 'proto', paint: '#9775fa', trim: '#e7f5ff', topSpeed: 301, accel: 209, grip: 7.15 },
  { name: 'DUKE', body: 'wedge', paint: '#ffd23e', trim: '#212529', topSpeed: 296, accel: 212, grip: 7.05 },
];

/**
 * The four chassis the player can pick in the garage. Same names on the
 * timing tower (you are always YOU); what changes is the car under you:
 * silhouette, paint and the speed/accel/grip trade-off.
 */
export const GARAGE = [
  { body: 'gt', label: 'VIPER GT', paint: '#e33f2e', trim: '#ffd23e', topSpeed: 306, accel: 218, grip: 7.4, blurb: 'The balanced coupe. No weaknesses, no excuses.' },
  { body: 'buggy', label: 'DUSTBUGGY', paint: '#ff922b', trim: '#343a40', topSpeed: 296, accel: 234, grip: 6.85, blurb: 'Featherweight tramp. Launches hardest, slides happiest.' },
  { body: 'wedge', label: 'WEDGE RS', paint: '#2e7fe3', trim: '#ffffff', topSpeed: 313, accel: 207, grip: 7.2, blurb: 'Rally wedge. Top-end pace, lazy off the line.' },
  { body: 'proto', label: 'AERO PROTO', paint: '#9775fa', trim: '#e7f5ff', topSpeed: 319, accel: 225, grip: 6.65, blurb: 'Aero prototype. Fastest thing here — and the loosest.' },
];

/** Difficulty presets: a straight multiplier on every rival's skill. */
export const DIFFICULTY = [
  { id: 'CLUB', aiScale: 0.965 },
  { id: 'PRO', aiScale: 1.0 },
  { id: 'ACE', aiScale: 1.035 },
];

export const PALETTE = {
  sand: '#dfa964',
  sandDark: '#cf9450',
  rock: '#b5522f',
  rockDark: '#8f3b21',
  rockLight: '#cd6f42',
  asphalt: '#4a4443',
  asphaltEdge: '#3a3534',
  kerbA: '#e8e0d0',
  kerbB: '#c8401f',
  river: '#2a9d8f',
  riverDeep: '#1f7a6d',
  bridge: '#9a6a42',
  bridgeDark: '#77512f',
  cactus: '#3d8b4f',
  scrub: '#a9834f',
  line: '#f5efe2',
};

/**
 * The Sun-to-Dusk championship: four circuits, four lights. Each one
 * carries its own loop (control points the spline smooths), its river (an
 * empty list is a dry course), its grandstand, the sun's shadow offset, an
 * optional colour wash laid over the world, and palette overrides. A
 * circuit may also carry `rain` (the storm systems in race.js/render.js)
 * and `gripMul`, a uniform grip multiplier for a wet road.
 */
export const CIRCUITS = [
  {
    id: 'dustline',
    name: 'DUSTLINE CANYON',
    badge: 'NOON',
    // A tall canyon loop: bridge straight, the spiked Redwall hairpin at
    // the east end, a climbing return over the river, a chicane pair up top.
    points: [
      [520, 1490], [1050, 1545], [1500, 1500], [1900, 1470],
      [2300, 1430], [2500, 1300], [2380, 1160], [2030, 1120],
      [1650, 1010], [1330, 900], [1050, 640], [790, 495],
      [565, 640], [430, 800], [415, 1080], [480, 1330],
    ],
    river: [
      [1230, -80], [1360, 420], [1180, 950], [1420, 1480], [1270, 2080],
    ],
    grandstand: { x: 760, y: 1690, width: 560, height: 92, angle: -0.03 },
    sun: { x: 10, y: 15 },
    wash: null,
    night: false,
    palette: {},
  },
  {
    id: 'copper',
    name: 'COPPER MESA SWITCHBACKS',
    badge: 'SUNSET',
    points: [
      [600, 1500], [1150, 1580], [1500, 1380], [1350, 1120],
      [1750, 950], [2150, 1080], [2480, 860], [2300, 560],
      [1900, 640], [1650, 380], [1200, 470], [900, 300],
      [560, 520], [380, 850], [520, 1150], [400, 1380],
    ],
    river: [
      [2780, -80], [2680, 500], [2840, 1100], [2720, 2080],
    ],
    grandstand: { x: 720, y: 1700, width: 520, height: 92, angle: 0.02 },
    sun: { x: 38, y: 17 },
    wash: 'rgba(255,110,25,0.10)',
    night: false,
    palette: {
      sand: '#e59a52', sandDark: '#cd7a38', rock: '#a8401f', rockDark: '#7e2c14',
      rockLight: '#d06a35', asphalt: '#4a403c', scrub: '#b0823f', river: '#2a8d84', riverDeep: '#1f6f66',
    },
  },
  {
    id: 'saltflat',
    name: 'SALTFLAT NIGHTFALL',
    badge: 'TWILIGHT',
    // An elongated paperclip: kinked main straight, a tight hairpin at the
    // east end, an S-chicane on the return straight, one west sweeper.
    points: [
      [540, 1505], [1000, 1520], [1420, 1455], [1780, 1525],
      [2200, 1495], [2520, 1420], [2635, 1300], [2505, 1185],
      [2240, 1110], [1930, 1130], [1670, 1270], [1410, 1115],
      [1130, 1160], [820, 1075], [600, 1115], [455, 1245],
      [440, 1400],
    ],
    river: [],
    grandstand: { x: 900, y: 1660, width: 560, height: 92, angle: -0.02 },
    sun: { x: 6, y: 7 },
    wash: 'rgba(18,14,58,0.30)',
    night: true,
    palette: {
      sand: '#8d7d90', sandDark: '#74637a', rock: '#4c3752', rockDark: '#382842',
      rockLight: '#62496b', asphalt: '#373442', asphaltEdge: '#2a2833',
      kerbA: '#d8cede', kerbB: '#93333f', cactus: '#3f7a58', scrub: '#8a7a52',
      bridge: '#6e5136', bridgeDark: '#54401f',
    },
  },
  {
    id: 'monsoon',
    name: 'MONSOON COAST',
    badge: 'STORM',
    // The rain finale: a causeway straight over the tidal channel, a
    // tightening climb to the east hairpin, S-curves along the north
    // shore, and the lighthouse sweep back to the line. Wet throughout:
    // grip is scaled for every car, the player's and the rivals' alike.
    points: [
      [480, 1420], [1020, 1500], [1520, 1440], [1900, 1520],
      [2280, 1400], [2500, 1200], [2600, 1010], [2470, 860],
      [2210, 880], [1980, 700], [1700, 800], [1470, 660],
      [1180, 760], [900, 620], [600, 700], [430, 950],
      [470, 1200],
    ],
    river: [
      [2080, -80], [1980, 500], [2120, 1000], [2000, 1500], [2100, 2080],
    ],
    grandstand: { x: 820, y: 1700, width: 560, height: 92, angle: -0.02 },
    sun: { x: 5, y: 6 },
    wash: 'rgba(10,16,34,0.34)',
    night: true,
    rain: true,
    gripMul: 0.88,
    palette: {
      sand: '#5f6f60', sandDark: '#4d5c4f', rock: '#4b5158', rockDark: '#363c44',
      rockLight: '#626a72', asphalt: '#31363d', asphaltEdge: '#23272d',
      kerbA: '#d3dade', kerbB: '#a33327', river: '#3d6e8c', riverDeep: '#2a5269',
      bridge: '#6b4e33', bridgeDark: '#4f3a24', cactus: '#3e6b4a', scrub: '#5a6b42',
    },
  },
];
