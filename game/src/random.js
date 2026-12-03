// A tiny seeded random source (mulberry32). The canyon's decoration layout and
// the rivals' small variations come from one seed, so a given seed always
// builds the same world — the screenshot scenes rely on that.

export function makeRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random float in [min, max) drawn from `next`. */
export function range(next, min, max) {
  return min + next() * (max - min);
}

/** A random integer in [min, max] drawn from `next`. */
export function rangeInt(next, min, max) {
  return Math.floor(range(next, min, max + 1));
}
