import * as THREE from 'three/webgpu'

// Registry of places the camera can travel to. Positions are world-space and updated every frame
// by whoever owns the body (the hero planet never moves: it is the origin).
export const DESTINATIONS = [
  { id: 'hero', color: '#7fe08a', dark: '#2a7fd6', label: 'Chiisana', jp: '小さな惑星' },
  { id: 'desert', color: '#f0b46a', dark: '#a85e2a', label: 'Sabaku', jp: '砂漠' },
  { id: 'mech', color: '#b9a79c', dark: '#5a4038', label: 'Kikai', jp: '機械' },
  { id: 'water', color: '#4fd8e8', dark: '#0c4fa8', label: 'Mizu', jp: '水' },
  { id: 'neo', color: '#c58bff', dark: '#3a2a9a', label: 'Mirai', jp: '未来' },
  { id: 'gas', color: '#ffc9d8', dark: '#c98a6a', label: 'Kumo', jp: '雲' },
  { id: 'dyson', color: '#8fe9ff', dark: '#2a6a9a', label: 'Dyson', jp: 'ダイソン球' },
  { id: 'sun', color: '#ffc35a', dark: '#ff8a2a', label: 'Taiyō', jp: '太陽' },
  { id: 'blackhole', color: '#ff9a3c', dark: '#000', label: 'Singularity', jp: '特異点' },
]

export const bodies = {} // id -> { pos: Vector3, radius, view, min, max }
export function registerBody(id, radius, opts = {}) {
  bodies[id] = { pos: new THREE.Vector3(), radius, view: radius * 3.3, min: radius * 1.55, max: radius * 9, ...opts }
  return bodies[id]
}

let current = new URLSearchParams(location.search).get('focus') || 'hero'
const listeners = new Set()
export const focus = {
  get: () => current,
  set(id) {
    if (id === current) return
    current = id
    listeners.forEach((l) => l())
  },
  subscribe(l) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
}

// Opening fly-in from outside the galaxy. Skipped when the URL pins a camera / destination.
const q = new URLSearchParams(location.search)
const introListeners = new Set()
let introState = q.has('cam') || q.has('focus') || q.has('nointro') ? 'done' : 'waiting' // waiting → playing → done
export const intro = {
  freeze: q.has('intro') && q.get('intro') !== '' ? Number(q.get('intro')) : null, // debug: ?intro=0.4
  fast: false,
  get: () => introState,
  set(s) {
    if (s === introState) return
    introState = s
    introListeners.forEach((l) => l())
  },
  start: () => introState === 'waiting' && intro.set('playing'),
  skip: () => (intro.fast = true),
  subscribe(l) {
    introListeners.add(l)
    return () => introListeners.delete(l)
  },
}
