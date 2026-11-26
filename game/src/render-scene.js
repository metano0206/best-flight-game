// render-scene.js — the world through the windscreen: sky, sea, the
// island's patchwork terrain, the ring course, storm cells and the home
// runway, all projected from a chase camera that follows the aeroplane.

import { PHASE } from './flight-model.js';
import { RUNWAY, terrainColor, terrainHeight } from './world.js';

const FOG = [207, 224, 238];
const SEA = [58, 110, 150];

// Build the camera that trails the plane: behind, a little above,
// pitching and rolling with it but lazier, so the world feels steady.
// On the final approach the camera levels off further, holding the
// runway steadier in the frame while the aeroplane settles.
export function createCamera(plane, phase) {
  const fx = Math.sin(plane.heading);
  const fz = -Math.cos(plane.heading);
  const pos = {
    x: plane.x - fx * 19,
    y: plane.y + 7.5,
    z: plane.z - fz * 19,
  };
  const pitch = plane.pitch * 0.55 + 0.05;
  const roll = plane.bank * (phase === PHASE.FINAL ? 0.3 : 0.45);
  // Orthonormal basis: fwd, right, up.
  const fwd = {
    x: Math.sin(plane.heading) * Math.cos(pitch),
    y: Math.sin(pitch),
    z: -Math.cos(plane.heading) * Math.cos(pitch),
  };
  let right = { x: Math.cos(plane.heading), y: 0, z: Math.sin(plane.heading) };
  let up = cross(right, fwd);
  // Roll the right/up pair around the forward axis.
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const rolledRight = add(scale(right, cr), scale(up, sr));
  const rolledUp = add(scale(right, -sr), scale(up, cr));
  right = rolledRight;
  up = rolledUp;
  return { pos, fwd, right, up, pitch, roll };
}

