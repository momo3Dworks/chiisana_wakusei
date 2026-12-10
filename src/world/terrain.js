import * as THREE from 'three/webgpu'
import { createNoise3D } from 'simplex-noise'
import {
  R, mulberry32, VILLAGE_DIR, POND_DIR, FOREST_DIR, OCEAN_DIR, MOUNTAIN_DIR, AUTUMN_DIR,
  VILLAGE_E1, VILLAGE_E2,
} from './config.js'

const noise = createNoise3D(mulberry32(1337))
const noiseB = createNoise3D(mulberry32(4242))

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const lerp = (a, b, t) => a + (b - a) * t
const angTo = (x, y, z, v) => Math.acos(Math.min(1, Math.max(-1, x * v.x + y * v.y + z * v.z)))

function fbm(x, y, z, oct, f) {
  let a = 1, s = 0, n = 0
  for (let i = 0; i < oct; i++) {
    s += a * noise(x * f + 11.3, y * f - 4.7, z * f + 2.9)
    n += a
    f *= 2.03
    a *= 0.5
  }
  return s / n
}

/** Terrain height above sea level (world units) for a unit direction. Negative = sea bed. */
export function heightAt(x, y, z) {
  let h = fbm(x, y, z, 5, 0.85) * 1.25 + 0.1

  // Hand placed features so the composition is always nice.
  const aO = angTo(x, y, z, OCEAN_DIR)
  h = lerp(h, -0.75, smooth(0.62, 0.2, aO) * 0.92)

  const aF = angTo(x, y, z, FOREST_DIR)
  h = lerp(h, 0.3 + h * 0.25, smooth(0.6, 0.3, aF) * 0.9)

  const aA = angTo(x, y, z, AUTUMN_DIR)
  h = lerp(h, 0.28 + h * 0.25, smooth(0.5, 0.25, aA) * 0.85)

  const aM = angTo(x, y, z, MOUNTAIN_DIR)
  h += smooth(0.42, 0.0, aM) * 1.25

  const aV = angTo(x, y, z, VILLAGE_DIR)
  h = lerp(h, 0.2, smooth(0.6, 0.4, aV))

  const aP = angTo(x, y, z, POND_DIR)
  h = lerp(h, -0.42, smooth(0.2, 0.07, aP))
  // little rocky rim around the pond
  h += Math.exp(-Math.pow((aP - 0.215) / 0.035, 2)) * 0.16 * (0.6 + 0.4 * noise(x * 9, y * 9, z * 9))

  // Shape: soft beaches, rolling hills, sharper peaks.
  if (h > 0) {
    h = h * 0.75 + Math.pow(Math.max(0, h - 0.55), 1.6) * 1.1
    h += noiseB(x * 6, y * 6, z * 6) * 0.025 * smooth(0.05, 0.3, h) * smooth(0.42, 0.6, aV)
  } else {
    h *= 1.15
  }
  return h
}

const _v = new THREE.Vector3()
export function heightAtDir(dir) {
  return heightAt(dir.x, dir.y, dir.z)
}

/** Matrix that puts an object on the surface, +Y aligned to the planet normal. */
const _q = new THREE.Quaternion()
const _qy = new THREE.Quaternion()
const _up = new THREE.Vector3(0, 1, 0)
const _s = new THREE.Vector3()
export function surfaceMatrix(dir, yaw = 0, scale = 1, lift = 0, out = new THREE.Matrix4(), forcedHeight) {
  const h = forcedHeight !== undefined ? forcedHeight : heightAtDir(dir)
  _q.setFromUnitVectors(_up, dir)
  _qy.setFromAxisAngle(_up, yaw)
  _q.multiply(_qy)
  _v.copy(dir).multiplyScalar(R + h + lift)
  if (typeof scale === 'number') _s.set(scale, scale, scale)
  else _s.copy(scale)
  return out.compose(_v, _q, _s)
}

/** Direction for a point at tangent-plane offset (u, v) world units from the village centre. */
export function villageDir(u, v, out = new THREE.Vector3()) {
  return out
    .copy(VILLAGE_DIR).multiplyScalar(R)
    .addScaledVector(VILLAGE_E1, u)
    .addScaledVector(VILLAGE_E2, v)
    .normalize()
}

