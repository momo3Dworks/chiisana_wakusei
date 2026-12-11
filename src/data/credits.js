// Single source of truth for the in-app credits panel. Keep README.md and public/CREDITS.txt in sync.
const sk = (id) => `https://sketchfab.com/3d-models/${id}`

export const MODELS = [
  { title: 'FREE Low Poly Medieval Village – 5 Houses', author: 'wErTT', use: { en: 'Houses of the Chiisana village', es: 'Casas del pueblo de Chiisana' }, url: sk('c9f1b1ab017544d7b68c35890d27a3fc') },
  { title: 'Sheep 1', author: 'isogl', use: { en: 'Sheep in the meadow', es: 'Ovejas del prado' }, url: sk('4e1b30d8166f4824b798b76ed74ff387') },
  { title: 'Free Pack – Tree', author: 'polyone', use: { en: 'Pine trees of the forest', es: 'Pinos del bosque' }, url: sk('free-pack-tree-196525a9936a40c1ba7e74ce5c071d59') },
  { title: 'Low Poly Nature Free', author: 'a_l_e_x_a_n_d_e_r', use: { en: 'Leafy and autumn trees', es: 'Árboles frondosos y de otoño' }, url: sk('low-poly-nature-free-b9b9d627d62b46418ba61de1cc1df557') },
  { title: 'Coconut Tree', author: 'sujirour', use: { en: 'Palm trees on the coast and oases', es: 'Palmeras de la costa y oasis' }, url: sk('coconut-tree-d141941578044b0f861ca83b36d4c411') },
  { title: 'Humpback Whale – animated', author: 'nolanfa', use: { en: 'Flying whales of Mizu', es: 'Ballenas voladoras de Mizu' }, url: sk('humpback-whale-animated-marine-mammals-219ed629c9394d869bbf19d443188423') },
  { title: 'Robot', author: 'bumstrum', use: { en: 'Robots of Kikai', es: 'Robots de Kikai' }, url: sk('robot-93c9ff1cac014cc382e8666c873cdd70') },
  { title: 'Luminaris Starship', author: 'iggy-design', use: { en: 'Starships of Mirai', es: 'Naves de Mirai' }, url: sk('luminaris-starship-b8001c7cf83240f383ccdbe75094e468') },
  { title: 'Low Poly Camel', author: 'DylanSpin', use: { en: 'Caravans of Sabaku', es: 'Caravanas de Sabaku' }, url: sk('low-poly-camel-e2571167e3d846e59769b61913f1de64') },
]

export const KITS = [
  { title: 'Hexagon Kit', use: { en: 'Windmill, towers and village pieces', es: 'Molino, torres y piezas del pueblo' } },
  { title: 'Fantasy Town Kit', use: { en: 'Fountain, stalls, lanterns and carts', es: 'Fuente, puestos, faroles y carros' } },
  { title: 'Nature Kit', use: { en: 'Rocks, bushes, flowers and stumps', es: 'Rocas, arbustos, flores y tocones' } },
  { title: 'Pirate Kit', use: { en: 'Ships on the ocean', es: 'Barcos del océano' } },
]

export const SHADERS = [
  {
    title: 'Singularity',
    author: 'MisterPrada',
    use: { en: 'Black hole raymarch and its noise texture, adapted and optimised for this scene', es: 'Raymarch del agujero negro y su textura de ruido, adaptado y optimizado para esta escena' },
    url: 'https://github.com/MisterPrada/singularity',
  },
]

export const TECH = [
  ['three.js', { en: 'WebGPURenderer + TSL', es: 'WebGPURenderer + TSL' }, 'https://threejs.org'],
  ['React Three Fiber', { en: 'Declarative scene', es: 'Escena declarativa' }, 'https://r3f.docs.pmnd.rs'],
  ['drei', { en: 'Orbit controls', es: 'Controles de órbita' }, 'https://drei.docs.pmnd.rs'],
  ['React', { en: 'Interface', es: 'Interfaz' }, 'https://react.dev'],
  ['Vite', { en: 'Build and dev server', es: 'Build y dev server' }, 'https://vite.dev'],
  ['Zen Maru Gothic', { en: 'Typeface (SIL OFL)', es: 'Tipografía (SIL OFL)' }, 'https://fonts.google.com/specimen/Zen+Maru+Gothic'],
]

export const AUTHOR = {
  name: 'Yeberson Orta',
  role: 'Creative Developer',
  links: [
    ['X', 'https://x.com/MoMo3DWorks'],
    ['LinkedIn', 'https://www.linkedin.com/in/yeberson-orta-tovar-43799015a/'],
    ['Portfolio', 'http://yebersonortaportfolio.vercel.app/'],
  ],
}
