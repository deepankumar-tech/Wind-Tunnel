# WIND TUNNEL

A polished, mobile-first HTML5 Canvas physics puzzle adventure set inside a futuristic aerodynamic research laboratory.

## Features

- **6 Complete Laboratory Levels** with progressive mechanics:
  1. **First Breeze** — Interactive guided tutorial, fan aiming, power control & training gate.
  2. **Dual Currents** — Opposing wind streams & converging vector lift.
  3. **Pressure Gates** — Switch sequencing, wind-occluding airflow gates & high-pressure lift.
  4. **Crosswind Challenge** — Horizontal crosswind slalom, updraft shaft & discharge hazard.
  5. **Turbulence Zone** — Moving pistons, pulsing variable fan & oscillating gusts.
  6. **The Wind Core** — Grand finale combining every mechanic.
- **Custom 2D Physics Engine (`physics.js`)**: Fixed-timestep simulation, flared fan jets, Bernoulli-style centering, solid wall/gate wind occlusion, pressure zones, moving obstacle momentum transfer, anti-stuck safeguard, and magnetic target capture.
- **Mobile-First Controls**: Unified Pointer Events (Android/iOS touch + mouse), minimum 44px touch targets, portrait & landscape responsive layouts, safe-area inset support, DPR scaling, and zero unintended scroll/zoom.
- **Procedural Web Audio (`audio.js`)**: Real-time filtered wind noise, turbine hum, ambient lab music pads, switch chimes, pneumatic gate hiss, core pickup arpeggios, and victory fanfare — zero external audio dependencies.
- **Persistence**: Automatic progress, stars, best times, tutorial completion, and audio/particle settings saved via `localStorage`.

## Controls

| Action | Touch / Mobile | Desktop |
| --- | --- | --- |
| Select Fan | Tap fan on canvas or bottom pill | Click fan, `Tab`, or `1`–`3` |
| Aim Direction | Drag glowing fan handle, slider, or `↺`/`↻` | Drag handle, `A`/`D`, or `←`/`→` |
| Wind Power | Power slider or `−`/`+` buttons | `W`/`S` or `↑`/`↓` |
| Restart Level | Top HUD restart icon | `R` |
| Pause / Resume | Top HUD pause icon | `P` or `Esc` |

## Project Structure

```text
├── index.html      # App shell, HUD, and overlays
├── style.css       # Mobile-first futuristic lab UI & responsive layouts
├── physics.js      # Fixed-timestep aerodynamic physics engine
├── levels.js       # All 6 handcrafted level definitions
├── audio.js        # Procedural Web Audio synthesizer
├── controls.js     # Unified Pointer Events & keyboard controller
├── ui.js           # Menus, HUD, tutorial logic & localStorage saves
├── main.js         # Game loop, Canvas renderer & particle systems
├── manifest.json   # PWA manifest for mobile installation
└── assets/         # Vector logo & favicon
```

## Running Locally

Open `index.html` directly in any modern browser, or serve it with any static server (e.g. GitHub Pages, `npx serve .`, or `python -m http.server`).
