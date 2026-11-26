// hud.js — everything the pilot reads: the HUD strip across the top
// (altitude, speed, heading, score, fuel and damage), the guidance
// chevron to the next objective, banners and score popups, and the lit
// instrument panel along the bottom of the screen.

import { PHASE, flightRating, toFeet, toHeadingDeg, toKnots } from './flight-model.js';
import { RUNWAY } from './world.js';
import { projectPoint } from './render-scene.js';

const INK = '#eaf4ff';
const AMBER = '#ffc45e';
const LCD = 'rgba(8,22,34,0.72)';

// --- top strip -------------------------------------------------------

export function drawHud(ctx, view, sortie) {
  const p = sortie.plane;
  drawReadout(ctx, 20, 20, 'ALT', `${toFeet(p.y)} FT`);
  drawReadout(ctx, 182, 20, 'SPD', `${toKnots(p.speed)} KT`);
  drawReadout(ctx, 344, 20, 'HDG', `${String(toHeadingDeg(p.heading)).padStart(3, '0')}°`);

  // Score and progress, centred.
  ctx.textAlign = 'center';
  ctx.fillStyle = LCD;
  roundRect(ctx, view.w / 2 - 140, 20, 280, 62, 8);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = '700 26px system-ui, sans-serif';
  ctx.fillText(`SCORE ${sortie.score}`, view.w / 2, 50);
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillStyle = AMBER;
  const pad2 = (n) => String(n).padStart(2, '0');
  let progress =
    sortie.phase === PHASE.FINAL || sortie.phase === PHASE.LANDED
      ? 'ALL RINGS FLOWN'
      : `RING ${pad2(Math.min(sortie.nextRing + 1, sortie.rings.length))} / ${pad2(sortie.rings.length)}`;
  if (sortie.combo >= 2 && sortie.phase === PHASE.FLYING) progress += `  ·  COMBO ×${sortie.combo}`;
  ctx.fillText(progress, view.w / 2, 72);

  // On the final leg the strip itself becomes the message.
  if (sortie.phase === PHASE.FINAL) {
    ctx.font = '800 17px system-ui, sans-serif';
    const label = 'FINAL APPROACH';
    const tw = ctx.measureText(label).width + 36;
    ctx.fillStyle = 'rgba(10,38,24,0.8)';
    roundRect(ctx, view.w / 2 - tw / 2, 146, tw, 30, 8);
    ctx.fill();
    ctx.strokeStyle = '#57d977';
    ctx.lineWidth = 1.6;
    roundRect(ctx, view.w / 2 - tw / 2, 146, tw, 30, 8);
    ctx.stroke();
    ctx.fillStyle = '#a9f2bd';
    ctx.fillText(label, view.w / 2, 168);
  }

  drawBar(ctx, view.w - 296, 26, 'FUEL', p.fuel, p.fuel < 25 ? '#ff5347' : '#57d977');
  drawBar(ctx, view.w - 296, 54, 'HULL', 100 - p.damage, p.damage > 55 ? '#ff5347' : '#ffc45e');

  if (sortie.message) {
    ctx.font = '700 21px system-ui, sans-serif';
    const tw = ctx.measureText(sortie.message).width + 44;
    ctx.fillStyle = 'rgba(10,24,38,0.78)';
    roundRect(ctx, view.w / 2 - tw / 2, 96, tw, 38, 8);
    ctx.fill();
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(sortie.message, view.w / 2, 122);
  }
  ctx.textAlign = 'left';
}

function drawReadout(ctx, x, y, label, value) {
  ctx.fillStyle = LCD;
  roundRect(ctx, x, y, 150, 62, 8);
  ctx.fill();
  ctx.fillStyle = AMBER;
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText(label, x + 13, y + 20);
  ctx.fillStyle = INK;
  ctx.font = '700 29px system-ui, sans-serif';
  ctx.fillText(value, x + 13, y + 52);
}

