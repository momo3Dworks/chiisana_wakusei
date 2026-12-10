import * as THREE from 'three/webgpu'
import { vec3, float, positionLocal, sin, mix, smoothstep, pow, abs, mx_noise_float, mx_fractal_noise_float } from 'three/tsl'
import { createWorld, tint, merge, box, cyl, cone, ball, asset } from './kit.js'
import { uTime } from '../tsl/common.js'

/** Mizu — an endless bioluminescent ocean: sea stacks, floating islands, a reef village, whales and jellyfish. */
export function createWater(assets) {
  const w = createWorld({ size: 8, spin: 0.03, tilt: 0.35, seed: 37,
    atmo: { height: 0.22, rayleigh: vec3(0.1, 0.42, 1.0), mie: 0.03, strength: 6 },
    clouds: { thresh: 0.64, freq: 0.9, inner: 1.2, outer: 1.31 } })
  const P = positionLocal
  const t = uTime

  // ---- ocean
  const flow = vec3(t.mul(0.02), t.mul(0.012), t.mul(-0.016))
  const n = mx_noise_float(P.mul(2.6).add(flow))
  const reef = smoothstep(0.12, 0.42, mx_fractal_noise_float(P.mul(2.1).add(4), 3, 2.0, 0.5))
  const chop = mx_noise_float(P.mul(22).add(flow.mul(18)))
  let col = mix(vec3(0.004, 0.035, 0.16), vec3(0.0, 0.15, 0.3), n.mul(0.5).add(0.5))
  col = mix(col, vec3(0.04, 0.5, 0.5), reef.mul(0.7))
  col = col.add(vec3(0.5, 0.8, 0.9).mul(pow(chop.mul(0.5).add(0.5), 6)).mul(0.25))
  // bioluminescent currents that light up at night
  const swirl = pow(float(1).sub(abs(mx_noise_float(P.mul(5.5).add(flow.mul(4))))), 9)
  const swirl2 = pow(float(1).sub(abs(mx_noise_float(P.mul(9).sub(flow.mul(6)).add(11)))), 12)
  const bio = vec3(0.05, 0.9, 1.0).mul(swirl).add(vec3(0.8, 0.2, 1.0).mul(swirl2)).mul(1.8)
  w.mesh(
    new THREE.SphereGeometry(1, 96, 64),
    w.surface(col, { nightEmissive: bio, emissive: bio.mul(0.03), rim: vec3(0.25, 0.85, 1.0), rimPower: 2.2, waves: 1 }),
  )

  const prop = w.prop({ emitMode: 'always', emitGain: 3.5 })
  const _d = new THREE.Vector3(), _d2 = new THREE.Vector3()
  const centers = Array.from({ length: 6 }, () => w.randDir().clone())

  // ---- sea stacks & arches with glowing moss
  const stackGeo = merge([
    cyl(0.5, 0.8, 1.6, '#3c5a66', 0, 6),
    cyl(0.62, 0.5, 0.28, '#3fae7a', 0, 6, 1.6),
    ball(0.1, '#5cf2d6', 2.5).translate(0.3, 1.9, 0.1),
    ball(0.07, '#c77dff', 2.5).translate(-0.25, 1.82, -0.2),
  ])
  const stacks = []
  centers.forEach((c) => {
    for (let i = 0; i < 16; i++) stacks.push(w.place(w.nearDir(c, 0.34), { scale: [w.rand(0.03, 0.08), w.rand(0.05, 0.19), w.rand(0.03, 0.08)], yaw: w.rand(0, 6), lift: -0.01 }))
  })
  w.instanced(stackGeo, prop, stacks)
  const arch = merge([tint(new THREE.TorusGeometry(0.7, 0.17, 6, 14, Math.PI), '#44656f'), tint(new THREE.TorusGeometry(0.7, 0.05, 4, 14, Math.PI).translate(0, 0.16, 0), '#3fae7a')])
  w.instanced(arch, prop, centers.flatMap((c) => [0, 1].map(() => w.place(w.nearDir(c, 0.3), { scale: w.rand(0.1, 0.2), yaw: w.rand(0, 6), lift: -0.005 }))))

  // ---- floating islands with waterfalls (they bob slowly)
  const tree = asset(assets['leafy-0'], 0.5)
  const island = merge([
    tint(new THREE.ConeGeometry(0.75, 1.3, 7).rotateX(Math.PI).translate(0, -0.65, 0), '#4a5d68'),
    cyl(0.8, 0.75, 0.16, '#2c7d4c', 0, 7, 0.08),
    tree.clone().translate(0.25, 0.14, 0.1),
    tree.clone().scale(0.7, 0.7, 0.7).translate(-0.3, 0.14, -0.2),
    box(0.1, 1.9, 0.03, '#bff6ff', 1.6, -0.95).translate(0.55, 0.1, 0.3),
    ball(0.08, '#5cf2d6', 3).translate(-0.1, 0.24, 0.4),
  ])
  const isl = Array.from({ length: 12 }, (_, i) => ({ d: w.nearDir(centers[i % 6], 0.4).clone(), s: w.rand(0.06, 0.11), h: w.rand(0.2, 0.42), ph: w.rand(0, 6) }))
  w.animated(island, prop, isl.length, (i, tt, m) => w.place(isl[i].d, { scale: isl[i].s, lift: isl[i].h + Math.sin(tt * 0.5 + isl[i].ph) * 0.018, yaw: isl[i].ph + tt * 0.02, out: m }))

  // ---- reef village on stilts around an atoll
  const ATOLL = centers[0]
  w.instanced(tint(new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2), '#f1e3b0'), prop, [w.place(ATOLL, { scale: 0.2, lift: 0.003 })])
  w.instanced(tint(new THREE.CircleGeometry(0.82, 40).rotateX(-Math.PI / 2), '#35e0d0', 0.35), prop, [w.place(ATOLL, { scale: 0.2, lift: 0.002 })])
  const hut = merge([
    cyl(0.03, 0.03, 0.5, '#7a5a3c', 0, 4).translate(0.2, 0, 0.2), cyl(0.03, 0.03, 0.5, '#7a5a3c', 0, 4).translate(-0.2, 0, 0.2),
    cyl(0.03, 0.03, 0.5, '#7a5a3c', 0, 4).translate(0.2, 0, -0.2), cyl(0.03, 0.03, 0.5, '#7a5a3c', 0, 4).translate(-0.2, 0, -0.2),
    cyl(0.36, 0.36, 0.06, '#a57c52', 0, 8, 0.5), cyl(0.26, 0.3, 0.28, '#d9c08a', 0, 8, 0.56), cone(0.42, 0.42, '#c98f4e', 0, 8, 0.84),
    box(0.12, 0.14, 0.02, '#ffcf7a', 2.6, 0.62).translate(0, 0, 0.3),
  ])
  w.instanced(hut, prop, Array.from({ length: 18 }, (_, i) => w.orient(w.onCircle(ATOLL, 0.2 + (i % 2) * 0.045, (i / 18) * 6.28), ATOLL, { scale: 0.085 })))

  // ---- whale pods: swim, dive and breach
  w.animated(asset(assets.whale), prop, 10, (i, tt, m) => {
    const axis = centers[(i + 2) % 6]
    const sign = i % 2 ? 1 : -1
    const a = tt * 0.03 * sign + i * 0.5
    const rad = 0.75 + (i % 3) * 0.12
    w.onCircle(axis, rad, a, _d)
    w.onCircle(axis, rad, a + 0.04 * sign, _d2)
    const breach = Math.max(0, Math.sin(tt * 0.5 + i * 1.9))
    _d2.sub(_d).addScaledVector(_d, Math.cos(tt * 0.5 + i * 1.9) * 0.02 * (breach > 0 ? 1 : 0)) // pitch up / down
    w.orient(_d, _d2, { scale: 0.2 + (i % 3) * 0.05, lift: -0.035 + Math.pow(breach, 2) * 0.09, out: m })
  })

  // ---- glowing jellyfish drifting above the waves
  const jelly = (c) => merge([
    tint(new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), c, 1.3),
    ...[0, 1, 2, 3, 4].map((k) => cone(0.035, 0.9, c, 0.7, 4, -0.45).translate(Math.cos(k * 1.26) * 0.26, 0, Math.sin(k * 1.26) * 0.26)),
  ])
  ;['#5cf2ff', '#ff7ad9', '#b28dff'].forEach((c, k) => {
    const js = Array.from({ length: 34 }, () => ({ d: w.randDir().clone(), s: w.rand(0.02, 0.05), h: w.rand(0.05, 0.2), ph: w.rand(0, 6) }))
    w.animated(jelly(c), w.prop({ emitGain: 3, twoSided: true }), js.length, (i, tt, m) => {
      const j = js[i], pulse = Math.sin(tt * 1.6 + j.ph)
      w.place(j.d, { scale: [j.s * (1 + pulse * 0.12), j.s * (1 - pulse * 0.15), j.s * (1 + pulse * 0.12)], lift: j.h + Math.sin(tt * 0.4 + j.ph + k) * 0.02, out: m })
    })
  })

  // ---- winged flyers gliding between the islands
  const wing = new THREE.BufferGeometry()
  wing.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0.5, -1, 0.1, -0.3, 0, 0, -0.2, 0, 0, 0.5, 0, 0, -0.2, 1, 0.1, -0.3]), 3))
  wing.computeVertexNormals()
  w.animated(tint(wing, '#ff9b54', 0.3), w.prop({ twoSided: true }), 16, (i, tt, m) => {
    const axis = centers[i % 6], sign = i % 2 ? 1 : -1
    const a = tt * 0.12 * sign + i
    w.onCircle(axis, 0.5 + (i % 4) * 0.1, a, _d)
    w.onCircle(axis, 0.5 + (i % 4) * 0.1, a + 0.05 * sign, _d2)
    w.orient(_d, _d2.sub(_d), { scale: 0.035, lift: 0.3 + Math.sin(tt + i) * 0.03, out: m })
  })
  return w
}
