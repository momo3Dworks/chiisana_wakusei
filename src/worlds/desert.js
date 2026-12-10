import * as THREE from 'three/webgpu'
import { vec3, float, positionLocal, sin, mix, smoothstep, mx_noise_float, mx_fractal_noise_float, dot } from 'three/tsl'
import { createWorld, tint, merge, box, cyl, cone, ball, asset } from './kit.js'

/** Sabaku — nothing but dunes: pyramids, a caravan, an oasis camp, dust devils and a sand worm. */
export function createDesert(assets) {
  const w = createWorld({ size: 6, spin: 0.035, tilt: 0.2, seed: 11,
    atmo: { height: 0.2, rayleigh: vec3(0.6, 0.3, 0.14), mie: 0.04, strength: 5 },
    clouds: { thresh: 0.69, freq: 0.8, color: vec3(1.0, 0.82, 0.62), opacity: 0.7, inner: 1.16, outer: 1.25 } })
  const P = positionLocal

  // ---- dunes
  const big = mx_fractal_noise_float(P.mul(1.7), 4, 2.0, 0.5)
  const ripples = sin(dot(P, vec3(0.6, 0.9, 0.3)).mul(34).add(big.mul(9)).add(mx_noise_float(P.mul(6)).mul(2.5)))
  let col = mix(vec3(0.9, 0.62, 0.3), vec3(0.72, 0.38, 0.18), ripples.mul(0.5).add(0.5).mul(0.55).add(big.mul(0.35)))
  const mesa = smoothstep(0.22, 0.34, big)
  const strata = sin(P.y.mul(70).add(mx_noise_float(P.mul(3)).mul(4))).mul(0.5).add(0.5)
  col = mix(col, mix(vec3(0.6, 0.27, 0.18), vec3(0.78, 0.42, 0.25), strata), mesa.mul(0.85))
  w.mesh(new THREE.SphereGeometry(1, 96, 64), w.surface(col, { rim: vec3(1.0, 0.62, 0.32) }))

  const prop = w.prop({ emitMode: 'night', emitGain: 4 })
  const HOME = new THREE.Vector3(0.25, 0.6, 0.76).normalize()

  // ---- pyramids with glowing capstones
  const pyramid = merge([
    tint(new THREE.ConeGeometry(1, 1.25, 4, 1).rotateY(Math.PI / 4).translate(0, 0.62, 0), '#e2b56f'),
    tint(new THREE.ConeGeometry(0.16, 0.2, 4, 1).rotateY(Math.PI / 4).translate(0, 1.16, 0), '#ffd76a', 1.2),
  ])
  const pyr = []
  ;[[0, 0, 0.2], [0.24, 0.1, 0.15], [-0.2, 0.16, 0.12], [0.1, -0.24, 0.07], [-0.14, -0.16, 0.06]].forEach(([u, v, s]) => {
    const d = HOME.clone().add(new THREE.Vector3(u, -v * 0.6, -u * 0.3 + v * 0.5)).normalize()
    pyr.push(w.place(d, { scale: s, yaw: 0.4, lift: -0.01 }))
  })
  w.instanced(pyramid, prop, pyr)
  const obelisk = merge([box(0.12, 1, 0.12, '#d9a45e'), cone(0.1, 0.18, '#ffd76a', 1.5, 4, 1.09)])
  w.instanced(obelisk, prop, [0.9, 2.3, 4.1].map((a) => w.place(w.onCircle(HOME, 0.42, a), { scale: 0.1 })))

  // ---- mesas & rocks
  const mesaGeo = merge([cyl(0.8, 1, 0.55, '#9c4a2e', 0, 7), cyl(0.62, 0.8, 0.3, '#b9603a', 0, 7, 0.7), cyl(0.68, 0.68, 0.05, '#d08a55', 0, 7, 0.87)])
  const mesas = []
  for (let i = 0; i < 46; i++) {
    const d = w.randDir()
    if (d.angleTo(HOME) < 0.6) continue
    mesas.push(w.place(d, { scale: [w.rand(0.05, 0.16), w.rand(0.06, 0.2), w.rand(0.05, 0.16)], yaw: w.rand(0, 6), lift: -0.01 }))
  }
  w.instanced(mesaGeo, prop, mesas)
  const arch = tint(new THREE.TorusGeometry(0.6, 0.16, 6, 12, Math.PI), '#a8552f')
  w.instanced(arch, prop, Array.from({ length: 9 }, () => w.place(w.randDir(), { scale: w.rand(0.07, 0.14), yaw: w.rand(0, 6), lift: -0.01 })))

  // ---- saguaro cacti
  const arm = (side) =>
    merge([
      tint(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 6).rotateZ(Math.PI / 2).translate(side * 0.2, 0.45, 0), '#3f9a52'),
      tint(new THREE.CapsuleGeometry(0.07, 0.26, 2, 6).translate(side * 0.34, 0.62, 0), '#3f9a52'),
    ])
  const cactus = merge([tint(new THREE.CapsuleGeometry(0.1, 0.8, 2, 7).translate(0, 0.5, 0), '#358a4a'), arm(1), arm(-1), ball(0.05, '#ff6fa0', 0.3).translate(0, 1.02, 0)])
  const cacti = []
  for (let i = 0; i < 220; i++) cacti.push(w.place(w.randDir(), { scale: w.rand(0.04, 0.085), yaw: w.rand(0, 6) }))
  w.instanced(cactus, prop, cacti)

  // ---- oasis: water, palms, nomad camp
  const OASIS = w.onCircle(HOME, 0.75, 1.2).clone()
  w.instanced(tint(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), '#22c3c9', 0.25), prop, [w.place(OASIS, { scale: 0.13, lift: 0.004 })])
  w.instanced(tint(new THREE.RingGeometry(1, 1.35, 24).rotateX(-Math.PI / 2), '#6bbf59'), prop, [w.place(OASIS, { scale: 0.13, lift: 0.003 })])
  const palms = []
  for (let i = 0; i < 16; i++) palms.push(w.place(w.onCircle(OASIS, 0.15 + w.rand(0, 0.05), (i / 16) * 6.28), { scale: w.rand(0.09, 0.15), yaw: w.rand(0, 6) }))
  w.instanced(asset(assets.palm), prop, palms)
  const tent = merge([cone(0.5, 0.55, '#f3e6c8', 0, 6), box(0.16, 0.2, 0.04, '#ffb347', 2.2, 0.1).translate(0, 0, 0.42), cone(0.08, 0.14, '#c7402d', 0, 5, 0.6)])
  const tents = []
  for (let i = 0; i < 9; i++) tents.push(w.orient(w.onCircle(OASIS, 0.26, (i / 9) * 6.28 + 0.3), OASIS, { scale: 0.075 }))
  w.instanced(tent, prop, tents)

  // ---- camel caravan circling the pyramids
  const _d = new THREE.Vector3(), _d2 = new THREE.Vector3()
  w.animated(asset(assets.camel), prop, 9, (i, t, m) => {
    const a = t * 0.05 - i * 0.07
    w.onCircle(HOME, 0.5, a, _d)
    w.onCircle(HOME, 0.5, a + 0.05, _d2)
    w.orient(_d, _d2.sub(_d), { scale: 0.065, lift: Math.abs(Math.sin(t * 4 + i)) * 0.004, out: m })
  })

  // ---- the great sand worm: breaches, arcs through the air and dives again
  const segs = 22
  const wormGeo = merge([ball(1, '#b5743f', 0, 2), tint(new THREE.TorusGeometry(0.8, 0.22, 5, 10).rotateX(Math.PI / 2), '#8b4a26')])
  const WAX = new THREE.Vector3(-0.5, 0.2, -0.84).normalize()
  w.animated(wormGeo, prop, segs, (i, t, m) => {
    const head = t * 0.22 - i * 0.045
    const cyc = ((head % 3.2) + 3.2) % 3.2 // 0..3.2 : only the first part is above the sand
    const h = Math.sin((cyc / 1.25) * Math.PI) * 0.26 - 0.07
    w.onCircle(WAX, 1.15, head * 0.55, _d)
    const s = 0.075 * (1 - (i / segs) * 0.55)
    w.place(_d, { scale: cyc < 1.25 ? s : 0.0001, lift: h, out: m })
  })

  // ---- dust devils wandering the dunes
  const twister = tint(new THREE.ConeGeometry(0.45, 1, 10, 4, true).rotateX(Math.PI).translate(0, 0.5, 0), '#e8c9a0')
  w.animated(twister, w.glowMat(0.35, { opacity: 0.2 }), 6, (i, t, m) => {
    w.onCircle(new THREE.Vector3(Math.sin(i * 2.1), Math.cos(i * 1.3), Math.sin(i * 0.7)).normalize(), 0.9 + i * 0.1, t * 0.03 * (i % 2 ? 1 : -1) + i, _d)
    w.place(_d, { scale: [0.05, 0.13 + Math.sin(t + i) * 0.02, 0.05], yaw: t * 5, out: m })
  })
  return w
}
