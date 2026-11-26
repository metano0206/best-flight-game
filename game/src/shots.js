// shots.js — deterministic scenes for the maker's screenshots.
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
      sortie.score = 800;
      sortie.elapsed = 34;
      const target = rings[3];
      p.x = target.x - 26;
      p.y = target.y + 5;
      p.z = target.z + 74;
      p.heading = 0.39;
      p.bank = 0.18;
      p.pitch = 0.03;
      p.speed = 58;
      p.throttle = 0.72;
      p.fuel = 71;
      p.damage = 6;
      sortie.popups.push({ text: '+250 RING', x: target.x, y: target.y + 34, z: target.z + 30, born: 33.6 });
      setMessage(sortie, 'RING 4 OF 10', 99);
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
      p.bank = -0.24;
      p.pitch = 0.06;
      p.speed = 63;
      p.throttle = 0.8;
      p.fuel = 54;
      p.damage = 38;
      p.shake = 0.9;
      setMessage(sortie, 'TURBULENCE — AIRFRAME TAKING DAMAGE', 99);
      return 3.1;
    }
    case 'landing': {
      sortie.phase = PHASE.FINAL;
      rings.forEach((r) => (r.state = 'passed'));
      sortie.nextRing = rings.length;
      sortie.score = 2850;
      sortie.elapsed = 96;
      p.x = 4;
      p.y = 40;
      p.z = 1330;
      p.heading = -0.01;
      p.bank = 0.02;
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
      // The title scene: airborne, first ring ahead and burning gold.
      sortie.phase = PHASE.TITLE;
      rings.forEach((r, i) => (r.state = i === 0 ? 'next' : 'waiting'));
      sortie.nextRing = 0;
      p.x = 90;
      p.y = 174;
      p.z = 660;
      p.heading = 0.28;
      p.bank = 0.3;
      p.pitch = 0.02;
      p.speed = 55;
      p.throttle = 0.68;
      p.fuel = 96;
      return 1.2;
    }
  }
}
