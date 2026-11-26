# TAILWIND CIRCUIT — a ring-circuit flight game

[![make.fun](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/metano0206/best-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/metano0206/best-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)

Bounty: https://make.fun/bounty/best-flight-game-20261126-0057

## The game

Fly a TC-1 Tourer around a hand-built island in third-person chase view.
Ten golden rings hang over the hills, fields and bays; thread them in
order to score (a dead-centre pass pays 350, a clean one 250) and to win
back fuel. Five storm cells wander the course — their turbulence shakes
the airframe and eats hull strength, so route around them or punch
through and pay for it. When the last ring is flown the strip lights up:
bring her home, cross the threshold slow and gentle, and the landing
bonus rewards a greaser over a thump. Run out of fuel and you glide;
stall her and she drops. There is always a way the flight ends.

- **Steer** with the arrow keys or WASD, or hold the mouse and lean
  toward the pointer.
- **Throttle** with Shift (open) and Ctrl (close).
- **Enter** starts and restarts, **P** pauses, **M** mutes.
- The instrument panel is live: airspeed, altimeter, artificial
  horizon, compass, fuel and throttle gauges all move with the flight,
  under a HUD showing altitude, speed, heading, score, fuel and hull.

Everything is drawn in code on a 2D canvas — a small software renderer
projects the terrain, rings, runway and weather, and the aeroplane is a
layered vector drawing with a blurred propeller disc and navigation
lights. Sound is synthesised with WebAudio (engine, wind, ring chime,
warnings, touchdown jingle); there are no audio or image assets and the
game makes no network calls.

Deterministic screenshot scenes are available for review:
`game/index.html?shot=cover`, `?shot=rings`, `?shot=storm` and
`?shot=landing` each render one fixed frame of a scripted flight state.

## Layout

- `main.ts` — harness entry: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`.
- `game/index.html` — the page; loads `src/main.js` as a module.
- `game/src/world.js` — seeded island terrain, the ring course, storm
  cells and the runway.
- `game/src/flight-model.js` — flight physics, scoring, damage, landing
  judgement and the sortie state machine.
- `game/src/render-scene.js` — the projected 3D scene: sky, terrain,
  runway, rings, clouds and storms, rain.
- `game/src/aircraft.js` — the chase-view aeroplane drawing.
- `game/src/hud.js` — HUD readouts and the six-gauge instrument panel.
- `game/src/input.js`, `game/src/audio.js`, `game/src/shots.js` —
  controls, the WebAudio synth, and the deterministic shot scenes.
- `screenshots/` — the four review stills named in `shots.json`.

## Run it locally

Serve the `game/` folder with any static file server, for example:

```
python3 -m http.server --directory game 8901
```

then open http://127.0.0.1:8901/ in a desktop browser.