function cross(a, b) {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}
function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}
function scale(a, s) {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

// Project a world point. Returns {x, y, depth, scale} or null when the
// point sits behind the camera.
export function projectPoint(cam, focal, w, h, x, y, z) {
  const dx = x - cam.pos.x;
  const dy = y - cam.pos.y;
  const dz = z - cam.pos.z;
  const cz = dx * cam.fwd.x + dy * cam.fwd.y + dz * cam.fwd.z;
  if (cz < 4) return null;
  const cx = dx * cam.right.x + dy * cam.right.y + dz * cam.right.z;
  const cy = dx * cam.up.x + dy * cam.up.y + dz * cam.up.z;
  return { x: w / 2 + (cx / cz) * focal, y: h / 2 - (cy / cz) * focal, depth: cz, scale: focal / cz };
}

function mixFog(rgb, depth) {
  const f = Math.min(0.72, Math.pow(depth / 4300, 1.25));
  return `rgb(${Math.round(rgb[0] + (FOG[0] - rgb[0]) * f)},${Math.round(
    rgb[1] + (FOG[1] - rgb[1]) * f,
  )},${Math.round(rgb[2] + (FOG[2] - rgb[2]) * f)})`;
}

// The whole scene, back to front. `view` is {ctx, w, h, focal}.
export function drawScene(view, sortie, world, time) {
  const { ctx, w, h, focal } = view;
  const plane = sortie.plane;
  const cam = createCamera(plane, sortie.phase);
  view.cam = cam;

  drawSky(view, cam, time);
  drawTerrain(view, cam);
  drawGroundShadow(view, cam, plane);
  drawRunway(view, cam, sortie);

  // Everything that floats, far to near, in one sorted pass.
  const items = [];
  for (const cloud of world.clouds) items.push({ kind: 'cloud', x: cloud.x, y: cloud.y, z: cloud.z, size: cloud.size, dark: false });
  for (const storm of world.storms) items.push({ kind: 'cloud', x: storm.x, y: storm.y, z: storm.z, size: storm.radius * 0.85, dark: true });
  for (const ring of sortie.rings) items.push({ kind: 'ring', x: ring.x, y: ring.y, z: ring.z, ring });
  for (const spark of sortie.particles ?? []) items.push({ kind: 'spark', x: spark.x, y: spark.y, z: spark.z, spark });
  items.sort((a, b) => depthOf(cam, b) - depthOf(cam, a));
  for (const item of items) {
    if (item.kind === 'cloud') drawCloud(view, cam, item, time);
    else if (item.kind === 'spark') drawGateSpark(view, cam, item.spark, sortie);
    else drawRing(view, cam, item.ring, sortie, time);
  }

  if (plane.shake > 0.2) drawStormMood(view, world, time, plane.shake);
  if (plane.shake > 0.35) drawRain(view, time, plane.shake);
}

// How hard the lightning is firing at a given clock time: a sharp pulse
// train, so a frozen screenshot either catches a strike or it does not.
export function lightningIntensity(time) {
  return Math.pow(0.5 + 0.5 * Math.sin(time * 2.1 + 1.05), 18);
}

// Inside a cell the world dims to blue-grey, and a lightning strike
// washes the whole frame pale for an instant. The aeroplane and HUD are
// drawn after this, so they stay readable on top of the weather.
function drawStormMood(view, world, time, shake) {
  const { ctx, w, h } = view;
  ctx.fillStyle = `rgba(36,50,72,${0.3 * shake})`;
  ctx.fillRect(0, 0, w, h);
  const bolt = lightningIntensity(time);
  if (bolt < 0.22) return;
  // The wash is kept gentle: the strike should light the scene, not
  // bleach it — the HUD and the aeroplane must stay readable through it.
  ctx.fillStyle = `rgba(216,230,255,${0.26 * bolt})`;
  ctx.fillRect(0, 0, w, h);
  // The bolt itself: a jagged tear from the nearest cell's heart down
  // toward the ground, re-drawn from a per-strike seed so it flickers.
  const cam = view.cam;
  if (!cam) return;
  let nearest = null;
  let nearestDepth = Infinity;
  for (const storm of world.storms) {
    const d = depthOf(cam, storm);
    if (d > 0 && d < nearestDepth) {
      nearest = storm;
      nearestDepth = d;
    }
  }
  if (!nearest) return;
  const top = projectPoint(cam, view.focal, w, h, nearest.x, nearest.y + 30, nearest.z);
  const foot = projectPoint(cam, view.focal, w, h, nearest.x + 60, 0, nearest.z + 40);
  if (!top || !foot) return;
  // Keep the tear of light off the aeroplane's silhouette at centre:
  // a strike that lands behind the plane reads as a flash on the
  // airframe and muddies its outline, so step it sideways on screen.
  if (Math.abs(top.x - w / 2) < 210) {
    const shift = top.x < w / 2 ? -200 : 200;
    top.x += shift;
    foot.x += shift;
  }
  const seed = Math.floor(time * 7) * 131.7;
  ctx.save();
  ctx.strokeStyle = `rgba(240,246,255,${0.85 * bolt})`;
  ctx.shadowColor = '#cfe2ff';
  ctx.shadowBlur = 16;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  const steps = 6;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const jitter = Math.sin(seed + i * 57.3) * 26 * (1 - Math.abs(t - 0.5));
    ctx.lineTo(top.x + (foot.x - top.x) * t + jitter, top.y + (foot.y - top.y) * t);
  }
  ctx.stroke();
  ctx.restore();
}

