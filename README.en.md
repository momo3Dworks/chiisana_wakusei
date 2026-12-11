# 小さな惑星 · Chiisana Wakusei

[Español](README.md) · **English**

A tiny living planet floating in an entire galaxy, rendered in real time in the browser with **React Three Fiber + WebGPU**.

You start outside the galaxy, fall towards one of its arms and land on Chiisana: a miniature world with a village, forests, oceans that react to the cursor and volumetric clouds. From there you can travel to the rest of the solar system and all the way to the black hole at the galactic core.

## What's inside

- **Chiisana**, the main planet: a village with villagers, a windmill, sheep, ships with wakes, forests, fireflies and night lights.
- **Six more worlds** orbiting the same sun, each with a life of its own:
  - **Sabaku** (砂漠), desert only, with caravans and oases.
  - **Kikai** (機械), 100% mechanical: gears, trains and robots.
  - **Mizu** (水), an ocean with floating islands, whales and bioluminescence.
  - **Mirai** (未来), a futuristic neon city with orbital traffic.
  - **Kumo** (雲), a ringed gas giant.
  - **Dyson** (ダイソン球), a star enclosed in a megastructure.
- **Taiyō**, the sun, and **Singularity**, the black hole at the core of a 90,000-particle spiral galaxy.
- **Cinematic intro**, a travel bar between destinations and a rotatable **3D orbital map**.
- Interface in **English and Spanish**.

## Techniques

- Raymarched Rayleigh + Mie atmospheric scattering, with planet shadow.
- Raymarched volumetric clouds with self-shadowing and shadows cast on the ground.
- Water with procedural normals, cursor-interactive ripples and ship wakes.
- Raymarched nebula baked into a cubemap that feeds the ambient lighting (light probe).
- Black hole with gravitational lensing that bends the actual scene behind it.
- Screen-space volumetric light shafts, bloom and ACES tone mapping.
- Distance-based LOD: far worlds simplify their clouds and hide detail.
- All shading is written in TSL (Three Shading Language) on `WebGPURenderer`.

## Running it

You need Node 20+ and a WebGPU-capable browser (recent Chrome or Edge).

```bash
npm install
npm run dev
```

Open http://localhost:5180.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on port 5180 |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serves the production build |

### Controls

- **Drag**: orbit · **Scroll**: zoom in or out
- **Cursor over water**: ripples · **Click**: a bigger ripple
- **Bottom bar or orbital map**: travel to another destination
- **EN | ES**: switch language

### URL parameters

| Parameter | Effect |
| --- | --- |
| `?focus=mech` | Opens directly at a destination (`hero`, `desert`, `mech`, `water`, `neo`, `gas`, `dyson`, `sun`, `blackhole`) |
| `?nointro` | Skips the intro |
| `?lang=en` | Forces the language (`en` or `es`); the EN \| ES button changes it too |
| `?t=175` | Fast-forwards time in seconds (handy to see the night) |
| `?cam=x,y,z` | Initial camera position |

## Structure

```
src/
  App.jsx            Canvas, WebGPU renderer and loader
  Scene.jsx          Scene composition and lights
  components/        Planet, water, clouds, atmosphere, sky, galaxy, black hole, post, UI
  world/             Configuration, terrain, asset loading, village layout, destinations
  worlds/            The six worlds and the shared kit they are built with
  tsl/               Shared uniforms and shader utilities
  data/credits.js    Credits shown in the app
  i18n.js            English and Spanish strings
public/models/       glTF models
tools/shot.mjs       Headless Chrome screenshots to verify changes
```

## Credits

Design and development: **Yeberson Orta**, Creative Developer · [X](https://x.com/MoMo3DWorks) · [LinkedIn](https://www.linkedin.com/in/yeberson-orta-tovar-43799015a/) · [Portfolio](http://yebersonortaportfolio.vercel.app/)

The same credits are available inside the app, behind the **credits** button.

### 3D models (Sketchfab, CC BY 4.0)

| Model | Author | Used for |
| --- | --- | --- |
| [FREE Low Poly Medieval Village – 5 Houses](https://sketchfab.com/3d-models/c9f1b1ab017544d7b68c35890d27a3fc) | wErTT | Village houses |
| [Sheep 1](https://sketchfab.com/3d-models/4e1b30d8166f4824b798b76ed74ff387) | isogl | Sheep |
| [Free Pack – Tree](https://sketchfab.com/3d-models/free-pack-tree-196525a9936a40c1ba7e74ce5c071d59) | polyone | Pine trees |
| [Low Poly Nature Free](https://sketchfab.com/3d-models/low-poly-nature-free-b9b9d627d62b46418ba61de1cc1df557) | a_l_e_x_a_n_d_e_r | Leafy and autumn trees |
| [Coconut Tree](https://sketchfab.com/3d-models/coconut-tree-d141941578044b0f861ca83b36d4c411) | sujirour | Palm trees |
| [Humpback Whale – animated](https://sketchfab.com/3d-models/humpback-whale-animated-marine-mammals-219ed629c9394d869bbf19d443188423) | nolanfa | Whales of Mizu |
| [Robot](https://sketchfab.com/3d-models/robot-93c9ff1cac014cc382e8666c873cdd70) | bumstrum | Robots of Kikai |
| [Luminaris Starship](https://sketchfab.com/3d-models/luminaris-starship-b8001c7cf83240f383ccdbe75094e468) | iggy-design | Starships of Mirai |
| [Low Poly Camel](https://sketchfab.com/3d-models/low-poly-camel-e2571167e3d846e59769b61913f1de64) | DylanSpin | Caravans of Sabaku |

These models are used with modifications (baked vertex colours, scale and cropping) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

### Kits (Kenney, CC0)

Hexagon Kit, Fantasy Town Kit, Nature Kit and Pirate Kit by [Kenney](https://kenney.nl).

### Shaders

The black hole adapts the raymarch and noise texture from [MisterPrada/singularity](https://github.com/MisterPrada/singularity). That repository does not declare a licence; ask its author for permission before any commercial use or before redistributing the code.

### Technology

[three.js](https://threejs.org) · [React Three Fiber](https://r3f.docs.pmnd.rs) · [drei](https://drei.docs.pmnd.rs) · [React](https://react.dev) · [Vite](https://vite.dev) · [Zen Maru Gothic](https://fonts.google.com/specimen/Zen+Maru+Gothic) typeface
