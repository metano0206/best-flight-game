// main.js — Tailwind Circuit: boot, the game loop and the state
// machine. Ten golden rings over a patchwork island, storm cells that
// tear at the hull, and a landing back at the home strip to finish.

import { createAudio } from './audio.js';
import { drawAircraft } from './aircraft.js';
import { PHASE, createSortie, stepSortie } from './flight-model.js';
import { drawEndOverlay, drawGuidance, drawHud, drawInstrumentPanel, drawTitleOverlay } from './hud.js';
import { createInput } from './input.js';
import { drawScene } from './render-scene.js';
import { applyShotScene, shotNameFromUrl } from './screenshot-scenes.js';
import { createClouds, createCourse, createStorms } from './world.js';

const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
const view = { ctx, w: canvas.width, h: canvas.height, focal: 665, cam: null };

const world = { clouds: createClouds(), storms: createStorms() };
let sortie = freshSortie();
const audio = createAudio();
const input = createInput(canvas);
let paused = false;
let lastStamp = 0;

function freshSortie() {
  const rings = createCourse();
  return createSortie(rings);
}

function startFlying() {
  sortie = freshSortie();
  sortie.phase = PHASE.FLYING;
}

input.onAction((name) => {
  if (name === 'confirm') {
    audio.unlock();
    if (sortie.phase === PHASE.TITLE) startFlying();
    else if (sortie.phase === PHASE.LANDED || sortie.phase === PHASE.CRASHED || sortie.phase === PHASE.OUT_OF_FUEL) startFlying();
  }
  if (name === 'mute') audio.toggleMute();
  if (name === 'pause') paused = !paused;
});

function handleEvents(events) {
  for (const ev of events) {
    if (ev === 'ring') audio.ring();
    else if (ev === 'ring-perfect') audio.ring(true);
    else if (ev === 'storm-hit' || ev === 'flameout') audio.warning();
    else if (ev === 'landed') {
      audio.thud();
      audio.jingle();
    } else if (ev === 'crashed' || ev === 'flameout-stop') audio.thud();
  }
}

function render(time) {
  drawScene(view, sortie, world, time);
  const plane = sortie.plane;
  // A whisper of camera life at speed: the frame trembles almost
  // imperceptibly once the tourer is wound up, and sits still when
  // she is slow. (In screenshot scenes the clock is fixed and the
  // speeds modest, so the stills stay exactly composed.)
  const fast = Math.max(0, Math.min(1, (plane.speed - 74) / 26));
  const vibX = Math.sin(time * 43) * 1.15 * fast;
  const vibY = Math.cos(time * 37) * 0.85 * fast;
  drawAircraft(ctx, view.w / 2 + vibX, view.h * 0.565 + vibY, plane, time);
  drawHud(ctx, view, sortie);
  if (sortie.phase === PHASE.FLYING || sortie.phase === PHASE.FINAL) {
    drawGuidance(ctx, view, sortie, time);
  }
  drawInstrumentPanel(ctx, view, plane);
  if (sortie.phase === PHASE.TITLE) drawTitleOverlay(ctx, view, time);
  if (sortie.phase === PHASE.LANDED || sortie.phase === PHASE.CRASHED || sortie.phase === PHASE.OUT_OF_FUEL) {
    drawEndOverlay(ctx, view, sortie);
  }
}

const shot = shotNameFromUrl();
if (shot) {
  // Screenshot mode: pose one deterministic scene and render it once.
  const time = applyShotScene(sortie, shot);
  render(time);
  document.body.dataset.ready = '1';
} else {
  const frame = (stamp) => {
    const dt = Math.min(0.05, lastStamp ? (stamp - lastStamp) / 1000 : 0.016);
    lastStamp = stamp;
    if (!paused) {
      const demand = input.poll(dt);
      const events = stepSortie(sortie, demand, dt, world.storms);
      handleEvents(events);
      audio.update(sortie.plane, sortie.phase === PHASE.FLYING || sortie.phase === PHASE.FINAL);
    }
    render(stamp / 1000);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
