import * as THREE from 'three/webgpu'
import { vec3, float, positionLocal, sin, mix, smoothstep, floor, fract, min, abs, step, mx_noise_float } from 'three/tsl'
import { createWorld, tint, merge, box, cyl, cone, ball, asset, gear } from './kit.js'
import { uTime, hash31 } from '../tsl/common.js'

/** Kikai — a 100% machine world: plated hull, turning gears, pistons, smokestacks, trains and marching robots. */
export function createMech(assets) {
  const w = createWorld({ size: 6, spin: 0.045, tilt: -0.25, seed: 23,
    atmo: { height: 0.2, rayleigh: vec3(0.34, 0.24, 0.2), mie: 0.04, strength: 4 },
    clouds: { thresh: 0.66, freq: 1.2, color: vec3(0.62, 0.52, 0.48), drift: 0.02, inner: 1.2, outer: 1.3 } })
  const P = positionLocal

  // ---- riveted hull plates with glowing vents and a molten equatorial trench
  const g = P.mul(11.0)
  const cell = floor(g)
  const f = fract(g)
  const edge = min(min(min(f.x, float(1).sub(f.x)), min(f.y, float(1).sub(f.y))), min(f.z, float(1).sub(f.z)))
  const seam = smoothstep(0.05, 0.015, edge)
  const h = hash31(cell)
  let col = mix(vec3(0.09, 0.1, 0.13), vec3(0.2, 0.21, 0.25), h)
  col = mix(col, vec3(0.36, 0.18, 0.08), step(0.82, h)) // copper plates
  col = mix(col, vec3(0.3, 0.18, 0.12), smoothstep(0.2, 0.7, mx_noise_float(P.mul(5))).mul(0.35)) // rust
  col = mix(col, vec3(0.08, 0.08, 0.1), seam)
  const vent = step(0.93, hash31(cell.add(3.1))).mul(smoothstep(0.12, 0.3, edge))
  const pulse = sin(uTime.mul(2).add(h.mul(30))).mul(0.4).add(0.6)
  const trench = smoothstep(0.035, 0.012, abs(P.y)).add(smoothstep(0.02, 0.006, abs(P.x.add(P.z.mul(0.4)))).mul(0.8))
  const emissive = vec3(1.0, 0.42, 0.08).mul(vent.mul(pulse).mul(1.6).add(trench.mul(1.8)))
  w.mesh(new THREE.SphereGeometry(1, 96, 64), w.surface(col, { emissive, rim: vec3(1.0, 0.55, 0.25) }))

  const prop = w.prop({ emitMode: 'always', emitGain: 4 })
  const _d = new THREE.Vector3(), _d2 = new THREE.Vector3()

  // ---- interlocking gears turning on the surface
  const gearA = merge([gear(1, 12, 0.16, '#c9873e'), cyl(0.34, 0.34, 0.24, '#5b5f6b', 0, 10), cyl(0.1, 0.1, 0.34, '#ffb14a', 1.5, 8)])
  const gearB = merge([gear(1, 20, 0.12, '#8d94a3', 0.55), cyl(0.2, 0.2, 0.2, '#c9873e', 0, 8), box(1.5, 0.06, 0.14, '#6b7180', 0, 0.06), box(0.14, 0.06, 1.5, '#6b7180', 0, 0.06)])
  const spots = Array.from({ length: 26 }, (_, i) => ({ d: w.randDir().clone(), s: w.rand(0.07, 0.24), sp: w.rand(0.3, 1.1) * (i % 2 ? 1 : -1) }))
  ;[gearA, gearB].forEach((geo, k) => {
    const mine = spots.filter((_, i) => i % 2 === k)
    w.animated(geo, prop, mine.length, (i, t, m) => w.place(mine[i].d, { scale: mine[i].s, yaw: (t * mine[i].sp) / (mine[i].s * 6), lift: 0.002, out: m }))
  })
  // a colossal cog ring orbiting the whole planet
  const ring = w.mesh(merge([gear(1.46, 96, 0.035, '#4d525f', 0.95, 0.975), gear(1.36, 64, 0.02, '#8a5a2a', 0.965, 0.983)]), prop, w.group)
  ring.rotation.x = 0.35
  w.updaters.push((t) => (ring.rotation.y = t * 0.06))

  // ---- pistons pumping
  const housing = merge([cyl(0.5, 0.6, 0.5, '#4b4f5a', 0, 8), cyl(0.62, 0.62, 0.08, '#c9873e', 0, 8, 0.5)])
  const rod = merge([cyl(0.22, 0.22, 1.2, '#d7dbe4', 0, 8), cyl(0.42, 0.42, 0.16, '#ff9d3c', 1.2, 8, 1.2)])
  const pist = Array.from({ length: 40 }, () => ({ d: w.randDir().clone(), s: w.rand(0.035, 0.07), ph: w.rand(0, 6), sp: w.rand(1, 2.5) }))
  w.instanced(housing, prop, pist.map((p) => w.place(p.d, { scale: p.s })))
  w.animated(rod, prop, pist.length, (i, t, m) => {
    const p = pist[i]
    w.place(p.d, { scale: p.s, lift: (Math.sin(t * p.sp + p.ph) * 0.5 + 0.1) * p.s * 0.6, out: m })
  })

  // ---- smokestacks + smoke
  const stack = merge([cyl(0.3, 0.42, 1.4, '#5a5f6c', 0, 9), cyl(0.36, 0.36, 0.12, '#ff7a2a', 2.2, 9, 1.36), cyl(0.45, 0.5, 0.2, '#c9873e', 0, 9, 0.1)])
  const stacks = Array.from({ length: 18 }, () => ({ d: w.randDir().clone(), s: w.rand(0.07, 0.13) }))
  w.instanced(stack, prop, stacks.map((p) => w.place(p.d, { scale: p.s })))
  const PUFFS = 5
  w.animated(ball(1, '#5d5d68', 0.02, 1), prop, stacks.length * PUFFS, (k, t, m) => {
    const st = stacks[Math.floor(k / PUFFS)]
    const life = (t * 0.16 + (k % PUFFS) / PUFFS + st.s * 30) % 1
    w.place(st.d, { scale: Math.sin(Math.PI * life) * st.s * (0.25 + life * 0.5), lift: st.s * 1.45 + life * 0.22, out: m })
  })

  // ---- monorail trains on two rails
  const car = merge([box(0.5, 0.36, 1, '#d7dbe4', 0, 0.3), box(0.52, 0.1, 0.9, '#6ee7ff', 2.2, 0.36), box(0.3, 0.1, 1.04, '#ff5a3c', 1.6, 0.16)])
  const rails = [new THREE.Vector3(0.3, 1, 0.2).normalize(), new THREE.Vector3(-0.7, 0.3, 0.6).normalize()]
  rails.forEach((axis, r) => {
    const rail = w.mesh(tint(new THREE.TorusGeometry(1.012, 0.006, 5, 160), '#2d3038'), prop)
    rail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis)
    w.animated(car, prop, 10, (i, t, m) => {
      const a = t * (r ? -0.16 : 0.2) - i * 0.085
      w.onCircle(axis, Math.PI / 2, a, _d)
      w.onCircle(axis, Math.PI / 2, a + 0.03 * (r ? -1 : 1), _d2)
      w.orient(_d, _d2.sub(_d), { scale: 0.07, lift: 0.018, out: m })
    })
  })

  // ---- robot legions marching in formation
  const robot = asset(assets.robot)
  const lanes = [new THREE.Vector3(0.1, 0.9, 0.4).normalize(), new THREE.Vector3(0.8, -0.2, 0.55).normalize(), new THREE.Vector3(-0.4, -0.7, 0.6).normalize()]
  w.animated(robot, prop, 54, (i, t, m) => {
    const lane = lanes[i % 3], k = Math.floor(i / 3)
    const rad = 0.55 + (k % 3) * 0.035
    const a = t * 0.045 * (i % 2 ? 1 : -1) + Math.floor(k / 3) * 0.11
    w.onCircle(lane, rad, a, _d)
    w.onCircle(lane, rad, a + 0.03 * (i % 2 ? 1 : -1), _d2)
    w.orient(_d, _d2.sub(_d), { scale: 0.075, lift: Math.abs(Math.sin(t * 5 + k)) * 0.004, out: m })
  })

  // ---- radar dishes sweeping + antenna masts with blinking beacons
  const dish = merge([cyl(0.08, 0.12, 0.6, '#5a5f6c', 0, 6), tint(new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2.6).rotateX(Math.PI * 0.72).translate(0, 0.85, 0.1), '#d7dbe4'), ball(0.07, '#ff3b3b', 3).translate(0, 0.95, 0.35)])
  const dishes = Array.from({ length: 10 }, () => ({ d: w.randDir().clone(), ph: w.rand(0, 6) }))
  w.animated(dish, w.prop({ emitGain: 4, twoSided: true }), dishes.length, (i, t, m) => w.place(dishes[i].d, { scale: 0.11, yaw: t * 0.6 + dishes[i].ph, out: m }))
  const mast = merge([cyl(0.03, 0.08, 1.6, '#7c8494', 0, 5), box(0.5, 0.03, 0.03, '#7c8494', 0, 1.1), box(0.34, 0.03, 0.03, '#7c8494', 0, 1.35)])
  const masts = Array.from({ length: 24 }, () => w.randDir().clone())
  w.instanced(mast, prop, masts.map((d) => w.place(d, { scale: 0.1 })))
  w.animated(ball(1, '#ff2a2a', 4), prop, masts.length, (i, t, m) => w.place(masts[i], { scale: Math.sin(t * 3 + i * 1.7) > 0.3 ? 0.008 : 0.0001, lift: 0.165, out: m }))
  return w
}