const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace)
const C = {
  sand: srgb(0.96, 0.86, 0.62),
  sandWet: srgb(0.78, 0.74, 0.55),
  seabed: srgb(0.2, 0.5, 0.55),
  deep: srgb(0.05, 0.16, 0.32),
  grassA: srgb(0.42, 0.78, 0.3),
  grassB: srgb(0.3, 0.68, 0.33),
  grassC: srgb(0.62, 0.84, 0.34),
  forest: srgb(0.16, 0.5, 0.3),
  autumn: srgb(0.62, 0.66, 0.26),
  rock: srgb(0.56, 0.55, 0.62),
  rockDark: srgb(0.4, 0.4, 0.5),
  snow: srgb(0.97, 0.98, 1.0),
}

export function buildPlanetGeometries(detail = 72, waterDetail = 56) {
  // ---- terrain
  let geo = new THREE.IcosahedronGeometry(1, detail)
  geo.deleteAttribute('normal')
  geo.deleteAttribute('uv')
  geo = mergeVerts(geo)
  const pos = geo.attributes.position
  const colors = new Float32Array(pos.count * 3)
  const col = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const h = heightAt(x, y, z)
    const r = R + h
    pos.setXYZ(i, x * r, y * r, z * r)

    const n1 = noiseB(x * 2.1, y * 2.1, z * 2.1)
    const n2 = noiseB(x * 7, y * 7 + 9, z * 7)
    if (h < 0) {
      col.copy(C.sandWet).lerp(C.seabed, smooth(-0.02, -0.3, h)).lerp(C.deep, smooth(-0.3, -1.0, h))
    } else {
      col.copy(C.grassA).lerp(C.grassB, smooth(-0.3, 0.4, n1)).lerp(C.grassC, smooth(0.2, 0.8, n2) * 0.5)
      const aF = angTo(x, y, z, FOREST_DIR)
      col.lerp(C.forest, smooth(0.62, 0.3, aF) * 0.7)
      const aA = angTo(x, y, z, AUTUMN_DIR)
      col.lerp(C.autumn, smooth(0.55, 0.25, aA) * 0.75)
      col.lerp(C.rock, smooth(0.62, 0.82, h + n2 * 0.06))
      col.lerp(C.rockDark, smooth(0.9, 1.2, h) * 0.6)
      col.lerp(C.snow, smooth(1.2, 1.38, h + n2 * 0.08))
      col.lerp(C.sand, smooth(0.11, 0.035, h + n2 * 0.02))
      // rocky ring around the pond
      const aP = angTo(x, y, z, POND_DIR)
      col.lerp(C.rock, smooth(0.27, 0.22, aP) * smooth(0.02, 0.1, h))
    }
    colors[i * 3] = col.r
    colors[i * 3 + 1] = col.g
    colors[i * 3 + 2] = col.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()

  // ---- water (sea level sphere + depth attribute for shoreline effects)
  let water = new THREE.IcosahedronGeometry(1, waterDetail)
  water.deleteAttribute('normal')
  water.deleteAttribute('uv')
  water = mergeVerts(water)
  const wp = water.attributes.position
  const depth = new Float32Array(wp.count)
  for (let i = 0; i < wp.count; i++) {
    const x = wp.getX(i), y = wp.getY(i), z = wp.getZ(i)
    depth[i] = -heightAt(x, y, z)
    wp.setXYZ(i, x * R, y * R, z * R)
  }
  water.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1))
  water.computeVertexNormals()
  water.computeBoundingSphere()
  return { terrain: geo, water }
}

// Weld duplicated vertices of a non-indexed sphere.
function mergeVerts(geo) {
  const pos = geo.attributes.position
  const map = new Map()
  const verts = []
  const index = new Uint32Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const key = `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`
    let id = map.get(key)
    if (id === undefined) {
      id = verts.length / 3
      // re-normalise to kill precision seams
      const l = Math.hypot(x, y, z)
      verts.push(x / l, y / l, z / l)
      map.set(key, id)
    }
    index[i] = id
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3))
  out.setIndex(new THREE.BufferAttribute(index, 1))
  return out
}

export { smooth, lerp, VILLAGE_E1, VILLAGE_E2 }