function drawBar(ctx, x, y, label, pct, color) {
  ctx.fillStyle = LCD;
  roundRect(ctx, x, y - 4, 260, 24, 6);
  ctx.fill();
  ctx.fillStyle = '#ffd34d';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText(label, x + 12, y + 11);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, x + 58, y + 1, 160, 13, 4);
  ctx.fill();
  ctx.fillStyle = color;
  if (pct > 0.5) {
    roundRect(ctx, x + 58, y + 1, 160 * Math.max(0, Math.min(1, pct / 100)), 13, 4);
    ctx.fill();
  }
  ctx.fillStyle = INK;
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText(`${Math.round(pct)}`, x + 228, y + 12);
}

// --- centre: reticle, guidance, popups, warnings ---------------------

export function drawGuidance(ctx, view, sortie, time) {
  const { w, h } = view;
  const p = sortie.plane;
  // Reticle.
  ctx.strokeStyle = 'rgba(230,245,255,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.44, 13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 24, h * 0.44);
  ctx.lineTo(w / 2 - 17, h * 0.44);
  ctx.moveTo(w / 2 + 17, h * 0.44);
  ctx.lineTo(w / 2 + 24, h * 0.44);
  ctx.stroke();

  // Chevron toward the objective (next ring, or the runway on final).
  const target =
    sortie.phase === PHASE.FINAL
      ? { x: RUNWAY.x, y: 30, z: (RUNWAY.zNear + RUNWAY.zFar) / 2 }
      : sortie.rings[sortie.nextRing];
  if (target && (sortie.phase === PHASE.FLYING || sortie.phase === PHASE.FINAL)) {
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const dist = Math.round(Math.hypot(dx, dz));
    const worldBearing = Math.atan2(dx, -dz);
    let rel = worldBearing - p.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const ax = w / 2 + Math.sin(rel) * 86;
    const ay = h * 0.44 - Math.cos(rel) * 86;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(rel);
    ctx.fillStyle = sortie.phase === PHASE.FINAL ? '#7df0a0' : '#ffd34d';
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(8, 8);
    ctx.lineTo(0, 3);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(8,22,34,0.66)';
    const label = `${dist} m`;
    ctx.font = '600 13px system-ui, sans-serif';
    const tw = ctx.measureText(label).width + 16;
    roundRect(ctx, w / 2 - tw / 2, h * 0.44 + 122, tw, 20, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(234,244,255,0.95)';
    ctx.textAlign = 'center';
    ctx.fillText(label, w / 2, h * 0.44 + 137);
    ctx.textAlign = 'left';
  }

  // Floating score popups at the rings they were earned on.
  for (const pop of sortie.popups) {
    if (!view.cam) continue;
    const age = sortie.elapsed - pop.born;
    const sp = projectPoint(view.cam, view.focal, w, h, pop.x, pop.y + age * 14, pop.z);
    if (!sp) continue;
    ctx.globalAlpha = Math.max(0, 1 - age / 1.6);
    // A soft dark halo keeps the gold lettering legible over bright
    // sky and pale terrain alike; the bonus line sits a step down the
    // hierarchy — smaller, paler — under the award it belongs to.
    ctx.shadowColor = 'rgba(8,18,28,0.65)';
    ctx.shadowBlur = 7;
    if (pop.style === 'bonus') {
      ctx.fillStyle = '#ffd9a0';
      ctx.font = '700 19px system-ui, sans-serif';
    } else {
      ctx.fillStyle = '#ffe066';
      ctx.font = '800 27px system-ui, sans-serif';
    }
    ctx.textAlign = 'center';
    ctx.fillText(pop.text, sp.x, sp.y);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  // Warnings. On final they drop a row so they clear the
  // FINAL APPROACH pill the HUD hangs under the message banner.
  ctx.textAlign = 'center';
  const warnShift = sortie.phase === PHASE.FINAL ? 30 : 0;
  if (p.speed < 27 && sortie.phase === PHASE.FLYING) {
    blinkText(ctx, w / 2, 168 + warnShift, 'STALL', '#ff5347', time);
  }
  if (p.fuel < 25 && p.fuel > 0 && (sortie.phase === PHASE.FLYING || sortie.phase === PHASE.FINAL)) {
    blinkText(ctx, w / 2, 196 + warnShift, 'LOW FUEL', '#ff5347', time);
  }
  if (p.damage > 55 && sortie.phase !== PHASE.CRASHED) {
    blinkText(ctx, w / 2, 224 + warnShift, 'HULL CRITICAL', '#ff5347', time);
  }
  ctx.textAlign = 'left';
}

function blinkText(ctx, x, y, text, color, time) {
  if (Math.sin(time * 7) < -0.15) return;
  ctx.fillStyle = color;
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillText(text, x, y);
}

// --- the instrument panel ---------------------------------------------

export function drawInstrumentPanel(ctx, view, plane) {
  const { w, h } = view;
  const panelH = 168;
  const top = h - panelH;
  const grad = ctx.createLinearGradient(0, top, 0, h);
  grad.addColorStop(0, '#232a31');
  grad.addColorStop(0.12, '#161c21');
  grad.addColorStop(1, '#0c1116');
  ctx.fillStyle = grad;
  ctx.fillRect(0, top, w, panelH);
  ctx.fillStyle = '#39424b';
  ctx.fillRect(0, top, w, 3);
  // Rivets.
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  for (let x = 14; x < w; x += 46) {
    ctx.beginPath();
    ctx.arc(x, top + 10, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  const cy = top + panelH / 2 + 8;
  const r = 56;
  const xs = [110, 268, 426, 584, 742, 900];
  drawAirspeedGauge(ctx, xs[0], cy, r, plane);
  drawAltimeterGauge(ctx, xs[1], cy, r, plane);
  drawHorizonGauge(ctx, xs[2], cy, r, plane);
  drawCompassGauge(ctx, xs[3], cy, r, plane);
  drawFuelGauge(ctx, xs[4], cy, r, plane);
  drawThrottleGauge(ctx, xs[5], cy, r, plane);
  // Panel placard.
  ctx.fillStyle = 'rgba(255,196,94,0.85)';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText('TAILWIND CIRCUIT — TC-1 TOURER', 1010, cy - 26);
  ctx.fillStyle = 'rgba(234,244,255,0.65)';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('Arrows / mouse — steer', 1010, cy + 2);
  ctx.fillText('Shift / Ctrl — throttle', 1010, cy + 22);
  ctx.fillText('Enter — start / again · M — sound', 1010, cy + 42);
}

function gaugeFace(ctx, x, y, r, label) {
  ctx.save();
  ctx.shadowColor = 'rgba(255,180,80,0.5)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#10151b';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#4d5862';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,214,140,0.28)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(x, y, r - 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.font = '600 9.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y - r + 24);
  ctx.restore();
  ctx.textAlign = 'left';
}

function ticks(ctx, x, y, r, count, a0, a1, majorEvery = 1) {
  ctx.strokeStyle = 'rgba(234,244,255,0.8)';
  for (let i = 0; i <= count; i++) {
    const a = a0 + ((a1 - a0) * i) / count;
    const inner = i % majorEvery === 0 ? r - 13 : r - 8;
    ctx.lineWidth = i % majorEvery === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
    ctx.lineTo(x + Math.cos(a) * (r - 4), y + Math.sin(a) * (r - 4));
    ctx.stroke();
  }
}

function needle(ctx, x, y, angle, len, color = '#ffd34d') {
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(angle) * 8, y - Math.sin(angle) * 8);
  ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
  ctx.stroke();
  ctx.fillStyle = '#dfe7ee';
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, Math.PI * 2);
  ctx.fill();
}

// Gauge angles run from 135° (min) to 405° (max), clockwise.
const gaugeAngle = (frac) => Math.PI * 0.75 + frac * Math.PI * 1.5;

function drawAirspeedGauge(ctx, x, y, r, plane) {
  gaugeFace(ctx, x, y, r, 'AIRSPEED');
  ticks(ctx, x, y, r, 10, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5);
  const knots = toKnots(plane.speed);
  needle(ctx, x, y, gaugeAngle(Math.min(1, knots / 200)), r - 18);
  ctx.fillStyle = INK;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${knots}`, x, y + 26);
  ctx.font = '10px system-ui, sans-serif';
  ctx.fillText('KNOTS', x, y + 39);
  ctx.textAlign = 'left';
}

function drawAltimeterGauge(ctx, x, y, r, plane) {
  gaugeFace(ctx, x, y, r, 'ALTIMETER');
  ticks(ctx, x, y, r, 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2, 1);
  const feet = toFeet(plane.y);
  needle(ctx, x, y, -Math.PI / 2 + (feet / 1000) * Math.PI * 2, r - 16);
  needle(ctx, x, y, -Math.PI / 2 + (feet / 10000) * Math.PI * 2, r - 30, '#e8f2fb');
  ctx.fillStyle = INK;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${feet}`, x, y + 28);
  ctx.font = '10px system-ui, sans-serif';
  ctx.fillText('FEET', x, y + 41);
  ctx.textAlign = 'left';
}

function drawHorizonGauge(ctx, x, y, r, plane) {
  gaugeFace(ctx, x, y, r, 'HORIZON');
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r - 7, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-plane.bank);
  const pitchPx = plane.pitch * 130;
  ctx.fillStyle = '#3f7fbf';
  ctx.fillRect(-r, -r + pitchPx, r * 2, r);
  ctx.fillStyle = '#8a6a42';
  ctx.fillRect(-r, pitchPx, r * 2, r);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r, pitchPx);
  ctx.lineTo(r, pitchPx);
  ctx.stroke();
  // Pitch ladder: rungs ten and twenty degrees either side of level.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.6;
  for (const off of [-46, -23, 23, 46]) {
    const half = off % 46 === 0 ? 11 : 17;
    ctx.beginPath();
    ctx.moveTo(-half, pitchPx + off);
    ctx.lineTo(half, pitchPx + off);
    ctx.stroke();
  }
  ctx.restore();
  // Roll pointer: rides the bezel against the bank.
  const rollA = -Math.PI / 2 - plane.bank;
  const px = x + Math.cos(rollA) * (r - 11);
  const py = y + Math.sin(rollA) * (r - 11);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(rollA + Math.PI / 2);
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.lineTo(-4.5, -3);
  ctx.lineTo(4.5, -3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // The label again, over the horizon disc where the face's own was covered.
  ctx.fillStyle = AMBER;
  ctx.font = '600 9.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HORIZON', x, y - r + 24);
  ctx.textAlign = 'left';
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 22, y);
  ctx.lineTo(x - 7, y);
  ctx.lineTo(x, y + 5);
  ctx.lineTo(x + 7, y);
  ctx.lineTo(x + 22, y);
  ctx.stroke();
}

