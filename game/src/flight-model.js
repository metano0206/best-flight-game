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
    elapsed: 0,
    message: '',
    messageTimer: 0,
    popups: [], // floating score notes: {text, x, y, z, born}
    landingBonus: 0,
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
  for (const storm of storms) {
    const d = Math.hypot(p.x - storm.x, p.z - storm.z);
    const dy = Math.abs(p.y - storm.y);
    if (d < storm.radius && dy < 90) {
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
  }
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
        const centred = d < ring.radius * 0.42;
        const gained = centred ? 350 : 250;
        sortie.score += gained;
        p.fuel = Math.min(100, p.fuel + 9);
        sortie.popups.push({
          text: centred ? `+${gained} DEAD CENTRE` : `+${gained} RING`,
          x: ring.x, y: ring.y + 20, z: ring.z, born: sortie.elapsed,
        });
        events.push('ring');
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
      const smoothness = Math.max(0, 1 - Math.abs(p.verticalSpeed) / 5.2);
      sortie.landingBonus = Math.round(220 + smoothness * 380 + p.fuel * 4);
      sortie.score += sortie.landingBonus;
      sortie.endReason = 'A greaser. The circuit is yours.';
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
  return events;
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
