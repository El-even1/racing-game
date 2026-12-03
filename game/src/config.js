// DUSTLINE GP — shared constants: the canvas, the race format, the car roster
// and the canyon palette. Every other module reads its numbers from here.

export const VIEW = { width: 1280, height: 800 };

export const RACE = {
  laps: 3,
  racers: 8,
  countdownSeconds: 3,
  // World units per second are turned into the speedometer's km/h by this.
  kmhPerUnit: 0.92,
};

export const STEP = 1 / 60;

/** The eight entrants: paint, trim and the small handling differences between them. */
export const ROSTER = [
  { name: 'YOU', paint: '#e33f2e', trim: '#ffd23e', topSpeed: 306, accel: 218, grip: 7.4 },
  { name: 'VERA', paint: '#2e7fe3', trim: '#ffffff', topSpeed: 300, accel: 210, grip: 7.1 },
  { name: 'MILO', paint: '#37b24d', trim: '#ffe066', topSpeed: 297, accel: 214, grip: 7.2 },
  { name: 'SABLE', paint: '#343a40', trim: '#ff922b', topSpeed: 302, accel: 206, grip: 7.0 },
  { name: 'PILAR', paint: '#f2f2f2', trim: '#e33f2e', topSpeed: 295, accel: 216, grip: 7.3 },
  { name: 'OTTO', paint: '#ff922b', trim: '#343a40', topSpeed: 299, accel: 208, grip: 6.9 },
  { name: 'NIXA', paint: '#9775fa', trim: '#e7f5ff', topSpeed: 301, accel: 209, grip: 7.15 },
  { name: 'DUKE', paint: '#ffd23e', trim: '#212529', topSpeed: 296, accel: 212, grip: 7.05 },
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