// One gold spark from a gate burst: a glowing dot that shrinks and
// fades over its short life.
function drawGateSpark(view, cam, spark, sortie) {
  const { ctx, focal, w, h } = view;
  const p = projectPoint(cam, focal, w, h, spark.x, spark.y, spark.z);
  if (!p) return;
  const age = sortie.elapsed - spark.born;
  const life = Math.max(0, 1 - age / 0.9);
  const r = Math.max(1, p.scale * 0.55 * life + 0.8);
  ctx.save();
  ctx.globalAlpha = life;
  ctx.fillStyle = '#ffe066';
  ctx.shadowColor = '#ffae00';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function depthOf(cam, p) {
  return (p.x - cam.pos.x) * cam.fwd.x + (p.y - cam.pos.y) * cam.fwd.y + (p.z - cam.pos.z) * cam.fwd.z;
}

function drawSky(view, cam, time) {
  const { ctx, w, h } = view;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#2c63a8');
  grad.addColorStop(0.45, '#6ea3d4');
  grad.addColorStop(0.72, '#c3dcee');
  grad.addColorStop(1, '#e8f1f8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Sea base: fill below the horizon line (projected, so it follows
  // the camera's pitch and roll) with far-fogged water, so the terrain
  // fan always lands on haze, never on a hard edge.
  const hl = projectPoint(cam, view.focal, w, h, cam.pos.x + cam.fwd.x * 6000 - cam.right.x * 4200, 0, cam.pos.z + cam.fwd.z * 6000 - cam.right.z * 4200);
  const hr = projectPoint(cam, view.focal, w, h, cam.pos.x + cam.fwd.x * 6000 + cam.right.x * 4200, 0, cam.pos.z + cam.fwd.z * 6000 + cam.right.z * 4200);
  ctx.fillStyle = mixFog(SEA, 4300);
  if (hl && hr) {
    ctx.beginPath();
    ctx.moveTo(hl.x, hl.y);
    ctx.lineTo(hr.x, hr.y);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillRect(0, h * 0.42, w, h * 0.58);
  }

  // Sun: a fixed direction in the world, drawn when it is ahead.
  const sunDir = { x: -0.42, y: 0.52, z: -0.74 };
  const p = projectPoint(cam, view.focal, w, h, cam.pos.x + sunDir.x * 5000, cam.pos.y + sunDir.y * 5000, cam.pos.z + sunDir.z * 5000);
  if (p) {
    const glow = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 150);
    glow.addColorStop(0, 'rgba(255,246,200,0.95)');
    glow.addColorStop(0.25, 'rgba(255,238,170,0.45)');
    glow.addColorStop(1, 'rgba(255,238,170,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(p.x - 160, p.y - 160, 320, 320);
    ctx.fillStyle = '#fff7cf';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 17, 0, Math.PI * 2);
    ctx.fill();
  }
  void time;
}

// Terrain as a fan of coloured quads laid over the ground ahead.
const ROW_DISTANCES = [26, 45, 75, 120, 185, 280, 410, 600, 860, 1220, 1720, 2400, 3300, 4400, 6100];
const COL_FRACTIONS = [-1.5, -1.1, -0.8, -0.58, -0.4, -0.25, -0.12, 0, 0.12, 0.25, 0.4, 0.58, 0.8, 1.1, 1.5];

function drawTerrain(view, cam) {
  const { ctx, w, h, focal } = view;
  const grid = ROW_DISTANCES.map((dist) =>
    COL_FRACTIONS.map((frac) => {
      const lat = frac * dist * 1.08;
      const x = cam.pos.x + cam.fwd.x * dist + cam.right.x * lat;
      const z = cam.pos.z + cam.fwd.z * dist + cam.right.z * lat;
      const y = terrainHeight(x, z);
      const p = projectPoint(cam, focal, w, h, x, y, z);
      return { p, x, z, y };
    }),
  );
  for (let r = ROW_DISTANCES.length - 2; r >= 0; r--) {
    for (let c = 0; c < COL_FRACTIONS.length - 1; c++) {
      const a = grid[r][c];
      const b = grid[r][c + 1];
      const d2 = grid[r + 1][c + 1];
      const d1 = grid[r + 1][c];
      if (!a.p || !b.p || !d1.p || !d2.p) continue;
      const cx = (a.x + d2.x) / 2;
      const cz = (a.z + d2.z) / 2;
      const depth = (a.p.depth + d2.p.depth) / 2;
      // Slope shading: the sun sits to the west, so a face that falls
      // away eastward darkens and one that rises toward the light
      // brightens. It gives the mid-ground ridges a relief the flat
      // patchwork lacks, while the fog still flattens the far layers.
      const westH = (a.y + d1.y) / 2;
      const eastH = (b.y + d2.y) / 2;
      const shade = 1 - Math.max(-0.09, Math.min(0.09, (westH - eastH) * 0.0035));
      const base = terrainColor(cx, cz);
      const lit = [
        Math.min(255, base[0] * shade),
        Math.min(255, base[1] * shade),
        Math.min(255, base[2] * shade),
      ];
      ctx.fillStyle = mixFog(lit, depth);
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y);
      ctx.lineTo(b.p.x, b.p.y);
      ctx.lineTo(d2.p.x, d2.p.y);
      ctx.lineTo(d1.p.x, d1.p.y);
      ctx.closePath();
      ctx.fill();
    }
  }
}

