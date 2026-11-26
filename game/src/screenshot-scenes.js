// screenshot-scenes.js — deterministic scenes for the maker's screenshots.
// Opening the game with ?shot=<name> freezes one composed moment of
// flight (the same moment every time), so screenshots are real renders
// of the game's own code that can be re-taken identically.

import { PHASE, setMessage } from './flight-model.js';

// The scene name from the URL, or null for a normal game.
export function shotNameFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get('shot');
}

// Pose the sortie for a named scene. Returns the fixed clock time the
// scene should be rendered with.
export function applyShotScene(sortie, name) {
  const p = sortie.plane;
  const rings = sortie.rings;
  switch (name) {
    case 'rings': {
      sortie.phase = PHASE.FLYING;
      rings.forEach((r, i) => (r.state = i < 3 ? 'passed' : i === 3 ? 'next' : 'waiting'));
      sortie.nextRing = 3;
      sortie.score = 1275;
      sortie.ringScore = 1275;
      sortie.combo = 3;
      sortie.elapsed = 34;
      const target = rings[3];
      p.x = target.x - 44;
      p.y = target.y + 6;
      p.z = target.z + 150;
      p.heading = 0.39;
      p.bank = 0.18;
      p.pitch = 0.03;
      p.speed = 58;
      p.throttle = 0.72;
      p.fuel = 71;
      p.damage = 6;
      // The gate just flown was a PERFECT: its award is still rising
      // ahead in the game's two-line form — the grade and its points,
      // then the streak's bonus under it (popups anchor to the world
      // where they were earned, and the last gate is already behind
      // the camera) — and gold sparks from the burst are still
      // drifting around the next gate's rim. No banner here: the HUD
      // strip already carries the ring count and the streak.
      sortie.popups.push({ text: 'PERFECT PASS +400', x: target.x, y: target.y + 64, z: target.z + 36, born: 33.6 });
      sortie.popups.push({ text: 'COMBO BONUS +75', style: 'bonus', x: target.x, y: target.y + 40, z: target.z + 36, born: 33.6 });
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + 0.3;
        const spread = target.radius * (0.7 + (i % 3) * 0.22);
        sortie.particles.push({
          x: target.x + Math.cos(a) * spread,
          y: target.y + Math.sin(a) * spread,
          z: target.z + ((i * 7) % 9) - 4,
          vx: Math.cos(a) * 10, vy: Math.sin(a) * 10, vz: 0,
          born: 33.82,
        });
      }
      return 2.0;
    }
    case 'storm': {
      sortie.phase = PHASE.FLYING;
      rings.forEach((r, i) => (r.state = i < 4 ? 'passed' : i === 4 ? 'next' : 'waiting'));
      sortie.nextRing = 4;
      sortie.score = 1300;
      sortie.elapsed = 52;
      p.x = 92;
      p.y = 252;
      p.z = -742;
      p.heading = -0.07;
      p.bank = -0.31;
      p.pitch = 0.06;
      p.speed = 63;
      p.throttle = 0.8;
      p.fuel = 54;
      p.damage = 38;
      p.shake = 0.9;
      setMessage(sortie, 'TURBULENCE — AIRFRAME TAKING DAMAGE', 99);
      // The clock is picked so a strike is on the frame but the flash
      // sits mid-pulse — lit, not bleached.
      return 3.44;
    }
    case 'landing': {
      sortie.phase = PHASE.FINAL;
      rings.forEach((r) => (r.state = 'passed'));
      sortie.nextRing = rings.length;
      sortie.score = 2850;
      sortie.elapsed = 96;
      // A touch closer, lower and a hair off the centreline, easing
      // back onto it — the strip fills more of the frame and the
      // aeroplane reads as flying the approach, not parked on it.
      p.x = 14;
      p.y = 29;
      p.z = 1288;
      p.heading = -0.01;
      p.bank = 0.07;
      p.pitch = -0.045;
      p.speed = 33;
      p.throttle = 0.3;
      p.fuel = 22;
      p.damage = 12;
      setMessage(sortie, 'RUNWAY AHEAD — GEAR DOWN, EASE HER IN', 99);
      return 4.0;
    }
    case 'cover':
    default: {
      // The title scene: airborne and banked toward the first gate,
      // which hangs above and ahead of the nose — close enough to
      // loom (a third again larger on screen than a distant speck),
      // clear of the fuselage behind it.
      sortie.phase = PHASE.TITLE;
      rings.forEach((r, i) => (r.state = i === 0 ? 'next' : 'waiting'));
      sortie.nextRing = 0;
      p.x = 40;
      p.y = 155;
      p.z = 490;
      p.heading = 0.2;
      p.bank = 0.52;
      p.pitch = -0.01;
      p.speed = 55;
      p.throttle = 0.68;
      p.fuel = 96;
      return 1.2;
    }
  }
}
