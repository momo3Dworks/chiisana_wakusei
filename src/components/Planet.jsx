import * as THREE from 'three/webgpu'
import {
  Fn, Loop, vec2, vec3, vec4, float, positionLocal, normalLocal, attribute, uniformArray, length, normalize, dot, exp, cos,
  sin, mix, smoothstep, select, mx_noise_float, mx_noise_vec3, transformNormalToView, atan, fract, abs, max, clamp, step, PI,
} from 'three/tsl'
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { R, VILLAGE_DIR, VILLAGE_E1, VILLAGE_E2 } from '../world/config.js'
import { buildPlanetGeometries, heightAtDir } from '../world/terrain.js'
import { uTime, nightFactor } from '../tsl/common.js'
import { cloudShadow } from './Clouds.jsx'

// ---------------------------------------------------------------- ripples
const N_RIPPLES = 24
const rippleData = Array.from({ length: N_RIPPLES }, () => new THREE.Vector4(0, 1, 0, -100))
const uRipples = uniformArray(rippleData)
let rippleCursor = 0
/** dir: planet-local unit vector. amp scales the ripple strength. */
export function addRipple(dir, amp = 1) {
  rippleData[rippleCursor].set(dir.x * amp, dir.y * amp, dir.z * amp, uTime.value)
  rippleCursor = (rippleCursor + 1) % N_RIPPLES
}

// ---------------------------------------------------------------- boat wakes
// Each boat keeps a short polyline of where its stern has been. The water shader draws the
// classic widening V (two foam lines) plus the churned wash in the middle along that polyline.
export const WAKE_BOATS = 3
export const WAKE_SEGS = 16
const N_WAKE = WAKE_BOATS * WAKE_SEGS
const wakeA = Array.from({ length: N_WAKE }, () => new THREE.Vector4(0, R, 0, -1000))
const wakeB = Array.from({ length: N_WAKE }, () => new THREE.Vector4(0, R, 0, -1000))
const uWakeA = uniformArray(wakeA)
const uWakeB = uniformArray(wakeB)
/** points: newest first, each {p: Vector3 (planet-local), t: seconds} */
export function setWake(boat, points) {
  for (let i = 0; i < WAKE_SEGS; i++) {
    const a = points[i], b = points[i + 1]
    wakeA[boat * WAKE_SEGS + i].set(a.p.x, a.p.y, a.p.z, a.t)
    wakeB[boat * WAKE_SEGS + i].set(b.p.x, b.p.y, b.p.z, b.t)
  }
}

// ---------------------------------------------------------------- terrain
function createTerrainMaterial() {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.93, metalness: 0 })
  const E1 = vec3(VILLAGE_E1.x, VILLAGE_E1.y, VILLAGE_E1.z)
  const E2 = vec3(VILLAGE_E2.x, VILLAGE_E2.y, VILLAGE_E2.z)
  const V = vec3(VILLAGE_DIR.x, VILLAGE_DIR.y, VILLAGE_DIR.z)

  const P = positionLocal
  const base = attribute('color', 'vec3')
  const n = mx_noise_float(P.mul(1.7))
  const detail = mx_noise_float(P.mul(8.5))
  const u = dot(P, E1)
  const v = dot(P, E2)
  const r = length(vec2(u, v))
  const facing = smoothstep(0.84, 0.9, dot(normalize(P), V))

  mat.colorNode = Fn(() => {
    let col = base.mul(n.mul(0.12).add(detail.mul(0.07)).add(0.95))
    // village: plaza + ring road + four spokes, drawn procedurally so they stay crisp
    const wob = mx_noise_float(P.mul(3.3)).mul(0.14)
    const plaza = smoothstep(1.85, 1.6, r.add(wob))
    const ring = smoothstep(0.3, 0.15, abs(r.sub(3.05).add(wob)))
    const a = atan(v, u)
    const q = fract(a.div(PI.div(2)).add(0.5)).sub(0.5).mul(PI.div(2))
    const spoke = smoothstep(0.27, 0.13, r.mul(abs(sin(q))).add(wob.mul(0.5))).mul(smoothstep(5.2, 4.4, r))
    const path = max(plaza, max(ring, spoke)).mul(facing)
    const dirt = vec3(0.72, 0.5, 0.3).mul(detail.mul(0.18).add(0.95))
    col = mix(col, dirt, path.mul(0.92))
    return col.mul(cloudShadow(P))
  })()

  // warm light pooling in the village at night (cheap stand-in for dozens of point lights)
  mat.emissiveNode = vec3(1.0, 0.56, 0.22)
    .mul(exp(r.mul(r).div(-11)))
    .mul(facing)
    .mul(nightFactor(P))
    .mul(0.11)
  return mat
}