function drawCompassGauge(ctx, x, y, r, plane) {
  gaugeFace(ctx, x, y, r, '');
  const deg = toHeadingDeg(plane.heading);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r - 7, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = INK;
  ctx.font = '700 12.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let card = 0; card < 360; card += 30) {
    let rel = ((card - deg + 540) % 360) - 180;
    if (Math.abs(rel) > 62) continue;
    const a = -Math.PI / 2 + (rel * Math.PI) / 180;
    const label = card === 0 ? 'N' : card === 90 ? 'E' : card === 180 ? 'S' : card === 270 ? 'W' : `${card / 10}`;
    ctx.fillText(label, x + Math.cos(a) * (r - 25), y + Math.sin(a) * (r - 25) + 4);
  }
  ctx.restore();
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath();
  ctx.moveTo(x, y - r + 3);
  ctx.lineTo(x - 5, y - r + 13);
  ctx.lineTo(x + 5, y - r + 13);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${String(deg).padStart(3, '0')}°`, x, y + 30);
  ctx.textAlign = 'left';
}

function drawFuelGauge(ctx, x, y, r, plane) {
  gaugeFace(ctx, x, y, r, 'FUEL');
  ticks(ctx, x, y, r, 4, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5);
  ctx.fillStyle = '#ff5347';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('E', x - r + 18, y + 20);
  ctx.fillStyle = INK;
  ctx.fillText('F', x + r - 18, y + 20);
  needle(ctx, x, y, gaugeAngle(plane.fuel / 100), r - 18, plane.fuel < 25 ? '#ff5347' : '#ffd34d');
  ctx.fillStyle = INK;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText(`${Math.round(plane.fuel)}%`, x, y + 30);
  ctx.textAlign = 'left';
}

function drawThrottleGauge(ctx, x, y, r, plane) {
  gaugeFace(ctx, x, y, r, 'THROTTLE');
  ticks(ctx, x, y, r, 10, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5, 5);
  needle(ctx, x, y, gaugeAngle(plane.throttle), r - 18);
  ctx.fillStyle = INK;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.round(plane.throttle * 100)}%`, x, y + 28);
  ctx.font = '10px system-ui, sans-serif';
  ctx.fillText('POWER', x, y + 41);
  ctx.textAlign = 'left';
}

