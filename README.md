<div align="center">

# Axion — Fleet Operations

**A working operations dashboard for a fictional satellite fleet:** live orbits on a 3D globe, ground-station coverage, telemetry and commanding, built as a front-end portfolio piece.

[Open the live demo](https://axion.dzlabs.workers.dev/)

![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-r187-000000?style=flat-square&logo=threedotjs&logoColor=white)
![React Three Fiber](https://img.shields.io/badge/React%20Three%20Fiber-9-222222?style=flat-square)
![GSAP](https://img.shields.io/badge/GSAP-3-0AE448?style=flat-square&logo=greensock&logoColor=black)
![Zustand](https://img.shields.io/badge/Zustand-5-443E38?style=flat-square)
![satellite.js](https://img.shields.io/badge/satellite.js-SGP4-0B3D91?style=flat-square)
![License: MIT](https://img.shields.io/badge/code-MIT-ddf5e8?style=flat-square)

![Axion Overview: the fleet list, a dotted 3D Earth with orbits and the selected spacecraft's card, under a thermal-drift alert](docs/screenshots/overview.webp)

</div>

## About

Axion is the operations console of a satellite operator that does not exist: eleven spacecraft in four classes (comms relays, Earth observation, inspection, a high relay) and five polar and southern ground stations. The goal was a dashboard that actually works rather than a static mock-up. Every number on screen comes from a running model, and time can be paused, sped up to ×1000 or scrubbed back and forth, with every view following.

The orbits are real orbital mechanics: each craft gets a generated element set at start-up and is propagated with **SGP4**, the same model used for public satellite catalogues. Sunlight, eclipses, contact windows, link quality, battery and temperature are derived from those positions. One spacecraft develops a thermal anomaly shortly before the session starts; the operator can diagnose it, send the fix on the next pass and watch the craft recover.

The visual direction is clean and futuristic rather than cyberpunk: graphite glass panels, thin instrument lines and calm typography. Colour carries state only. White and grey are normal data, a mint accent marks what is live or selected, and amber appears only when something needs attention.

> This is a concept / portfolio project. Axion, its spacecraft, operators and telemetry are fictional. The orbits and the Sun are computed; everything aboard is simulated.

## Highlights

- **3D globe.** A dotted Earth turning with sidereal time, the real Sun and terminator, dotted orbit planes with a trail behind the selected craft, its coverage footprint, the live link to the station in contact, and a camera that flies to whatever you select.
- **2D map.** The same scene as an animated equirectangular map: ground tracks for the whole fleet, footprints, stations and a soft day/night line. Drag with inertia, endless scrolling in longitude, zoom to the cursor.
- **Time machine.** Live, paused, ×10…×1000, ±10 min / ±1 h jumps and a scrubbable strip of upcoming passes. Jumps glide instead of teleporting, and because the model is a function of time, rewinding replays everything, including commands.
- **Five screens.** *Overview*, a sortable *Fleet* table, a *Coverage* schedule of every pass in the next ten hours, *Telemetry* charts with history, forecast, eclipse and contact bands, and *Control* with a per-class command catalogue, a queue for the next pass and a log.
- **Commanding.** Commands go Queued → Uplink → Acknowledged → Executed on simulated time, one at a time per pass. Hazardous ones need a press-and-hold. Some change the physics: switching Kestrel-1 to its backup radiator makes the overheating decay on board.
- **Incident flow.** The anomaly is followed step by step, Detected → Fix queued → Uplink → On board → Recovering → Nominal, with a recovery ETA computed by searching the model forward in time.
- **Keyboard first.** A command palette (`Ctrl K`) that can target any craft by name ("kestrel-1 radiator"), and shortcuts for tabs, time, speed, view and selection.
- **Every screen size.** A desktop grid from 1024 px up to 5K monitors, and a dedicated phone layout in both orientations with a bottom sheet for the selected spacecraft.

## Screenshots

| | |
|---|---|
| ![Telemetry for Kestrel-1: battery, thermal and link charts with the incident tracker](docs/screenshots/telemetry.webp) | ![Control: command catalogue, passes, queue and history](docs/screenshots/control.webp) |
| **Telemetry**: history, forecast and the incident tracker | **Control**: catalogue, pass-bound queue and log |
| ![Coverage: ten-hour pass schedule and station load](docs/screenshots/coverage.webp) | ![Fleet: sortable table of every spacecraft](docs/screenshots/fleet.webp) |
| **Coverage**: every pass in the next ten hours | **Fleet**: the whole fleet side by side |

<p align="center">
  <img src="docs/screenshots/map.webp" alt="Map view: ground tracks, the selected craft's footprint and the day/night line" width="74%" />
  &nbsp;
  <img src="docs/screenshots/phone.webp" alt="The phone layout: globe, spacecraft chips and the incident bar" width="22%" />
</p>

## Tech stack

| Area | Choice | Why |
|---|---|---|
| UI | [React 19](https://react.dev) + [TypeScript](https://www.typescriptlang.org) (strict) | Many small, stateful panels; types keep the model and the views in step |
| Build | [Vite 8](https://vite.dev) | Fast dev server; libraries split into long-cached chunks (three.js, orbit maths, vendor) |
| 3D | [Three.js](https://threejs.org) via [React Three Fiber](https://r3f.docs.pmnd.rs), custom GLSL shaders | Declarative scene, with hand-written shaders for the dotted Earth, markers, footprint, orbits and atmosphere |
| Orbital mechanics | [satellite.js](https://github.com/shashwatak/satellite-js) (SGP4/SDP4) | Standard propagation, look angles and Sun position |
| Geography | [d3-geo](https://d3js.org/d3-geo), [topojson-client](https://github.com/topojson/topojson-client), [world-atlas](https://github.com/topojson/world-atlas) | Land mask for the dotted globe and the map |
| State | [Zustand](https://zustand.docs.pmnd.rs) | Small stores with selectors; the simulated clock lives outside React |
| Animation | [GSAP 3](https://gsap.com) + `@gsap/react` | Boot sequence, panel and screen transitions, camera flights, number tweens |
| Styling | CSS Modules + design tokens | Scoped styles, one palette and type scale in `tokens.css` |
| Fonts | [Geist and Geist Mono](https://vercel.com/font) via Fontsource | Self-hosted, so there are no third-party requests |

There is no back end, no analytics and no cookies. The site makes no network requests beyond its own files.

## Getting started

**Requirements:** Node.js `20.19+` or `22.12+` (required by Vite 8).

```bash
git clone https://github.com/<your-user>/axion.git
cd axion
npm install
npm run dev        # http://localhost:5180
```

| Script | What it does |
|---|---|
| `npm run dev` | Start the dev server with hot reload |
| `npm run build` | Type-check, then build the static site into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | Type-check without building |

### Deployment

`dist/` is a plain static folder with relative asset paths (`base: './'`), so it can be served from any static host or sub-folder: GitHub Pages, Netlify, Vercel or Cloudflare Pages. Once the site has an address, make the `og:image` URL in `index.html` absolute and add `og:url`, so link previews work everywhere.

The live demo runs on Cloudflare Workers static assets: `wrangler.jsonc` points it at `dist/` and answers unknown addresses with `404.html` and a real 404 status. That page is self-contained (inline styles, root-relative links), because the host serves it at any depth. GitHub Pages, Netlify and Cloudflare Pages pick up a root `404.html` on their own, and `npm run dev` / `npm run preview` answer unknown addresses the same way.

### Keyboard shortcuts

| Key | Action |
|---|---|
| `Ctrl K` / `?` | Command palette |
| `1`–`5` | Overview, Fleet, Coverage, Telemetry, Control |
| `Space` | Play / pause |
| `←` `→` | Time −/+ 10 min (`Shift`: 1 h) |
| `[` `]` | Slower / faster |
| `L` | Back to live |
| `↑` `↓` | Previous / next spacecraft |
| `M` | Globe ↔ map |

## Project structure

```text
axion/
├── index.html              # app shell, meta tags and the boot screen shown before any script runs
├── public/                 # favicons, the Open Graph image and the 404 page, served as-is
├── docs/screenshots/       # images for this README
├── wrangler.jsonc          # Cloudflare Workers deploy settings: static assets and the 404 page
└── src/
    ├── main.tsx            # entry: fonts, global styles, reduced-motion setup
    ├── App.tsx             # layout per tab, entrance and screen transitions, globe ↔ map
    ├── data/               # the fleet (orbits, classes, modes) and the ground stations
    ├── sim/
    │   ├── model.ts        # SGP4 propagation, Sun, passes, link, power and thermal model
    │   ├── clock.ts        # simulated time: live, speed, glides; ticks outside React
    │   ├── commands.ts     # command catalogue, pass-bound queue, step timings
    │   ├── effects.ts      # commands that change the physics once executed
    │   ├── incident.ts     # turns an alert into a tracked incident with an ETA
    │   ├── store.ts        # UI state (selection, tab, view, speed)
    │   └── actions.ts      # everything the keyboard and the palette can do
    ├── globe/              # R3F scene, GLSL shaders, land dots
    ├── map/                # 2D canvas map
    ├── screens/            # Fleet, Coverage, Telemetry, Control
    ├── components/         # panels, time dock, palette, incident bar, popovers, phone layout
    ├── lib/                # formatting, hotkeys, media queries, boot hand-off
    ├── assets/sats/        # spacecraft renders (WebP)
    └── styles/             # design tokens and global styles
```

## Architecture notes

- **Time is the single input.** Positions, sunlight, link, battery, temperature, pass windows and command states are all pure functions of simulated time, plus the list of planned commands. That is what makes scrubbing, ×1000 speed and rewinding past a fix work without special cases: nothing is stored that would need undoing.
- **Two speeds of state.** The clock advances in one `requestAnimationFrame` loop and is read directly by the 3D scene and the map every frame. React panels sample it at 2–4 Hz through `useSimNow`, so the interface stays light while the globe runs at full frame rate.
- **Incremental passes.** Contact windows are cached per spacecraft and extended only at the new end as time moves, and the whole fleet's cache warms up while the browser is idle after load. At ×1000 this keeps frames at 16.7 ms instead of recomputing 15 hours of passes for eleven craft.
- **Physics-aware commands.** A command flagged as physical registers an effect at the moment it completes on board, and the model reads it. The radiator switch therefore bends the temperature curve in Telemetry, the recovery ETA is found by stepping the same model forward, and rewinding before the fix brings the anomaly back.
- **Graceful failure.** Without WebGL, or if the renderer fails, the app opens on the map and says why (try `?nogl`). Every panel sits behind its own error boundary, so one failing panel shows a calm "Try again" card while the rest keeps working.

## Accessibility

- The whole dashboard can be driven from the keyboard: shortcuts for every main action, native buttons throughout, and labels on icon-only controls.
- The command palette follows the combobox/listbox pattern: the active result is announced, focus stays inside, and closing returns focus to where it was. The signed-out screen makes the dashboard behind it inert.
- Status dots carry text labels for assistive technology, and the state is also written out on the spacecraft card and in the Fleet table. Incident phases are announced once each, not on every countdown tick.
- `prefers-reduced-motion` makes interface animations finish at once, and stops the decorative drift and pulses. The simulation itself keeps moving.

## Browser support

Current evergreen browsers (Chrome, Edge, Firefox and Safari, latest two versions) on desktop and mobile, with WebGL 2 for the globe. Layouts are tuned from 360 px phones in both orientations, through tablets and 1024 × 768 laptops, up to 1440p and 5K monitors.

## License

The **source code** is released under the [MIT License](LICENSE).

The **Axion name, logo, copy and visual assets** (spacecraft renders in `src/assets/`, images in `public/` and `docs/`) were made for this project and are **not** covered by the MIT License. All rights are reserved; please do not reuse them in your own projects.

Third-party material keeps its own license: Geist fonts (SIL Open Font License 1.1), world-atlas land data (Natural Earth, public domain) and the npm dependencies listed in `package.json`.
