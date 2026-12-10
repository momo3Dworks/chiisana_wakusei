import * as THREE from 'three/webgpu'
import { vec3, positionLocal, sin, mix, smoothstep, normalize, length, mx_noise_float } from 'three/tsl'
import { createWorld, tint, merge, box, cyl, cone, ball, asset } from './kit.js'
import { uTime } from '../tsl/common.js'

/** Kumo — a pastel gas giant with rings, drifting balloon cities and sky whales. */
export function createGas(assets) {
  const w = createWorld({ size: 20, spin: 0.02, tilt: 0.32, seed: 67,
    atmo: { height: 0.1, rayleigh: vec3(1.0, 0.5, 0.6), mie: 0.02, strength: 7 } })
  const P = positionLocal
  const y = normalize(P).y
  const turb = mx_noise_float(P.mul(vec3(1.5, 5.0, 1.5)).add(vec3(uTime.mul(0.012), 0, 0)))
  const band = sin(y.mul(13).add(turb.mul(1.7)))
  let c = mix(vec3(1.0, 0.72, 0.5), vec3(0.93, 0.42, 0.6), band.mul(0.5).add(0.5))
  c = mix(c, vec3(1.0, 0.93, 0.8), smoothstep(0.3, 0.9, sin(y.mul(5.0).add(turb))).mul(0.6))
  const storm = smoothstep(0.55, 0.8, mx_noise_float(P.mul(vec3(2.2, 6, 2.2)).add(5)))
  c = mix(c, vec3(0.85, 0.3, 0.35), storm.mul(0.5))
  w.mesh(new THREE.SphereGeometry(1, 96, 64), w.surface(c, { rim: vec3(1.0, 0.6, 0.75), rimPower: 2.3 }))

  // rings
  const r = length(positionLocal.xy)
  const ringMat = w.prop({ twoSided: true })
  ringMat.transparent = true
  ringMat.depthWrite = false
  ringMat.opacityNode = sin(r.mul(46)).mul(0.3).add(0.62).mul(smoothstep(1.35, 1.45, r)).mul(smoothstep(2.3, 2.15, r))
  const ring = w.mesh(tint(new THREE.RingGeometry(1.35, 2.3, 128, 1), '#ffd9b8'), ringMat, w.group)
  ring.rotation.set(Math.PI / 2 - 0.12, 0.1, 0)

  const prop = w.prop({ emitMode: 'night', emitGain: 4 })
  const _d = new THREE.Vector3(), _d2 = new THREE.Vector3()

  // balloon cities floating in the upper clouds
  const city = merge([
    ball(0.5, '#ffe9c9', 0, 2).scale(1, 1.15, 1).translate(0, 0.9, 0),
    cyl(0.03, 0.03, 0.5, '#8a6a52', 0, 4, 0.2).translate(0.2, 0, 0), cyl(0.03, 0.03, 0.5, '#8a6a52', 0, 4, 0.2).translate(-0.2, 0, 0),
    cyl(0.45, 0.3, 0.14, '#b5654a', 0, 8), box(0.2, 0.18, 0.2, '#f4d9a6', 0, 0.2), cone(0.18, 0.16, '#d6457a', 0, 6, 0.36),
    box(0.08, 0.08, 0.02, '#ffcf7a', 3, 0.16).translate(0, 0, 0.11), cone(0.06, 0.2, '#ff6fa0', 1.5, 5, 1.55),
  ])
  const cities = Array.from({ length: 16 }, () => ({ d: w.randDir().clone(), s: w.rand(0.03, 0.06), ph: w.rand(0, 6) }))
  w.animated(city, prop, cities.length, (i, t, m) => w.place(cities[i].d, { scale: cities[i].s, lift: 0.03 + Math.sin(t * 0.4 + cities[i].ph) * 0.008, yaw: cities[i].ph, out: m }))

  // sky whales cruising the jet streams
  w.animated(asset(assets.whale), prop, 9, (i, t, m) => {
    const axis = new THREE.Vector3(Math.sin(i) * 0.25, 1, Math.cos(i * 1.7) * 0.25).normalize()
    const rad = 0.7 + i * 0.18, sign = i % 2 ? 1 : -1
    const a = t * 0.025 * sign + i * 0.8
    w.onCircle(axis, rad, a, _d)
    w.onCircle(axis, rad, a + 0.03 * sign, _d2)
    w.orient(_d, _d2.sub(_d), { scale: 0.1 + (i % 3) * 0.03, lift: 0.07 + Math.sin(t * 0.3 + i) * 0.015, out: m })
  })
  return w
}
