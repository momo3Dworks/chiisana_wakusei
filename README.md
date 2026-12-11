# 小さな惑星 · Chiisana Wakusei

**Español** · [English](README.en.md)

Un pequeño planeta vivo flotando en una galaxia entera, renderizado en tiempo real en el navegador con **React Three Fiber + WebGPU**.

Empiezas fuera de la galaxia, caes hacia uno de sus brazos y aterrizas en Chiisana: un mundo diminuto con un pueblo, bosques, océanos que reaccionan al cursor y nubes volumétricas. Desde ahí puedes viajar al resto del sistema solar y hasta el agujero negro del centro galáctico.

## Qué hay dentro

- **Chiisana**, el planeta protagonista: pueblo con aldeanos, molino, ovejas, barcos con estela, bosques, luciérnagas y luces nocturnas.
- **Seis mundos más** orbitando el mismo sol, cada uno con su propia vida:
  - **Sabaku** (砂漠), solo desierto, con caravanas y oasis.
  - **Kikai** (機械), 100 % mecánico: engranajes, trenes y robots.
  - **Mizu** (水), un océano con islas flotantes, ballenas y bioluminiscencia.
  - **Mirai** (未来), ciudad futurista de neón con tráfico orbital.
  - **Kumo** (雲), gigante gaseoso con anillos.
  - **Dyson** (ダイソン球), una estrella encerrada en una megaestructura.
- **Taiyō**, el sol, y **Singularity**, el agujero negro en el núcleo de una galaxia espiral de 90 000 partículas.
- **Intro cinematográfica**, barra de viaje entre destinos y **mapa orbital 3D** que se puede rotar.
- Interfaz en **inglés y español**.

## Técnicas

- Atmósferas con dispersión Rayleigh + Mie por raymarching, con sombra del planeta.
- Nubes volumétricas por raymarching con autosombreado y sombras sobre el terreno.
- Agua con normales procedurales, ondas interactivas con el cursor y estelas de barco.
- Nebulosa por raymarching horneada a un cubemap que alimenta la iluminación ambiental (light probe).
- Agujero negro con lente gravitacional que deforma la escena real que tiene detrás.
- Rayos de luz volumétricos en espacio de pantalla, bloom y tone mapping ACES.
- LOD por distancia: los mundos lejanos simplifican nubes y ocultan detalle.
- Todo el shading está escrito en TSL (Three Shading Language) sobre `WebGPURenderer`.

## Ejecutar

Necesitas Node 20+ y un navegador con WebGPU (Chrome o Edge recientes).

```bash
npm install
npm run dev
```

Abre http://localhost:5180.

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo en el puerto 5180 |
| `npm run build` | Build de producción en `dist/` |
| `npm run preview` | Sirve el build de producción |

### Controles

- **Arrastrar**: orbitar · **Rueda**: acercar o alejar
- **Cursor sobre el agua**: ondas · **Click**: onda más grande
- **Barra inferior o mapa orbital**: viajar a otro destino

### Parámetros de URL

| Parámetro | Efecto |
| --- | --- |
| `?focus=mech` | Abre directamente en un destino (`hero`, `desert`, `mech`, `water`, `neo`, `gas`, `dyson`, `sun`, `blackhole`) |
| `?nointro` | Omite la intro |
| `?lang=en` | Fuerza el idioma (`en` o `es`); también se cambia con el botón EN \| ES |
| `?t=175` | Adelanta el tiempo en segundos (útil para ver la noche) |
| `?cam=x,y,z` | Posición inicial de la cámara |

## Estructura

```
src/
  App.jsx            Canvas, renderer WebGPU y loader
  Scene.jsx          Composición de la escena y luces
  components/        Planeta, agua, nubes, atmósfera, cielo, galaxia, agujero negro, post, UI
  world/             Configuración, terreno, carga de assets, distribución del pueblo, destinos
  worlds/            Los seis mundos y el kit compartido con el que se construyen
  tsl/               Uniforms y utilidades de shader compartidas
  data/credits.js    Créditos que muestra la app
  i18n.js            Textos en inglés y español
public/models/       Modelos glTF
tools/shot.mjs       Capturas en Chrome headless para verificar cambios
```

## Créditos

Diseño y desarrollo: **Yeberson Orta**, Creative Developer · [X](https://x.com/MoMo3DWorks) · [LinkedIn](https://www.linkedin.com/in/yeberson-orta-tovar-43799015a/) · [Portfolio](http://yebersonortaportfolio.vercel.app/)

Los mismos créditos se pueden ver dentro de la app, en el botón **créditos**.

### Modelos 3D (Sketchfab, CC BY 4.0)

| Modelo | Autor | Uso |
| --- | --- | --- |
| [FREE Low Poly Medieval Village – 5 Houses](https://sketchfab.com/3d-models/c9f1b1ab017544d7b68c35890d27a3fc) | wErTT | Casas del pueblo |
| [Sheep 1](https://sketchfab.com/3d-models/4e1b30d8166f4824b798b76ed74ff387) | isogl | Ovejas |
| [Free Pack – Tree](https://sketchfab.com/3d-models/free-pack-tree-196525a9936a40c1ba7e74ce5c071d59) | polyone | Pinos |
| [Low Poly Nature Free](https://sketchfab.com/3d-models/low-poly-nature-free-b9b9d627d62b46418ba61de1cc1df557) | a_l_e_x_a_n_d_e_r | Árboles frondosos y de otoño |
| [Coconut Tree](https://sketchfab.com/3d-models/coconut-tree-d141941578044b0f861ca83b36d4c411) | sujirour | Palmeras |
| [Humpback Whale – animated](https://sketchfab.com/3d-models/humpback-whale-animated-marine-mammals-219ed629c9394d869bbf19d443188423) | nolanfa | Ballenas de Mizu |
| [Robot](https://sketchfab.com/3d-models/robot-93c9ff1cac014cc382e8666c873cdd70) | bumstrum | Robots de Kikai |
| [Luminaris Starship](https://sketchfab.com/3d-models/luminaris-starship-b8001c7cf83240f383ccdbe75094e468) | iggy-design | Naves de Mirai |
| [Low Poly Camel](https://sketchfab.com/3d-models/low-poly-camel-e2571167e3d846e59769b61913f1de64) | DylanSpin | Caravanas de Sabaku |

Estos modelos se usan con modificaciones (colores horneados por vértice, escala y recorte) bajo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

### Kits (Kenney, CC0)

Hexagon Kit, Fantasy Town Kit, Nature Kit y Pirate Kit de [Kenney](https://kenney.nl).

### Shaders

El agujero negro adapta el raymarch y la textura de ruido de [MisterPrada/singularity](https://github.com/MisterPrada/singularity). Ese repositorio no declara una licencia; conviene pedir permiso a su autor antes de un uso comercial o de redistribuir el código.

### Tecnología

[three.js](https://threejs.org) · [React Three Fiber](https://r3f.docs.pmnd.rs) · [drei](https://drei.docs.pmnd.rs) · [React](https://react.dev) · [Vite](https://vite.dev) · tipografía [Zen Maru Gothic](https://fonts.google.com/specimen/Zen+Maru+Gothic)
