import * as THREE from 'three/webgpu'
import {
  R, mulberry32, VILLAGE_DIR, POND_DIR, FOREST_DIR, AUTUMN_DIR, OCEAN_DIR, VILLAGE_E1, VILLAGE_E2,
} from './config.js'
import { heightAtDir, surfaceMatrix, villageDir } from './terrain.js'

const rng = mulberry32(20261210)
const rand = (a = 0, b = 1) => a + (b - a) * rng()
const pick = (arr) => arr[Math.floor(rng() * arr.length)]

function randDir(out = new THREE.Vector3()) {
  const z = rand(-1, 1), a = rand(0, Math.PI * 2), s = Math.sqrt(1 - z * z)
  return out.set(s * Math.cos(a), z, s * Math.sin(a))
}
function randDirNear(center, maxAngle, out = new THREE.Vector3()) {
  // uniform-ish in a spherical cap
  const ang = maxAngle * Math.sqrt(rng())
  const az = rand(0, Math.PI * 2)
  const t = new THREE.Vector3(1, 0, 0)
  if (Math.abs(center.x) > 0.9) t.set(0, 1, 0)
  const e1 = t.sub(center.clone().multiplyScalar(t.dot(center))).normalize()
  const e2 = new THREE.Vector3().crossVectors(center, e1)
  return out
    .copy(center).multiplyScalar(Math.cos(ang))
    .addScaledVector(e1, Math.sin(ang) * Math.cos(az))
    .addScaledVector(e2, Math.sin(ang) * Math.sin(az))
    .normalize()
}

/** Oriented placement: +Y = planet normal, +Z = given tangent direction. */
const _x = new THREE.Vector3(), _z = new THREE.Vector3(), _p = new THREE.Vector3()
export function orientedMatrix(dir, forward, scale = 1, lift = 0, out = new THREE.Matrix4()) {
  _z.copy(forward).addScaledVector(dir, -forward.dot(dir)).normalize()
  _x.crossVectors(dir, _z).normalize()
  out.makeBasis(_x, dir, _z)
  const s = typeof scale === 'number' ? [scale, scale, scale] : scale
  out.scale(new THREE.Vector3(s[0], s[1], s[2]))
  _p.copy(dir).multiplyScalar(R + heightAtDir(dir) + lift)
  out.setPosition(_p)
  return out
}