// ---------------------------------------------------------------- water
function createWaterMaterial() {
  const mat = new THREE.MeshPhysicalNodeMaterial({
    roughness: 0.08,
    metalness: 0,
    transparent: true,
    depthWrite: false,
  })
  const P = positionLocal
  const t = uTime
  const depth = attribute('aDepth', 'float')

  // gentle swell
  mat.positionNode = positionLocal.add(
    normalLocal.mul(mx_noise_float(positionLocal.mul(0.9).add(vec3(t.mul(0.25), 0, t.mul(0.18)))).mul(0.035)),
  )

  // interactive ripples: expanding rings from the last N cursor / boat positions.
  // Returns xyz = surface gradient (for the normal), w = wave height (for crest highlights).
  const rippleField = Fn(() => {
    const acc = vec4(0).toVar()
    Loop(N_RIPPLES, ({ i }) => {
      const rp = uRipples.element(i)
      const amp = length(rp.xyz)
      const c = rp.xyz.div(amp).mul(R)
      const age = t.sub(rp.w)
      const dv = P.sub(c)
      const d = length(dv)
      const x = d.sub(age.mul(2.1))
      const env = exp(x.mul(x).mul(-2.6))
        .mul(exp(age.mul(-0.8)))
        .mul(smoothstep(0.0, 0.1, age))
        .mul(amp)
      const ph = x.mul(8.5)
      acc.addAssign(vec4(dv.div(d.add(0.001)).mul(cos(ph).mul(env)), sin(ph).mul(env)))
    })
    return acc
  })

  // custom procedural normals: three layers of moving noise + the ripple rings
  mat.normalNode = Fn(() => {
    const dir = normalize(P)
    const n1 = mx_noise_vec3(P.mul(1.25).add(vec3(t.mul(0.2), t.mul(0.12), 0)))
    const n2 = mx_noise_vec3(P.mul(3.4).sub(vec3(0, t.mul(0.3), t.mul(0.22))))
    const n3 = mx_noise_vec3(P.mul(9.0).add(vec3(t.mul(0.5), 0, t.mul(-0.4))))
    const nv = n1.mul(0.55).add(n2.mul(0.33)).add(n3.mul(0.12))
    const pert = nv.sub(dir.mul(dot(nv, dir))).mul(0.34)
    const grad = rippleField().xyz
    const gT = grad.sub(dir.mul(dot(grad, dir)))
    return transformNormalToView(normalize(dir.add(pert).sub(gT.mul(0.9))))
  })()

  const nz = mx_noise_float(P.mul(4.0).add(vec3(t.mul(0.3), t.mul(0.2), 0)))
  const foamEdge = smoothstep(0.075, 0.0, depth.add(nz.mul(0.035)))
  const bands = smoothstep(0.72, 1.0, sin(depth.mul(36).sub(t.mul(1.5)).add(nz.mul(3.2))))
    .mul(smoothstep(0.34, 0.04, depth))
    .mul(0.65)
  const foam = clamp(foamEdge.add(bands), 0, 1)

  const wake = Fn(() => {
    const w = float(0).toVar()
    Loop(N_WAKE, ({ i }) => {
      const A = uWakeA.element(i)
      const B = uWakeB.element(i)
      const pa = P.sub(A.xyz)
      const ba = B.xyz.sub(A.xyz)
      const hr = dot(pa, ba).div(dot(ba, ba).add(0.00001))
      const h = clamp(hr, 0, 1)
      const inside = step(0, hr).mul(step(hr, 1)) // no round caps → clean V arms instead of rings
      const d = length(pa.sub(ba.mul(h)))
      const age = max(t.sub(mix(A.w, B.w, h)), 0)
      const sc = select(i.greaterThanEqual(WAKE_SEGS * 2), float(0.34), float(1.0)) // last boat is the tiny row boat
      const width = age.mul(0.17).add(0.04).mul(sc)
      const wash = smoothstep(width.mul(0.6), 0, d).mul(exp(age.mul(-0.75))).mul(0.85)
      const e = d.sub(width).div(sc.mul(0.03).add(age.mul(0.014)))
      const arms = exp(e.mul(e).negate()).mul(exp(age.mul(-0.33))).mul(inside)
      w.assign(max(w, max(wash, arms)))
    })
    return w
  })

  mat.colorNode = Fn(() => {
    const shallow = vec3(0.16, 0.86, 0.8)
    const mid = vec3(0.03, 0.47, 0.78)
    const deep = vec3(0.012, 0.13, 0.42)
    let col = mix(shallow, mid, smoothstep(0.0, 0.34, depth))
    col = mix(col, deep, smoothstep(0.3, 0.95, depth))
    // ripple crests catch the light, troughs go a touch darker
    const h = rippleField().w
    col = col.add(vec3(0.45, 0.8, 0.85).mul(smoothstep(0.15, 0.9, h)).mul(0.55)).mul(float(1).sub(smoothstep(0.1, 0.9, h.negate()).mul(0.25)))
    const wk = wake().mul(mx_noise_float(P.mul(7.0).add(vec3(0, t.mul(0.6), 0))).mul(0.35).add(0.75))
    col = mix(col, vec3(0.93, 0.98, 1.0), clamp(wk, 0, 1).mul(0.85))
    return mix(col, vec3(1), foam).mul(cloudShadow(P))
  })()
  mat.opacityNode = clamp(mix(float(0.55), float(0.96), smoothstep(0.0, 0.5, depth)).add(foam), 0, 1)
  mat.roughnessNode = mix(float(0.07), float(0.6), foam)
  return mat
}

