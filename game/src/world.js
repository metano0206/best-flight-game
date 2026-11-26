// world.js — the island of Tailwind Circuit: terrain height and colour,
// the ring course, the storm cells and the home runway.
//
// Coordinates are metres. x grows east, z grows south, y is altitude.
// Heading 0 flies north (toward -z). Everything is deterministic: a seeded
// generator lays out the course so every pilot flies the same island.

// mulberry32: small seeded PRNG so the island never changes between runs.
export function seededRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Rolling hills: a handful of gaussian bumps inside the island rim.
const HILLS = [
  { x: -420, z: -980, r: 520, h: 150 },
  { x: 380, z: -1150, r: 460, h: 166 },
  { x: -80, z: -420, r: 380, h: 96 },
  { x: 640, z: -360, r: 420, h: 128 },
  { x: -760, z: -260, r: 430, h: 118 },
  { x: 120, z: -1650, r: 560, h: 182 },
  { x: -980, z: -1250, r: 480, h: 158 },
  { x: 900, z: -1080, r: 470, h: 160 },
];
const ISLAND = { x: 0, z: -800, r: 1750 };

// The home strip: a flat runway on the south shore, aligned north-south.
export const RUNWAY = { x: 0, zNear: 1080, zFar: 700, width: 46, altitude: 3 };

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Height of the ground at a point. The sea sits at y = 0; the island
// rises out of it and the runway apron is graded flat.
export function terrainHeight(x, z) {
  const dIsland = Math.hypot(x - ISLAND.x, z - ISLAND.z);
  const shore = smoothstep(ISLAND.r, ISLAND.r - 620, dIsland); // 1 inland, 0 at sea
  let h = -7 + shore * 12;
  for (const hill of HILLS) {
    const d = Math.hypot(x - hill.x, z - hill.z);
    h += hill.h * Math.exp(-(d * d) / (hill.r * hill.r)) * shore;
  }
  // Soft cap: overlapping hills compress toward a green ceiling, so the
  // range stays forested instead of stacking into a snowfield.
  h = 208 * Math.tanh(h / 208);
  // Grade the runway strip and its apron flat.
  const dx = Math.abs(x - RUNWAY.x);
  const inStrip = dx < 90 && z > RUNWAY.zFar - 130 && z < RUNWAY.zNear + 130;
  if (inStrip) {
    const flat = smoothstep(90, 26, dx);
    h = h * (1 - flat) + RUNWAY.altitude * flat;
  }
  return h;
}

// Patchwork fields: a coarse hash grid so farmland reads as fields.
function fieldPatch(x, z) {
  const gx = Math.floor(x / 130);
  const gz = Math.floor(z / 130);
  const n = Math.sin(gx * 127.1 + gz * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

// Ground colour at a point, by height and patch. Returns [r, g, b].
export function terrainColor(x, z) {
  const h = terrainHeight(x, z);
  if (h < 0.4) {
    const deep = Math.min(1, Math.max(0, (0.4 - h) / 8));
    return [52 + 20 * (1 - deep), 106 + 26 * (1 - deep), 148 + 30 * (1 - deep)];
  }
  if (h < 1.05) return [233, 229, 198]; // foam-washed shoreline
  if (h < 2.2) return [216, 192, 128]; // sand
  const patch = fieldPatch(x, z);
  if (h < 46) {
    // Farmland patchwork near the coast.
    if (patch < 0.34) return [126, 168, 74];
    if (patch < 0.55) return [178, 158, 84];
    if (patch < 0.78) return [102, 150, 66];
    return [150, 132, 70];
  }
  if (h < 105) return patch < 0.5 ? [74, 116, 58] : [64, 104, 52]; // meadow
  if (h < 168) return [58, 92, 50]; // forest
  return [110, 106, 98]; // high rocky tops
}

// The ring course: ten gates arcing around the island, then home.
// Each ring: centre position, radius in metres, and the heading of travel.
export function createCourse() {
  const rand = seededRandom(20261126);
  const rings = [];
  const legs = [
    { x: 0, z: 240, alt: 150 },
    { x: -330, z: -180, alt: 185 },
    { x: -620, z: -640, alt: 230 },
    { x: -420, z: -1120, alt: 265 },
    { x: 40, z: -1380, alt: 285 },
    { x: 520, z: -1180, alt: 250 },
    { x: 700, z: -700, alt: 215 },
    { x: 520, z: -240, alt: 185 },
    { x: 180, z: 60, alt: 160 },
    { x: -60, z: 330, alt: 140 },
  ];
  legs.forEach((leg, i) => {
    rings.push({
      index: i,
      x: leg.x + (rand() - 0.5) * 30,
      y: leg.alt,
      z: leg.z + (rand() - 0.5) * 30,
      radius: 27,
      state: 'waiting', // waiting | next | passed | missed
    });
  });
  // Each gate faces along the course: direction from the previous gate
  // to the next, so a ring seen side-on foreshortens like a real gate.
  rings.forEach((ring, i) => {
    const prev = rings[Math.max(0, i - 1)];
    const next = rings[Math.min(rings.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    ring.dirX = dx / len;
    ring.dirZ = dz / len;
  });
  return rings;
}

// Storm cells: dark weather parked near the course. Flying through one
// shakes the airframe and costs damage.
export function createStorms() {
  return [
    { x: -520, z: -880, y: 250, radius: 120 },
    { x: 300, z: -1250, y: 275, radius: 130 },
    { x: 640, z: -480, y: 205, radius: 105 },
    { x: -330, z: -430, y: 185, radius: 100 },
    { x: 120, z: -820, y: 260, radius: 150 },
  ];
}

// Ordinary fair-weather clouds, scattered high and wide.
export function createClouds() {
  const rand = seededRandom(777);
  const clouds = [];
  for (let i = 0; i < 42; i++) {
    clouds.push({
      x: (rand() - 0.5) * 5200,
      y: 330 + rand() * 260,
      z: -2600 + rand() * 4600,
      size: 60 + rand() * 130,
    });
  }
  return clouds;
}