export function buildLayout(assets) {
  const inst = {} // name -> Matrix4[]
  const add = (name, m) => (inst[name] ||= []).push(m)
  const taken = [] // {dir, r}
  const free = (dir, r) => {
    for (const t of taken) if (dir.distanceTo(t.dir) * R < r + t.r) return false
    return true
  }
  const angV = (d) => d.angleTo(VILLAGE_DIR)
  const angP = (d) => d.angleTo(POND_DIR)

  // ------------------------------------------------------------ village
  const village = { houses: [], lanterns: [], chimneys: [], windows: [], mill: null, fountain: null }
  const centerPos = VILLAGE_DIR.clone().multiplyScalar(R)
  const place = (name, u, v, scale, { face = 'in', yaw = 0, lift = 0, r = 0.5 } = {}) => {
    const dir = villageDir(u, v)
    const pos = dir.clone().multiplyScalar(R)
    let fwd = centerPos.clone().sub(pos)
    if (fwd.lengthSq() < 1e-4) fwd.copy(VILLAGE_E2)
    if (face === 'out') fwd.negate()
    if (yaw) fwd.applyAxisAngle(dir, yaw)
    const m = orientedMatrix(dir, fwd, scale, lift)
    add(name, m)
    taken.push({ dir, r })
    return { dir, m }
  }
  const polar = (r, deg) => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)]

  village.fountain = place('fountain-round', 0, 0, 0.72, { r: 0.9 })
  for (let i = 0; i < 6; i++) {
    const [u, v] = polar(1.55, i * 60 + 30)
    const l = place('lantern', u, v, 0.5, { r: 0.15 })
    village.lanterns.push(l)
  }
  ;[[1.18, 62, 'stall-red'], [1.18, 178, 'stall-green'], [1.18, 300, 'stall-red']].forEach(([r, a, n]) => {
    const [u, v] = polar(r, a)
    place(n, u, v, 0.55, { r: 0.4, face: 'in' })
  })
  {
    const [u, v] = polar(2.0, 2)
    place('cart', u, v, 0.55, { r: 0.4, yaw: 1.2 })
  }
  ;[45, 135, 225, 315].forEach((a, i) => {
    const [u, v] = polar(1.82, a)
    place(i % 2 ? 'banner-red' : 'banner-green', u, v, 0.55, { r: 0.1 })
  })

  const HS = 1.3
  let hi = 0
  const house = (r, deg, scale = HS, opts = {}) => {
    const [u, v] = polar(r, deg)
    const name = `house-${hi++ % 5}`
    const sc = scale * rand(0.9, 1.08)
    const h = place(name, u, v, sc, { r: 0.75, yaw: rand(-0.15, 0.15) + (opts.turn || 0), lift: -0.03, ...opts })
    village.houses.push({ ...h, name, scale: sc })
    return h
  }
  ;[28, 62, 118, 152, 208, 242, 298, 332].forEach((a) => house(2.4, a))
  ;[20, 45, 70, 110, 160, 200, 250, 290, 340].forEach((a, i) => house(4.1 + (i % 3) * 0.12, a, HS * 1.12))
  // sheep meadow just outside the ring of houses
  village.meadow = polar(5.3, 78)
  {
    const [u, v] = polar(4.15, 135)
    place('unit-tower', u, v, 2.9, { r: 0.8 })
    const [u2, v2] = polar(4.3, 225)
    village.mill = place('mill-body', u2, v2, 3.3, { r: 0.9 })
    const [u3, v3] = polar(4.5, 315)
    place('unit-wall-tower', u3, v3, 2.6, { r: 0.7 })
  }

  // little camp between the village and the forest
  {
    const camp = VILLAGE_DIR.clone().lerp(FOREST_DIR, 0.56).normalize()
    const t = new THREE.Vector3().crossVectors(camp, new THREE.Vector3(0, 1, 0)).normalize()
    const b = new THREE.Vector3().crossVectors(camp, t)
    const at = (u, v) => camp.clone().multiplyScalar(R).addScaledVector(t, u).addScaledVector(b, v).normalize()
    const cf = at(0, 0)
    add('campfire_stones', orientedMatrix(cf, t, 1.1))
    taken.push({ dir: cf, r: 0.5 })
    village.campfire = cf
    ;[[0.9, 0.5, 2.2], [-0.8, 0.7, 0.6], [0.1, -1.0, 4.2]].forEach(([u, v, yaw]) => {
      const d = at(u, v)
      add('tent_smallOpen', orientedMatrix(d, cf.clone().sub(d), 1.25))
      taken.push({ dir: d, r: 0.6 })
    })
    const d = at(-1.0, -0.5)
    add('log_stack', orientedMatrix(d, t, 1.2))
    taken.push({ dir: d, r: 0.4 })
  }

  // ------------------------------------------------------------ nature
  const landOK = (dir, minH = 0.12, maxH = 0.8) => {
    const h = heightAtDir(dir)
    return h > minH && h < maxH && angV(dir) > 0.5 && angP(dir) > 0.27
  }
  // tree models are normalised to height 1 → scale is the height in world units
  const tree = (names, dir, sMin, sMax, r = 0.42) => {
    if (!free(dir, r)) return false
    const s = rand(sMin, sMax) * 1.55
    add(pick(names), surfaceMatrix(dir, rand(0, 6.28), new THREE.Vector3(s, s * rand(0.9, 1.15), s), -0.04 * s))
    taken.push({ dir: dir.clone(), r })
    return true
  }
  const list = (prefix) => Array.from({ length: assets[`${prefix}-count`] ?? assets['leafy-count'] }, (_, i) => `${prefix}-${i}`)
  const PINES = list('pine')
  const LEAFY = list('leafy')
  const FALL = list('fall')
  const d = new THREE.Vector3()

  for (let i = 0; i < 420; i++) {
    randDirNear(FOREST_DIR, 0.6, d)
    if (landOK(d)) tree(rng() < 0.75 ? PINES : LEAFY, d, 0.85, 1.35, 0.36)
  }
  for (let i = 0; i < 200; i++) {
    randDirNear(AUTUMN_DIR, 0.5, d)
    if (landOK(d)) tree(rng() < 0.8 ? FALL : LEAFY, d, 0.85, 1.3, 0.4)
  }
  for (let i = 0; i < 520; i++) {
    randDir(d)
    if (landOK(d, 0.14, 0.7)) tree(rng() < 0.5 ? LEAFY : PINES, d, 0.75, 1.2, 0.6)
  }
  // a few trees framing the village
  for (let i = 0; i < 60; i++) {
    randDirNear(VILLAGE_DIR, 0.62, d)
    const a = angV(d)
    if (a > 0.5 && heightAtDir(d) > 0.12 && angP(d) > 0.27) tree(LEAFY, d, 0.8, 1.15, 0.5)
  }
  // palms on beaches
  let palms = 0
  for (let i = 0; i < 6000 && palms < 46; i++) {
    randDir(d)
    const h = heightAtDir(d)
    if (h > 0.035 && h < 0.11 && angV(d) > 0.5 && tree(['palm'], d, 0.95, 1.4, 0.7)) palms++
  }
  // rocks: scattered + a ring around the pond
  const ROCKS = ['rock_largeA', 'rock_largeC', 'rock_tallA', 'rock_tallC', 'stone_tallB', 'stone_largeB']
  for (let i = 0; i < 300; i++) {
    randDir(d)
    const h = heightAtDir(d)
    if (h > 0.05 && angV(d) > 0.5 && free(d, 0.5)) {
      const s = rand(0.7, 1.6) * (h > 0.7 ? 1.4 : 1)
      add(pick(ROCKS), surfaceMatrix(d, rand(0, 6.28), s, -0.08))
      taken.push({ dir: d.clone(), r: 0.45 })
    }
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rand(-0.1, 0.1)
    const t = new THREE.Vector3(1, 0, 0)
    const e1 = t.sub(POND_DIR.clone().multiplyScalar(t.dot(POND_DIR))).normalize()
    const e2 = new THREE.Vector3().crossVectors(POND_DIR, e1)
    const ang = 0.215 + rand(-0.012, 0.02)
    d.copy(POND_DIR).multiplyScalar(Math.cos(ang))
      .addScaledVector(e1, Math.sin(ang) * Math.cos(a)).addScaledVector(e2, Math.sin(ang) * Math.sin(a)).normalize()
    if (i % 5 === 2) continue // leave gaps as little beaches
    add(pick(['rock_tallA', 'rock_tallC', 'stone_tallB', 'rock_largeA']), surfaceMatrix(d, rand(0, 6.28), rand(1.1, 1.9), -0.1))
    taken.push({ dir: d.clone(), r: 0.5 })
  }
  // undergrowth
  const SMALL = ['flower_redA', 'flower_yellowA', 'flower_purpleA', 'mushroom_redGroup', 'plant_bush', 'plant_bushLarge', 'grass_large', 'grass_large']
  for (let i = 0; i < 1500; i++) {
    if (i < 500) randDirNear(VILLAGE_DIR, 0.9, d)
    else randDir(d)
    const h = heightAtDir(d)
    const a = angV(d)
    // keep the plaza & roads clear
    if (h > 0.1 && h < 0.62 && a > 0.5 && free(d, 0.16)) {
      const n = pick(SMALL)
      add(n, surfaceMatrix(d, rand(0, 6.28), rand(0.9, 1.5) * (n.startsWith('flower') ? 1.5 : 1), -0.02))
      taken.push({ dir: d.clone(), r: 0.12 })
    }
  }
  for (let i = 0; i < 26; i++) {
    randDir(d)
    if (landOK(d) && free(d, 0.3)) {
      add('stump_round', surfaceMatrix(d, rand(0, 6.28), 1.1))
      taken.push({ dir: d.clone(), r: 0.3 })
    }
  }

  // forest fireflies anchors
  const fireflies = []
  for (let i = 0; i < 150; i++) {
    const c = i % 3 === 0 ? VILLAGE_DIR : FOREST_DIR
    randDirNear(c, i % 3 === 0 ? 0.5 : 0.6, d)
    const h = heightAtDir(d)
    if (h > 0.05) fireflies.push({ dir: d.clone(), h, phase: rand(0, 100) })
  }

  return { inst, village, fireflies }
}

export const VEGETATION = /^(tree_|plant_|grass_|flower_|mushroom_|pine-|leafy-|fall-|palm)/
export { OCEAN_DIR, VILLAGE_E1, VILLAGE_E2 }