// --- full-screen overlays ----------------------------------------------

export function drawTitleOverlay(ctx, view, time = performance.now() / 1000) {
  const { w, h } = view;
  ctx.fillStyle = 'rgba(6,16,26,0.34)';
  ctx.fillRect(0, 0, w, h - 168);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd34d';
  ctx.font = '800 64px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 16;
  ctx.fillText('TAILWIND CIRCUIT', w / 2, 168);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#eaf4ff';
  ctx.font = '600 21px system-ui, sans-serif';
  ctx.fillText('Ten golden rings over the island — then bring her home to the strip.', w / 2, 206);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(234,244,255,0.92)';
  ctx.fillText('Steer with the arrows or WASD, or hold the mouse and lean toward the pointer.', w / 2, 258);
  ctx.fillText('Shift opens the throttle, Ctrl closes it. Rings pay score and fuel.', w / 2, 282);
  ctx.fillText('Storm cells tear at the hull. Finish the circuit, then land gently —', w / 2, 306);
  ctx.fillText('a greaser pays more than a thump.', w / 2, 330);
  ctx.fillStyle = '#ffd34d';
  ctx.font = '800 24px system-ui, sans-serif';
  if (Math.floor(time / 0.6) % 2 === 0) {
    ctx.fillText('PRESS ENTER TO FLY', w / 2, 386);
  }
  ctx.textAlign = 'left';
}

