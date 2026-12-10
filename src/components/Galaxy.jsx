import * as THREE from 'three/webgpu'
import {
  vec3, vec4, float, uv, length, smoothstep, pow, clamp, instancedBufferAttribute, modelWorldMatrix, cameraPosition,
  varying, sin, instanceIndex,
} from 'three/tsl'
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { BLACK_HOLE_POS, GALAXY_QUAT, mulberry32 } from '../world/config.js'
import { uTime } from '../tsl/common.js'

const COUNT = 90000
const RADIUS = 21000 // the solar system sits ~9500 from the core, about half way out
const CORE = 1250
const ARMS = 3
const SPIN = 0.0012 // rad / s

function createGalaxy() {
  const rng = mulberry32(4242)
  const gauss = () => (rng() + rng() + rng() + rng() - 2) * 0.86
  const pos = new Float32Array(COUNT * 3)
  const col = new Float32Array(COUNT * 3)
  const size = new Float32Array(COUNT)
  const c = new THREE.Color()
  const warm = new THREE.Color('#ffd09a'), blue = new THREE.Color('#9fc0ff'), pink = new THREE.Color('#ff6fae'), white = new THREE.Color('#ffffff')
  for (let i = 0; i < COUNT; i++) {
    const k = rng()
    let r, a, y, s
    if (k < 0.16) {
      // bulge around the singularity (kept clear of the accretion disc)
      r = 1000 + Math.abs(gauss()) * 1500
      a = rng() * Math.PI * 2
      y = gauss() * 420 * Math.exp(-r / 3400)
      c.copy(warm).lerp(white, rng() * 0.35)
      s = 26 + rng() * 40
    } else {
      // logarithmic spiral arms + a faint inter-arm disc
      r = CORE + Math.pow(rng(), 0.75) * (RADIUS - CORE)
      const inArm = k < 0.86
      const arm = Math.floor(rng() * ARMS)
      const spread = inArm ? gauss() * (0.16 + 0.1 * (r / RADIUS)) : rng() * Math.PI * 2
      a = (arm / ARMS) * Math.PI * 2 + Math.log(r / CORE) * 2.35 + spread
      r += gauss() * 330
      y = gauss() * (110 + r * 0.012)
      const t = r / RADIUS
      c.copy(warm).lerp(blue, Math.min(1, t * 1.6 + rng() * 0.3))
      if (inArm && rng() < 0.09) c.copy(pink) // star forming regions
      if (rng() < 0.05) c.copy(white)
      s = 22 + Math.pow(rng(), 5) * 80
      if (inArm && rng() < 0.006) {
        // soft glowing dust lanes
        s = 900 + rng() * 1200
        c.multiplyScalar(0.09)
      }
    }
    pos.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3)
    const g = 0.55 + rng() * 0.75
    col.set([c.r * g, c.g * g, c.b * g], i * 3)
    size[i] = s
  }

  const aPos = instancedBufferAttribute(new THREE.InstancedBufferAttribute(pos, 3))
  const aCol = instancedBufferAttribute(new THREE.InstancedBufferAttribute(col, 3))
  const aSize = instancedBufferAttribute(new THREE.InstancedBufferAttribute(size, 1))
  const mat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
  mat.positionNode = aPos
  mat.scaleNode = aSize
  // stars right next to the camera would be huge blobs: fade them out
  const dist = varying(length(modelWorldMatrix.mul(vec4(aPos, 1)).xyz.sub(cameraPosition)))
  const twinkle = varying(sin(uTime.mul(1.3).add(float(instanceIndex).mul(12.9898))).mul(0.2).add(0.9))
  const d = length(uv().sub(0.5)).mul(2)
  const glow = pow(clamp(float(1).sub(d), 0, 1), 2.4)
  mat.colorNode = vec4(aCol.mul(glow).mul(twinkle).mul(smoothstep(260, 1500, dist)).mul(0.6), 1)

  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, COUNT)
  mesh.frustumCulled = false
  mesh.renderOrder = 2

  // Galactic plane: as close as possible to the black hole's accretion disc, but passing through the
  // solar system (the origin) so that we live inside the disc.
  const toUs = BLACK_HOLE_POS.clone().negate().normalize()
  const base = GALAXY_QUAT.clone()
  // put the solar system inside an arm: rotate the disc about its axis so an arm passes through the origin
  const local = toUs.clone().multiplyScalar(BLACK_HOLE_POS.length()).applyQuaternion(base.clone().invert())
  const want = Math.log(BLACK_HOLE_POS.length() / CORE) * 2.35 + 0.22 // just off the arm's spine
  const phase = Math.atan2(local.z, local.x) - want
  const group = new THREE.Group()
  group.position.copy(BLACK_HOLE_POS)
  group.add(mesh)
  return { group, base, phase }
}

const _q = new THREE.Quaternion()
const _y = new THREE.Vector3(0, 1, 0)
/** Spiral galaxy of particles with the singularity at its core; the solar system lives in one of its arms. */
export default function Galaxy() {
  const g = useMemo(createGalaxy, [])
  useFrame(() => {
    // position (r, a) in the disc maps to world angle -(a) about Y, so add the phase with matching sign
    g.group.quaternion.copy(g.base).multiply(_q.setFromAxisAngle(_y, -g.phase - uTime.value * SPIN))
  })
  return <primitive object={g.group} />
}
