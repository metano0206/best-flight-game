// flight-model.js — the aeroplane: motion, fuel, damage, and the rules
// of the sortie (rings in order, then a landing back at the home strip).

import { RUNWAY, terrainHeight } from './world.js';

export const PHASE = {
  TITLE: 'title',
  FLYING: 'flying',
  FINAL: 'final', // all rings done: runway is the only goal left
  LANDED: 'landed',
  CRASHED: 'crashed',
  OUT_OF_FUEL: 'out-of-fuel',
};

const GROUND_CLEARANCE = 2.4; // metres of airframe above the dirt

// A fresh aeroplane on the downwind leg, pointed at the first ring.
export function createPlane() {
  return {
    x: 60, y: 165, z: 620, // position, metres
    heading: 0.12, // radians, 0 = north
    pitch: 0.02, // radians, nose up positive
    bank: 0, // radians, right wing down positive
    speed: 52, // metres per second
    throttle: 0.62, // 0..1
    fuel: 100, // percent
    damage: 0, // percent
    verticalSpeed: 0,
    shake: 0, // turbulence shake, 0..1
    gearDown: true,
  };
}

// A fresh sortie: plane, course progress, score and clock.
export function createSortie(rings) {
  return {
    plane: createPlane(),
    phase: PHASE.TITLE,
    rings,
    nextRing: 0,
    score: 0,
    ringScore: 0, // points earned at the gates alone (results breakdown)
    combo: 0, // streak of PERFECT/CLEAN passes; an EDGE pass breaks it
    elapsed: 0,
    message: '',
    messageTimer: 0,
    popups: [], // floating score notes: {text, x, y, z, born}
    particles: [], // gold sparks burst at a gate: {x, y, z, vx, vy, vz, born}
    landingBonus: 0,
    touchdownQuality: '', // BUTTER | SMOOTH | HARD LANDING once down
    endReason: '',
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Advance the sortie by dt seconds. `input` carries pitch/bank demands in
// -1..1 and a throttle delta. Returns a list of event names for the audio
// and HUD layers ('ring', 'storm-hit', 'landed', 'crashed', ...).
export function stepSortie(sortie, input, dt, storms) {
  const events = [];
  const p = sortie.plane;
  if (sortie.phase !== PHASE.FLYING && sortie.phase !== PHASE.FINAL) return events;
  sortie.elapsed += dt;

  // --- controls: throttle, pitch, bank -------------------------------
  p.throttle = clamp(p.throttle + input.throttle * dt * 0.55, 0, 1);
  const pitchDemand = input.pitch; // -1 climb .. 1 dive, already smoothed
  const bankDemand = input.bank; // -1 left .. 1 right
  p.pitch += (pitchDemand * 0.46 - p.pitch) * Math.min(1, dt * 3.2);
  p.bank += (bankDemand * 0.95 - p.bank) * Math.min(1, dt * 3.6);

  // --- propulsion: speed chases the throttle, drag and climb bite ----
  const targetSpeed = 26 + p.throttle * 68;
  const climbDrag = Math.sin(p.pitch) * 26;
  p.speed += (targetSpeed - p.speed) * dt * 0.55 - climbDrag * dt;
  p.speed = clamp(p.speed, 17, 105);
  const stall = p.speed < 27;
  if (stall) p.pitch -= dt * 0.22; // nose drops through a stall

  // --- turning: bank makes heading, speed makes it honest ------------
  const turnRate = Math.sin(p.bank) * (34 / Math.max(24, p.speed)) * 0.62;
  p.heading += turnRate * dt;

  // --- move -----------------------------------------------------------
  const fwdX = Math.sin(p.heading);
  const fwdZ = -Math.cos(p.heading);
  p.x += fwdX * p.speed * dt;
  p.z += fwdZ * p.speed * dt;
  p.verticalSpeed = Math.sin(p.pitch) * p.speed - (stall ? 9 : 0);
  p.y += p.verticalSpeed * dt;

  // --- fuel: throttle burns it, rings top it up ----------------------
  p.fuel -= (0.16 + p.throttle * 0.62) * dt * 1.35;
  if (p.fuel <= 0) {
    p.fuel = 0;
    p.throttle = 0;
    if (p.y <= terrainHeight(p.x, p.z) + GROUND_CLEARANCE + 1) {
      sortie.phase = PHASE.OUT_OF_FUEL;
      sortie.endReason = 'Out of fuel — you glided to a stop off the strip.';
      events.push('flameout-stop');
    } else if (!sortie.flameoutWarned) {
      sortie.flameoutWarned = true;
      setMessage(sortie, 'FUEL EMPTY — GLIDE FOR THE RUNWAY', 4);
      events.push('flameout');
    }
  }

  // --- storms: turbulence and damage ----------------------------------
  p.shake = Math.max(0, p.shake - dt * 1.4);
  for (const storm of storms) applyStormDamage(sortie, storm, dt, events);
  if (p.damage >= 100) {
    p.damage = 100;
    sortie.phase = PHASE.CRASHED;
    sortie.endReason = 'The airframe gave out in the storm.';
    events.push('crashed');
    return events;
  }

  // --- rings ----------------------------------------------------------
  if (sortie.phase === PHASE.FLYING) {
    const ring = sortie.rings[sortie.nextRing];
    if (ring) {
      const d = Math.hypot(p.x - ring.x, p.y - ring.y, p.z - ring.z);
      if (d < ring.radius) {
        ring.state = 'passed';
        const grade = calculateCheckpointAccuracy(d, ring.radius);
        if (grade.tier === 'EDGE') sortie.combo = 0;
        else sortie.combo += 1;
        const comboBonus = Math.min(sortie.combo, 6) * 25;
        const gained = grade.points + comboBonus;
        sortie.score += gained;
        sortie.ringScore += gained;
        p.fuel = Math.min(100, p.fuel + 9);
        // The award reads in two lines: what the gate itself paid,
        // then what the streak added — so the moment explains the
        // scoring at a glance. The streak count itself also rides in
        // the HUD's progress line while it lasts.
        sortie.popups.push({
          text: `${grade.tier} PASS +${grade.points}`,
          x: ring.x, y: ring.y + 48, z: ring.z, born: sortie.elapsed,
        });
        if (comboBonus > 0) {
          sortie.popups.push({
            text: `COMBO BONUS +${comboBonus}`,
            style: 'bonus',
            x: ring.x, y: ring.y + 24, z: ring.z, born: sortie.elapsed,
          });
        }
        burstGateSparks(sortie, ring);
        events.push(grade.tier === 'PERFECT' ? 'ring-perfect' : 'ring');
        sortie.nextRing += 1;
        if (sortie.nextRing >= sortie.rings.length) {
          sortie.phase = PHASE.FINAL;
          setMessage(sortie, 'ALL RINGS FLOWN — RUNWAY AHEAD, BRING HER HOME', 5);
          events.push('final');
        } else {
          setMessage(sortie, `RING ${sortie.nextRing + 1} OF ${sortie.rings.length}`, 2);
        }
      } else if (d > 900 && ring.state === 'next') {
        // straying far from the gate: nothing punitive, just a nudge
      }
    }
  }
  sortie.rings.forEach((r, i) => {
    if (i === sortie.nextRing && sortie.phase === PHASE.FLYING) r.state = 'next';
    else if (r.state === 'next') r.state = 'waiting';
  });

  // --- the ground -----------------------------------------------------
  const ground = terrainHeight(p.x, p.z);
  if (p.y <= ground + GROUND_CLEARANCE) {
    const onStrip =
      Math.abs(p.x - RUNWAY.x) < RUNWAY.width / 2 + 4 &&
      p.z < RUNWAY.zNear && p.z > RUNWAY.zFar;
    const gentle = p.verticalSpeed > -5.2 && p.speed < 40;
    const aligned = Math.abs(Math.sin(p.heading)) < 0.22;
    if (onStrip && gentle && aligned && sortie.phase === PHASE.FINAL) {
      p.y = ground + GROUND_CLEARANCE;
      sortie.phase = PHASE.LANDED;
      const touchdown = calculateTouchdownQuality(p.verticalSpeed);
      sortie.touchdownQuality = touchdown.label;
      sortie.landingBonus = Math.round(220 + touchdown.smoothness * 380 + p.fuel * 4 + touchdown.bonus);
      sortie.score += sortie.landingBonus;
      sortie.endReason =
        touchdown.label === 'BUTTER'
          ? 'Butter. The circuit is yours.'
          : touchdown.label === 'SMOOTH'
            ? 'A greaser. The circuit is yours.'
            : 'A firm arrival — but the circuit is yours.';
      events.push('landed');
    } else if (onStrip && sortie.phase !== PHASE.FINAL) {
      sortie.phase = PHASE.CRASHED;
      sortie.endReason = 'Down on the strip, but the circuit was not finished.';
      events.push('crashed');
    } else {
      sortie.phase = PHASE.CRASHED;
      sortie.endReason =
        p.y <= 0.5 ? 'Into the sea. The island keeps its secrets.' : 'Terrain. The hills were closer than they looked.';
      events.push('crashed');
    }
    return events;
  }

  // Keep the world bounded: far out at sea the sortie is called in.
  if (Math.abs(p.x) > 4200 || p.z > 3200 || p.z < -4600) {
    setMessage(sortie, 'EDGE OF THE CHART — TURN BACK', 1.5);
    p.heading += Math.PI * dt * 0.4;
  }

  if (sortie.messageTimer > 0) {
    sortie.messageTimer -= dt;
    if (sortie.messageTimer <= 0) sortie.message = '';
  }
  sortie.popups = sortie.popups.filter((pop) => sortie.elapsed - pop.born < 1.6);
  // Gate sparks drift, sink and die.
  for (const spark of sortie.particles) {
    const age = dt;
    spark.x += spark.vx * age;
    spark.y += spark.vy * age;
    spark.z += spark.vz * age;
    spark.vy -= 6 * age;
  }
  sortie.particles = sortie.particles.filter((spark) => sortie.elapsed - spark.born < 0.9);
  return events;
}

// One storm cell's toll on the airframe while the plane is inside it:
// full shake, steady damage, and a warning every few seconds.
export function applyStormDamage(sortie, storm, dt, events) {
  const p = sortie.plane;
  const d = Math.hypot(p.x - storm.x, p.z - storm.z);
  const dy = Math.abs(p.y - storm.y);
  if (d >= storm.radius || dy >= 90) return;
  p.shake = 1;
  p.damage += dt * 7.5;
  p.bank += (Math.random() - 0.5) * dt * 1.6;
  p.pitch += (Math.random() - 0.5) * dt * 0.5;
  if (!sortie.stormWarned || sortie.elapsed - sortie.stormWarned > 6) {
    sortie.stormWarned = sortie.elapsed;
    setMessage(sortie, 'TURBULENCE — AIRFRAME TAKING DAMAGE', 2.5);
    events.push('storm-hit');
  }
}

// Grade a gate pass by how close to the centre the plane crossed:
// PERFECT pays 400, CLEAN 300, an EDGE clip 200.
export function calculateCheckpointAccuracy(distance, radius) {
  if (distance < radius * 0.3) return { tier: 'PERFECT', points: 400 };
  if (distance < radius * 0.65) return { tier: 'CLEAN', points: 300 };
  return { tier: 'EDGE', points: 200 };
}

// A burst of gold sparks at a gate just flown, for the renderer.
function burstGateSparks(sortie, ring) {
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const speed = 9 + (i % 4) * 3.5;
    sortie.particles.push({
      x: ring.x + Math.cos(ang) * ring.radius * 0.55,
      y: ring.y + Math.sin(ang) * ring.radius * 0.55,
      z: ring.z,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      vz: (i % 5) - 2,
      born: sortie.elapsed,
    });
  }
}

// Judge the arrival: sink rate at contact becomes a label, a smoothness
// fraction for the bonus, and a flat extra for a true greaser.
export function calculateTouchdownQuality(verticalSpeed) {
  const smoothness = Math.max(0, 1 - Math.abs(verticalSpeed) / 5.2);
  if (verticalSpeed > -2.4) return { label: 'BUTTER', smoothness, bonus: 120 };
  if (verticalSpeed > -4.0) return { label: 'SMOOTH', smoothness, bonus: 40 };
  return { label: 'HARD LANDING', smoothness, bonus: 0 };
}

// The results-screen grade, S down to D: circuit completion and a safe
// arrival dominate, hull damage and touchdown class polish the edges.
export function flightRating(sortie) {
  const ringsFlown = sortie.rings.filter((r) => r.state === 'passed').length;
  let marks = (ringsFlown / sortie.rings.length) * 45;
  if (sortie.phase === PHASE.LANDED) {
    marks += 25;
    marks += sortie.touchdownQuality === 'BUTTER' ? 15 : sortie.touchdownQuality === 'SMOOTH' ? 10 : 4;
  }
  marks += (100 - sortie.plane.damage) * 0.15;
  if (marks >= 85) return 'S';
  if (marks >= 70) return 'A';
  if (marks >= 52) return 'B';
  if (marks >= 35) return 'C';
  return 'D';
}

export function setMessage(sortie, text, seconds) {
  sortie.message = text;
  sortie.messageTimer = seconds;
}

// Display conversions the HUD shares.
export const toKnots = (ms) => Math.round(ms * 1.944);
export const toFeet = (m) => Math.round(m * 3.281);
export const toHeadingDeg = (rad) => {
  const deg = Math.round(((rad * 180) / Math.PI) % 360);
  return (deg + 360) % 360;
};
