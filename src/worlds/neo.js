import * as THREE from 'three/webgpu'
import { vec3, float, positionLocal, sin, mix, smoothstep, floor, fract, min, step, mx_noise_float, max } from 'three/tsl'
import { createWorld, tint, merge, box, cyl, cone, ball, asset, fibonacci } from './kit.js'
import { uTime, hash31 } from '../tsl/common.js'

/** Mirai — a neon ecumenopolis: towers, domes, sky traffic, an orbital ring and visiting starships. */
export function createNeo(assets) {
  const w = createWorld({ size: 7, spin: 0.04, tilt: 0.15, seed: 51,
    atmo: { height: 0.22, rayleigh: vec3(0.3, 0.45, 1.0), mie: 0.04, strength: 8 },
    clouds: { thresh: 0.66, freq: 1.1, color: vec3(0.85, 0.9, 1.0), opacity: 0.8, inner: 1.24, outer: 1.33 } })
  const P = positionLocal

  // ---- city floor: dark blocks, neon streets with data pulses running through them
  const g = P.mul(26.0)
  const f = fract(g)
  const cell = floor(g)
  const edge = min(min(min(f.x, float(1).sub(f.x)), min(f.y, float(1).sub(f.y))), min(f.z, float(1).sub(f.z)))
  const street = smoothstep(0.09, 0.03, edge)
  const h = hash31(cell)
  const district = mx_noise_float(P.mul(2.2))
  let col = mix(vec3(0.035, 0.045, 0.08), vec3(0.09, 0.1, 0.16), h)
  col = mix(col, vec3(0.02, 0.02, 0.03), street)
  const neon = mix(vec3(0.0, 0.85, 1.0), vec3(1.0, 0.15, 0.75), smoothstep(-0.15, 0.15, district))
  const pulse = sin(P.x.add(P.y.mul(1.3)).add(P.z.mul(0.7)).mul(26).sub(uTime.mul(3))).mul(0.5).add(0.5)
  const lots = step(0.8, hash31(cell.add(9.2))).mul(smoothstep(0.15, 0.3, edge)).mul(0.35)
  const emissive = neon.mul(street.mul(pulse.mul(1.6).add(0.5))).add(vec3(1.0, 0.7, 0.3).mul(lots)).mul(0.6)
  w.mesh(new THREE.SphereGeometry(1, 96, 64), w.surface(col, { emissive, rim: vec3(0.2, 0.75, 1.0), rimPower: 2.2 }))

  const prop = w.prop({ emitMode: 'always', emitGain: 3.2 })
  const _d = new THREE.Vector3(), _d2 = new THREE.Vector3()

  // ---- towers (unit height, instanced with non-uniform scale): glass body + light bands + crown
  const tower = (c, c2) => {
    const parts = [box(1, 1, 1, '#141a2c'), box(0.72, 0.16, 0.72, '#1c2440', 0, 1.08), cyl(0.04, 0.04, 0.3, c2, 2.5, 4, 1.3)]
    for (let i = 1; i < 9; i++) parts.push(box(1.03, 0.028, 1.03, i % 3 ? c : c2, 1.6, i * 0.11))
    parts.push(box(0.1, 0.9, 1.04, c, 1.0, 0.5), box(1.04, 0.9, 0.1, c, 1.0, 0.5))
    return merge(parts)
  }
  const kinds = [tower('#38e8ff', '#ff3fd0'), tower('#ff3fd0', '#ffd23f'), tower('#ffd23f', '#38e8ff'), tower('#8cff6a', '#38e8ff')]
  const lists = kinds.map(() => [])
  const hubs = Array.from({ length: 9 }, () => w.randDir().clone())
  fibonacci(5200).forEach((d, i) => {
    let near = 9
    for (const hb of hubs) near = Math.min(near, d.angleTo(hb))
    if (near > 0.55 || w.rng() > 1.2 - near * 1.5) return
    const hgt = (0.06 + Math.pow(w.rng(), 2.2) * 0.34) * (1.15 - near * 1.5)
    const wd = w.rand(0.016, 0.03)
    lists[i % 4].push(w.place(d, { scale: [wd, Math.max(0.03, hgt), wd], yaw: w.rand(0, 1.57) }))
  })
  kinds.forEach((k, i) => w.instanced(k, prop, lists[i]))

  // ---- the great spire with holographic rings
  const SPIRE = hubs[0]
  w.instanced(merge([cyl(0.25, 0.9, 1, '#1b2340', 0, 6), cyl(0.05, 0.25, 1.2, '#26305a', 0, 6, 1.6), cyl(0.02, 0.05, 0.8, '#7df9ff', 3, 5, 2.6), ball(0.09, '#ff3fd0', 4).translate(0, 3.05, 0)]), prop, [w.place(SPIRE, { scale: 0.2 })])
  const holo = tint(new THREE.TorusGeometry(1, 0.035, 5, 48).rotateX(Math.PI / 2), '#38e8ff')
  w.animated(holo, w.glowMat(2.2, { additive: true }), 4, (i, t, m) =>
    w.place(SPIRE, { scale: 0.07 + i * 0.035 + Math.sin(t * 1.5 + i) * 0.008, lift: 0.18 + i * 0.11, yaw: t * (i % 2 ? 1 : -1), out: m }),
  )

  // ---- glass bio-domes
  const domeGlass = tint(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#7df9ff')
  const domeBase = merge([cyl(1.05, 1.1, 0.12, '#2a3358', 0, 16), cyl(1.07, 1.07, 0.03, '#8cff6a', 2.2, 16, 0.13), asset(assets['leafy-1'], 0.9), asset(assets['pine-0'], 0.7).translate(0.4, 0, 0.2)])
  const domes = hubs.slice(1).map((hb) => w.place(w.nearDir(hb, 0.5), { scale: w.rand(0.05, 0.085) }))
  w.instanced(domeBase, prop, domes)
  w.instanced(domeGlass, w.glowMat(0.55, { opacity: 0.22 }), domes)

  // ---- sky traffic: hundreds of light trails on orbital lanes
  const lanes = Array.from({ length: 12 }, () => ({ axis: w.randDir().clone(), rad: w.rand(0.9, 1.57), h: w.rand(0.06, 0.3), sp: w.rand(0.08, 0.2) * (w.rng() > 0.5 ? 1 : -1) }))
  ;['#fff4d6', '#ff4040', '#38e8ff'].forEach((c, k) => {
    w.animated(box(0.25, 0.22, 1, c, 4, 0), prop, 110, (i, t, m) => {
      const l = lanes[(i + k * 5) % 12]
      const a = t * l.sp + i * 0.57 + k
      w.onCircle(l.axis, l.rad, a, _d)
      w.onCircle(l.axis, l.rad, a + 0.03 * Math.sign(l.sp), _d2)
      w.orient(_d, _d2.sub(_d), { scale: 0.018, lift: l.h + (i % 5) * 0.006, out: m })
    })
  })

  // ---- orbital ring station + space elevators + starships
  const ringG = merge([
    tint(new THREE.TorusGeometry(1.55, 0.022, 6, 120), '#2a3358'),
    tint(new THREE.TorusGeometry(1.55, 0.006, 4, 120).translate(0, 0, 0.024), '#38e8ff', 3),
    ...Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2
      return box(0.07, 0.05, 0.07, i % 3 ? '#3a4678' : '#ffd23f', i % 3 ? 0.2 : 2.5, 0).rotateZ(a).translate(Math.cos(a) * 1.55, Math.sin(a) * 1.55, 0)
    }),
  ])
  const ring = w.mesh(ringG, prop, w.group)
  ring.rotation.x = Math.PI / 2 - 0.2
  w.updaters.push((t) => (ring.rotation.z = t * 0.05))
  w.instanced(cyl(0.004, 0.004, 0.55, '#7df9ff', 2.5, 4), prop, hubs.slice(0, 4).map((hb) => w.place(hb, { scale: 1 })))

  w.animated(asset(assets.starship), w.prop({ emitGain: 2, twoSided: true }), 7, (i, t, m) => {
    const axis = hubs[i % 9], sign = i % 2 ? 1 : -1
    const a = t * 0.05 * sign + i * 0.9
    w.onCircle(axis, 1.2, a, _d)
    w.onCircle(axis, 1.2, a + 0.05 * sign, _d2)
    w.orient(_d, _d2.sub(_d), { scale: 0.16 + (i % 3) * 0.05, lift: 0.55 + (i % 4) * 0.12, out: m })
  })
  void max
  return w
}