export function drawEndOverlay(ctx, view, sortie) {
  const { w, h } = view;
  ctx.fillStyle = 'rgba(6,16,26,0.45)';
  ctx.fillRect(0, 0, w, h - 168);
  const landed = sortie.phase === PHASE.LANDED;
  ctx.textAlign = 'center';
  ctx.fillStyle = landed ? '#7df0a0' : '#ff7a6e';
  ctx.font = '800 52px system-ui, sans-serif';
  ctx.fillText(landed ? 'TOUCHDOWN' : sortie.phase === PHASE.OUT_OF_FUEL ? 'DOWN — OUT OF FUEL' : 'CRASHED', w / 2, 190);
  ctx.fillStyle = '#eaf4ff';
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText(sortie.endReason, w / 2, 232);
  ctx.font = '700 30px system-ui, sans-serif';
  ctx.fillStyle = '#ffd34d';
  ctx.fillText(`SCORE ${sortie.score}`, w / 2, 288);
  // The grade, big enough to screenshot.
  ctx.font = '800 25px system-ui, sans-serif';
  ctx.fillStyle = '#ffc45e';
  ctx.fillText(`FLIGHT RATING — ${flightRating(sortie)}`, w / 2, 326);
  ctx.fillStyle = 'rgba(234,244,255,0.92)';
  ctx.font = '16px system-ui, sans-serif';
  const ringsFlown = sortie.rings.filter((r) => r.state === 'passed').length;
  ctx.fillText(`Rings flown: ${ringsFlown} / ${sortie.rings.length} · Ring score: ${sortie.ringScore}`, w / 2, 360);
  if (landed) {
    ctx.fillText(`Touchdown: ${sortie.touchdownQuality} · Landing bonus: ${sortie.landingBonus}`, w / 2, 386);
  }
  ctx.fillText(`Hull damage: ${Math.round(sortie.plane.damage)}% · Fuel left: ${Math.round(sortie.plane.fuel)}%`, w / 2, 412);
  ctx.fillStyle = '#ffd34d';
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText('PRESS ENTER TO FLY AGAIN', w / 2, 462);
  ctx.textAlign = 'left';
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
