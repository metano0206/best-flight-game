// input.js — keyboard and mouse controls, smoothed into demands the
// flight model can use. Arrows / WASD steer, Shift and Ctrl work the
// throttle, and the mouse steers toward the pointer when it is held down.

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    pitch: 0, // -1 climb .. 1 dive (smoothed demand)
    bank: 0, // -1 left .. 1 right
    throttle: 0, // -1 .. 1 while a throttle key is held
    mouseDown: false,
    mouseX: 0.5, // 0..1 across the canvas
    mouseY: 0.5,
    started: false, // a key or click has woken the game at least once
  };
  const onAction = [];
  const fire = (name) => onAction.forEach((fn) => fn(name));

  window.addEventListener('keydown', (ev) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(ev.code)) {
      ev.preventDefault();
    }
    if (ev.repeat) return;
    keys.add(ev.code);
    state.started = true;
    if (ev.code === 'Enter') fire('confirm');
    if (ev.code === 'KeyM') fire('mute');
    if (ev.code === 'KeyP') fire('pause');
  });
  window.addEventListener('keyup', (ev) => keys.delete(ev.code));
  window.addEventListener('blur', () => keys.clear());

  const trackMouse = (ev) => {
    const rect = canvas.getBoundingClientRect();
    state.mouseX = (ev.clientX - rect.left) / rect.width;
    state.mouseY = (ev.clientY - rect.top) / rect.height;
  };
  canvas.addEventListener('mousemove', trackMouse);
  canvas.addEventListener('mousedown', (ev) => {
    state.mouseDown = true;
    state.started = true;
    trackMouse(ev);
    fire('confirm');
  });
  window.addEventListener('mouseup', () => (state.mouseDown = false));

  const held = (...codes) => codes.some((c) => keys.has(c));

  // Read the current demand, easing toward the raw input so the
  // aeroplane answers without ever snapping.
  function poll(dt) {
    let pitch = 0;
    let bank = 0;
    if (held('ArrowUp', 'KeyW')) pitch -= 1;
    if (held('ArrowDown', 'KeyS')) pitch += 1;
    if (held('ArrowLeft', 'KeyA')) bank -= 1;
    if (held('ArrowRight', 'KeyD')) bank += 1;
    if (state.mouseDown) {
      bank += (state.mouseX - 0.5) * 2.4;
      pitch += (state.mouseY - 0.5) * 2.0;
    }
    const ease = Math.min(1, dt * 7);
    state.pitch += (clampUnit(pitch) - state.pitch) * ease;
    state.bank += (clampUnit(bank) - state.bank) * ease;
    state.throttle = held('ShiftLeft', 'ShiftRight') ? 1 : held('ControlLeft', 'ControlRight', 'KeyF') ? -1 : 0;
    return state;
  }

  return { poll, onAction: (fn) => onAction.push(fn), state };
}

const clampUnit = (v) => Math.min(1, Math.max(-1, v));
