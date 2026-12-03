// rng.js — deterministic seeded random numbers (mulberry32) plus small helpers.
// Everything random in the game flows through here so a seed always
// reproduces the same scenery, AI personalities and screenshot scenes.

function makeRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A tiny bundle of convenience wrappers around one rng stream.
function rngKit(seed) {
  const next = makeRng(seed);
  return {
    next,
    range(min, max) {
      return min + next() * (max - min);
    },
    int(min, max) {
      return Math.floor(min + next() * (max - min + 1));
    },
    pick(list) {
      return list[Math.floor(next() * list.length)];
    },
    chance(p) {
      return next() < p;
    },
  };
}

// Read the ?seed= query parameter (used by screenshot scenes and replays).
function seedFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const raw = parseInt(params.get('seed') || '', 10);
  return Number.isFinite(raw) ? raw : 20261203;
}