// A soft blob under the plane so its height reads at a glance.
function drawGroundShadow(view, cam, plane) {
  const { ctx, focal, w, h } = view;
  const gy = terrainHeight(plane.x, plane.z);
  const p = projectPoint(cam, focal, w, h, plane.x, gy + 0.4, plane.z);
  if (!p) return;
  const heightAbove = Math.max(4, plane.y - gy);
  const rx = Math.min(90, (26 / p.depth) * focal * 0.5 + 8);
  const alpha = Math.max(0.05, 0.34 - heightAbove / 700);
  ctx.fillStyle = `rgba(10,20,16,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, rx * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
}

function groundQuad(view, cam, halfWidth, zNear, zFar, y, fill) {
  const { ctx, focal, w, h } = view;
  const corners = [
    projectPoint(cam, focal, w, h, RUNWAY.x - halfWidth, y, zNear),
    projectPoint(cam, focal, w, h, RUNWAY.x + halfWidth, y, zNear),
    projectPoint(cam, focal, w, h, RUNWAY.x + halfWidth, y, zFar),
    projectPoint(cam, focal, w, h, RUNWAY.x - halfWidth, y, zFar),
  ];
  if (corners.some((c) => !c)) return false;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
  ctx.closePath();
  ctx.fill();
  return true;
}

function drawRunway(view, cam, sortie) {
  const { ctx, focal, w, h } = view;
  const y = RUNWAY.altitude + 0.25;
  const hw = RUNWAY.width / 2;
  // Concrete apron first, then the asphalt strip on top of it.
  groundQuad(view, cam, hw + 13, RUNWAY.zNear + 26, RUNWAY.zFar - 26, y - 0.05, '#77796e');
  if (!groundQuad(view, cam, hw, RUNWAY.zNear, RUNWAY.zFar, y, '#3d4147')) return;

  // Threshold bars across the near end.
  ctx.strokeStyle = 'rgba(245,245,240,0.95)';
  for (const off of [-0.66, -0.22, 0.22, 0.66]) {
    const a = projectPoint(cam, focal, w, h, RUNWAY.x + off * hw, y, RUNWAY.zNear - 6);
    const b = projectPoint(cam, focal, w, h, RUNWAY.x + off * hw, y, RUNWAY.zNear - 34);
    if (!a || !b) continue;
    ctx.lineWidth = Math.max(1.4, a.scale * 1.5);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  // Centreline dashes.
  for (let i = 0; i < 7; i++) {
    const z0 = RUNWAY.zNear - 58 - i * 46;
    const a = projectPoint(cam, focal, w, h, RUNWAY.x, y, z0);
    const b = projectPoint(cam, focal, w, h, RUNWAY.x, y, z0 - 24);
    if (!a || !b) continue;
    ctx.lineWidth = Math.max(1.7, a.scale * 1.0);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  // Edge lights, lit amber.
  for (let i = 0; i <= 8; i++) {
    const z = RUNWAY.zNear - i * 47;
    for (const side of [-1, 1]) {
      const p = projectPoint(cam, focal, w, h, RUNWAY.x + side * (hw + 3), y + 0.4, z);
      if (!p) continue;
      const r = Math.max(1.3, p.scale * 0.62);
      ctx.fillStyle = '#ffca6a';
      ctx.shadowColor = '#ffb84d';
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  // Approach lights: a white centreline trail reaching out from the
  // threshold toward an arriving aeroplane.
  for (let i = 0; i < 5; i++) {
    const p = projectPoint(cam, focal, w, h, RUNWAY.x, y + 0.4, RUNWAY.zNear + 34 + i * 32);
    if (!p) continue;
    const r = Math.max(1.4, p.scale * 0.68);
    ctx.fillStyle = '#f4f9ff';
    ctx.shadowColor = '#dfeaff';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  drawPapiLights(view, cam, sortie);
}

// PAPI: four boxes beside the threshold that burn white or red by the
// aeroplane's height against a 4.5° glidepath — two white, two red is
// on the slope. Off the final leg they idle at two-and-two.
function drawPapiLights(view, cam, sortie) {
  const { ctx, focal, w, h } = view;
  const y = RUNWAY.altitude + 0.9;
  let whites = 2;
  if (sortie && sortie.phase === PHASE.FINAL) {
    const plane = sortie.plane;
    const dist = Math.max(40, plane.z - RUNWAY.zNear);
    const idealY = RUNWAY.altitude + dist * Math.tan((4.5 * Math.PI) / 180);
    const diff = plane.y - idealY;
    whites = diff > 12 ? 4 : diff > 4 ? 3 : diff > -4 ? 2 : diff > -12 ? 1 : 0;
  }
  for (let i = 0; i < 4; i++) {
    const p = projectPoint(cam, focal, w, h, RUNWAY.x - RUNWAY.width / 2 - 9 - i * 4, y, RUNWAY.zNear - 16);
    if (!p) continue;
    const white = i < whites;
    const color = white ? '#fff6da' : '#ff4b3e';
    const r = Math.max(1.6, p.scale * 0.78);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
}

// A gate in the sky. The next one burns gold; flown ones fade green.
// Gates that are neither next nor near stay quiet: a waiting gate close
// beside the camera would otherwise swell into a huge pale ellipse at
// the frame's edge and shout over the one gate that matters.
function drawRing(view, cam, ring, sortie, time) {
  const { ctx, focal, w, h } = view;
  const p = projectPoint(cam, focal, w, h, ring.x, ring.y, ring.z);
  if (!p || p.depth > 3800) return;
  let radiusPx = (ring.radius / p.depth) * focal;
  if (radiusPx < 3) return;
  const isNext = ring.state === 'next';
  let fade = 1;
  if (ring.state === 'waiting') {
    radiusPx = Math.min(radiusPx, 50);
    fade = p.depth > 1500 ? Math.max(0.3, 1 - (p.depth - 1500) / 2200) : 0.62;
  } else if (ring.state === 'passed') {
    fade = p.depth > 1200 ? Math.max(0.18, 1 - (p.depth - 1200) / 1800) : 1;
  }
  const pulse = isNext ? 1 + Math.sin(time * 5) * 0.05 : 1;
  const r = radiusPx * pulse;
  // Foreshorten by how squarely the gate faces the camera: a gate seen
  // side-on reads as a slit, head-on as a full circle.
  let vx = cam.pos.x - ring.x;
  let vz = cam.pos.z - ring.z;
  const vl = Math.hypot(vx, vz) || 1;
  vx /= vl;
  vz /= vl;
  const facing = Math.abs(vx * (ring.dirX ?? 0) + vz * (ring.dirZ ?? 1));
  const rx = r * Math.max(0.2, facing);
  let stroke = 'rgba(150,215,250,0.8)';
  let glow = null;
  if (isNext) {
    stroke = '#ffd34d';
    glow = '#ffae00';
  } else if (ring.state === 'passed') {
    stroke = 'rgba(96,230,140,0.55)';
  }
  ctx.save();
  ctx.globalAlpha = fade;
  if (isNext) {
    // Inner glow: a soft gold disc inside the gate so the target reads
    // as a place to fly *through*, not just a line in the sky.
    const inner = ctx.createRadialGradient(p.x, p.y, r * 0.1, p.x, p.y, r);
    inner.addColorStop(0, 'rgba(255,214,90,0.12)');
    inner.addColorStop(0.75, 'rgba(255,190,60,0.05)');
    inner.addColorStop(1, 'rgba(255,190,60,0)');
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rx, r, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 22;
  }
  ctx.strokeStyle = stroke;
  ctx.lineWidth = Math.max(2.5, r * 0.14);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, r, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  if (isNext) {
    // A bright core line on the rim, so the gate burns against the sky.
    ctx.strokeStyle = 'rgba(255,246,205,0.95)';
    ctx.lineWidth = Math.max(1.2, r * 0.05);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rx, r, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Sparkles travelling the rim, like the gate is charged.
    ctx.fillStyle = '#fff3b0';
    ctx.shadowColor = '#ffae00';
    ctx.shadowBlur = 9;
    for (let i = 0; i < 6; i++) {
      const a = time * 1.7 + (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(a) * rx, p.y + Math.sin(a) * r, Math.max(1.4, r * 0.045), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
  }
  ctx.strokeStyle = 'rgba(20,40,60,0.35)';
  ctx.lineWidth = Math.max(1, r * 0.045);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx + Math.max(1.5, r * 0.08), r + Math.max(1.5, r * 0.08), 0, 0, Math.PI * 2);
  ctx.stroke();
  if (isNext) {
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(2, r * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Clouds are billboards: a cluster of soft ellipses at a world point.
function drawCloud(view, cam, item, time) {
  const { ctx, focal, w, h } = view;
  const p = projectPoint(cam, focal, w, h, item.x, item.y, item.z);
  if (!p || p.depth > 4600) return;
  const s = Math.min(290, (item.size / p.depth) * focal);
  if (s < 4) return;
  const base = item.dark ? '86,96,116' : '255,255,255';
  // Inside a cell at arm's length the mass fades: rain and shake carry
  // the storm there, and a solid smudge would only hide the aeroplane.
  const nearFade = item.dark ? Math.min(1, Math.max(0.3, p.depth / 520)) : 1;
  const puffs = 9;
  for (let i = 0; i < puffs; i++) {
    const ang = (i / puffs) * Math.PI * 2 + item.x * 0.01;
    const off = s * 0.36;
    const px = p.x + Math.cos(ang) * off;
    const py = p.y + Math.sin(ang) * off * 0.3 - s * 0.05;
    const pr = s * (0.36 + ((i * 37) % 10) / 30);
    const grad = ctx.createRadialGradient(px, py, pr * 0.1, px, py, pr);
    grad.addColorStop(0, `rgba(${base},${(item.dark ? 0.5 : 0.55) * nearFade})`);
    grad.addColorStop(1, `rgba(${base},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }
  if (item.dark) {
    // A darker heart so the cell reads as weather, not smoke.
    const grad = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, s * 0.36);
    grad.addColorStop(0, `rgba(52,60,76,${0.36 * nearFade})`);
    grad.addColorStop(1, 'rgba(52,60,76,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, s * 0.36, 0, Math.PI * 2);
    ctx.fill();
  }
  void time;
}

// Rain streaks while the airframe is being beaten by a storm cell;
// the harder the cell hits, the thicker the rain drives.
function drawRain(view, time, shake = 1) {
  const { ctx, w, h } = view;
  ctx.strokeStyle = `rgba(210,230,245,${0.3 + 0.25 * shake})`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  const streaks = Math.round(110 + shake * 170);
  for (let i = 0; i < streaks; i++) {
    const seed = i * 173.3;
    const x = ((seed * 7 + time * 620) % (w + 80)) - 40;
    const y = ((seed * 13 + time * 980) % (h + 60)) - 30;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 7, y + 22);
  }
  ctx.stroke();
}