// ---------------------------------------------------------------- component
const _ray = new THREE.Ray()
const _inv = new THREE.Matrix4()
const _hit = new THREE.Vector3()
const _last = new THREE.Vector3()
const _sphere = new THREE.Sphere(new THREE.Vector3(), R)

export default function Planet() {
  const { terrain, water } = useMemo(() => buildPlanetGeometries(), [])
  const terrainMat = useMemo(createTerrainMaterial, [])
  const waterMat = useMemo(createWaterMaterial, [])
  const waterRef = useRef()
  const { gl, raycaster } = useThree()
  const state = useRef({ lastT: 0, moved: false, click: false, over: false })

  useEffect(() => {
    const el = gl.domElement
    const move = () => (state.current.moved = true)
    const down = () => (state.current.click = true)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerdown', down)
    return () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerdown', down)
    }
  }, [gl])

  useFrame(({ pointer, camera }) => {
    const s = state.current
    const mesh = waterRef.current
    if (!mesh) return
    const now = uTime.value
    if (!s.moved && !s.click && now - s.lastT < 0.7) return
    raycaster.setFromCamera(pointer, camera)
    _inv.copy(mesh.matrixWorld).invert()
    _ray.copy(raycaster.ray).applyMatrix4(_inv)
    const hit = _ray.intersectSphere(_sphere, _hit)
    const wasMoved = s.moved
    s.moved = false
    if (hit) {
      _hit.normalize()
      if (heightAtDir(_hit) < 0.02) {
        const far = _hit.distanceTo(_last) * R
        if (s.click) {
          addRipple(_hit, 2.2)
          s.lastT = now
          _last.copy(_hit)
        } else if ((wasMoved && far > 0.45 && now - s.lastT > 0.05) || (s.over && now - s.lastT > 0.7)) {
          addRipple(_hit, wasMoved ? 1 : 0.6)
          s.lastT = now
          _last.copy(_hit)
        }
        s.over = true
      } else s.over = false
    } else s.over = false
    s.click = false
  })

  return (
    <>
      <mesh geometry={terrain} material={terrainMat} castShadow receiveShadow />
      <mesh ref={waterRef} geometry={water} material={waterMat} receiveShadow renderOrder={10} />
    </>
  )
}
