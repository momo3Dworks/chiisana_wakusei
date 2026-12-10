import * as THREE from 'three/webgpu'
import { uniform, vec3, vec2, float, Fn, fract, sin, dot, floor, mix, smoothstep, normalize } from 'three/tsl'
import { SUN_DIR, SUN_POS, R } from '../world/config.js'

// Uniforms shared by every material in the scene. Updated once per frame in <Scene/>.
export const uTime = uniform(0)
export const uSunDir = uniform(SUN_DIR.clone()) // world space, from the hero planet
export const uSunPos = uniform(SUN_POS.clone()) // world space
export const uSunLocal = uniform(SUN_DIR.clone()) // planet-local space (planet spins)
export const uPlanetR = uniform(R)

export const hash31 = Fn(([p]) => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453)))
export const hash33 = Fn(([p]) => {
  const q = vec3(
    dot(p, vec3(127.1, 311.7, 74.7)),
    dot(p, vec3(269.5, 183.3, 246.1)),
    dot(p, vec3(113.5, 271.9, 124.6)),
  )
  return fract(sin(q).mul(43758.5453))
})
export const hash21 = Fn(([p]) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453)))

/** 0 in daylight → 1 at night, for a planet-local position/direction. */
export const nightFactor = (localPos) => smoothstep(0.12, -0.22, dot(normalize(localPos), uSunLocal))

/** Tileable 3D value-noise FBM in a small RGBA volume, for cheap raymarching. */
export function makeNoiseVolume(size = 64) {
  const data = new Uint8Array(size * size * size * 4)
  const lattices = [8, 16, 32].map((n) => {
    const arr = new Float32Array(n * n * n * 4)
    for (let i = 0; i < arr.length; i++) arr[i] = Math.random()
    return { n, arr }
  })
  const amps = [0.55, 0.3, 0.15]
  const s = (t) => t * t * (3 - 2 * t)
  let o = 0
  const acc = [0, 0, 0, 0]
  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        acc[0] = acc[1] = acc[2] = acc[3] = 0
        for (let l = 0; l < 3; l++) {
          const { n, arr } = lattices[l]
          const fx = (x / size) * n, fy = (y / size) * n, fz = (z / size) * n
          const x0 = Math.floor(fx), y0 = Math.floor(fy), z0 = Math.floor(fz)
          const tx = s(fx - x0), ty = s(fy - y0), tz = s(fz - z0)
          const x1 = (x0 + 1) % n, y1 = (y0 + 1) % n, z1 = (z0 + 1) % n
          const i000 = ((z0 * n + y0) * n + x0) * 4, i100 = ((z0 * n + y0) * n + x1) * 4
          const i010 = ((z0 * n + y1) * n + x0) * 4, i110 = ((z0 * n + y1) * n + x1) * 4
          const i001 = ((z1 * n + y0) * n + x0) * 4, i101 = ((z1 * n + y0) * n + x1) * 4
          const i011 = ((z1 * n + y1) * n + x0) * 4, i111 = ((z1 * n + y1) * n + x1) * 4
          for (let c = 0; c < 4; c++) {
            const a = arr[i000 + c] + (arr[i100 + c] - arr[i000 + c]) * tx
            const b = arr[i010 + c] + (arr[i110 + c] - arr[i010 + c]) * tx
            const d = arr[i001 + c] + (arr[i101 + c] - arr[i001 + c]) * tx
            const e = arr[i011 + c] + (arr[i111 + c] - arr[i011 + c]) * tx
            const ab = a + (b - a) * ty
            const de = d + (e - d) * ty
            acc[c] += (ab + (de - ab) * tz) * amps[l]
          }
        }
        for (let c = 0; c < 4; c++) data[o++] = Math.max(0, Math.min(255, acc[c] * 255))
      }
    }
  }
  const tex = new THREE.Data3DTexture(data, size, size, size)
  tex.format = THREE.RGBAFormat
  tex.type = THREE.UnsignedByteType
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping
  tex.unpackAlignment = 1
  tex.needsUpdate = true
  return tex
}

let _vol = null
export function getNoiseVolume() {
  return (_vol ||= makeNoiseVolume(64))
}

export { float, vec3, mix, floor }
