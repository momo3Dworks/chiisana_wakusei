import * as THREE from 'three/webgpu'
import {
  vec3, vec4, float, positionLocal, mix, smoothstep, clamp, dot, pow, exp, max, length, uv, atan, attribute,
  normalView, positionViewDirection, faceDirection, sin, mx_noise_float, mx_fractal_noise_float, mx_worley_noise_float,
} from 'three/tsl'
import { createWorld, tint, merge, box, cyl, cone, ball } from './kit.js'
import { uTime } from '../tsl/common.js'

/**
 * A Dyson megastructure being built around a small blue star:
 * star → collector swarm → panelled inner shell (with gaps) → geodesic truss → counter-rotating
 * habitat rings → antenna spines, energy beams and construction plates.
 */
export function createDyson() {
  const w = createWorld({ size: 13, spin: 0.012, tilt: 0.25, seed: 89, lod: false })
  const P = positionLocal
  const prop = w.prop({ emitMode: 'always', emitGain: 3.5 })
  const _d = new THREE.Vector3(), _d2 = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)

  // ---- the captive star
  const starMat = new THREE.MeshBasicNodeMaterial()
  const t = uTime.mul(0.09)
  const n1 = mx_fractal_noise_float(P.mul(7).add(vec3(t, t.mul(0.6), 0)), 4, 2.1, 0.55)
  const n2 = mx_worley_noise_float(P.mul(11).add(vec3(0, t.mul(1.2), t)))
  const heat = clamp(n1.mul(0.35).add(0.35).add(n2.mul(0.45)), 0, 1)
  const limb = pow(clamp(dot(normalView, positionViewDirection), 0, 1), 0.5)
  starMat.colorNode = mix(vec3(0.25, 0.55, 1.0), vec3(0.95, 0.98, 1.0), smoothstep(0.2, 0.85, heat)).mul(heat.mul(3).add(2.2)).mul(limb.mul(0.7).add(0.3))
  w.mesh(new THREE.SphereGeometry(0.34, 48, 32), starMat, w.group)
  const cm = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const c = uv().sub(0.5).mul(2)
  const d = length(c)
  const rays = mx_noise_float(vec3(atan(c.y, c.x).mul(6), d.mul(3).sub(uTime.mul(0.2)), uTime.mul(0.07))).mul(0.5).add(0.5)
  cm.colorNode = vec4(vec3(0.35, 0.65, 1.0).mul(exp(max(d.sub(0.3), 0).mul(-6)).mul(rays.mul(0.6).add(0.5))).mul(smoothstep(1, 0.7, d)).mul(1.1), 1)
  const corona = new THREE.Sprite(cm)
  corona.scale.setScalar(2.3)
  w.group.add(corona)

  // ---- inner shell: hundreds of collector panels, lit by the star from inside. Unfinished sectors leak light.
  const ico = new THREE.IcosahedronGeometry(0.9, 5).toNonIndexed()
  const src = ico.attributes.position
  const pos = [], col = []
  const a = new THREE.Vector3(), b = new THREE.Vector3(), cc = new THREE.Vector3(), cen = new THREE.Vector3()
  const hole = (v) => Math.sin(v.x * 4.1 + 1) * Math.sin(v.y * 3.3 + 2) * Math.sin(v.z * 3.7) + Math.sin(v.x * 9 + v.z * 7) * 0.25
  for (let i = 0; i < src.count; i += 3) {
    a.fromBufferAttribute(src, i); b.fromBufferAttribute(src, i + 1); cc.fromBufferAttribute(src, i + 2)
    cen.copy(a).add(b).add(cc).divideScalar(3)
    const hv = hole(cen.clone().normalize())
    if (hv > 0.32 || w.rng() < 0.06) continue // open sectors / missing tiles
    const shade = 0.5 + w.rng() * 0.5
    const gold = w.rng() < 0.12
    for (const v of [a, b, cc]) {
      v.lerp(cen, 0.1)
      pos.push(v.x, v.y, v.z)
      if (gold) col.push(0.9 * shade, 0.6 * shade, 0.2 * shade)
      else col.push(0.1 * shade, 0.14 * shade, 0.24 * shade)
    }
  }
  const shell = new THREE.BufferGeometry()
  shell.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3))
  shell.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3))
  shell.computeVertexNormals()
  const shellMat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
  const vc = attribute('color', 'vec3')
  const outside = vc.mul(vec3(1.5, 1.45, 1.35).mul(smoothstep(-0.2, 0.7, dot(normalView.mul(faceDirection), vec3(0.3, 0.5, 0.8)))).add(vec3(0.05, 0.06, 0.1)))
    .add(vec3(0.2, 0.6, 1.0).mul(pow(float(1).sub(clamp(dot(normalView, positionViewDirection), 0, 1)), 3)).mul(0.35))
  const flick = sin(uTime.mul(1.3).add(P.x.mul(20)).add(P.y.mul(14))).mul(0.15).add(0.85)
  const inside = mix(vec3(0.25, 0.5, 1.0), vec3(0.9, 0.95, 1.0), vc.r.mul(2)).mul(2.6).mul(flick)
  shellMat.colorNode = mix(inside, outside, smoothstep(-0.5, 0.5, faceDirection))
  w.mesh(shell, shellMat)

  // ---- geodesic truss + node lights
  const frame = new THREE.IcosahedronGeometry(1, 2)
  const fp = frame.attributes.position
  const seen = new Set(), beams = [], nodes = new Map()
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), mid = new THREE.Vector3(), dir = new THREE.Vector3()
  const key = (v) => `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`
  for (let i = 0; i < fp.count; i += 3) {
    const tri = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(fp, i + k))
    tri.forEach((v) => nodes.set(key(v), v))
    for (let e = 0; e < 3; e++) {
      const p0 = tri[e], p1 = tri[(e + 1) % 3]
      const k = [key(p0), key(p1)].sort().join('|')
      if (seen.has(k)) continue
      seen.add(k)
      dir.subVectors(p1, p0)
      mid.addVectors(p0, p1).multiplyScalar(0.5)
      q.setFromUnitVectors(up, dir.clone().normalize())
      beams.push(new THREE.Matrix4().compose(mid, q, s.set(1, dir.length(), 1)))
    }
  }
  w.instanced(merge([box(0.014, 1, 0.014, '#39435f', 0, 0), box(0.02, 0.06, 0.02, '#58e6ff', 3, 0), box(0.018, 0.02, 0.018, '#ffb347', 3, 0.3)]), prop, beams)
  const nodeList = [...nodes.values()]
  w.instanced(merge([ball(0.028, '#58627f', 0, 1), ball(0.012, '#7df9ff', 4).translate(0, 0.03, 0)]), prop, nodeList.map((v) => w.place(v.clone().normalize(), {})))

  // ---- antenna spines + beacons on every other node
  const spine = merge([cyl(0.004, 0.012, 0.55, '#6b7591', 0, 5), box(0.09, 0.006, 0.006, '#6b7591', 0, 0.3), box(0.006, 0.006, 0.06, '#6b7591', 0, 0.42), ball(0.012, '#ff3b5c', 4).translate(0, 0.56, 0)])
  w.instanced(spine, prop, nodeList.filter((_, i) => i % 3 === 0).map((v) => w.place(v.clone().normalize(), {})))

  // ---- energy beams from the star to collector hubs (pulsing)
  const beam = tint(new THREE.CylinderGeometry(0.012, 0.03, 1, 6, 1, true).translate(0, 0.5, 0), '#8fd0ff')
  const hubs = nodeList.filter((_, i) => i % 7 === 0).map((v) => v.clone().normalize())
  w.animated(beam, w.glowMat(2.2, { additive: true }), hubs.length, (i, tt, m) => {
    const k = 0.75 + Math.sin(tt * 3 + i * 2.1) * 0.25
    q.setFromUnitVectors(up, hubs[i])
    m.compose(_d.copy(hubs[i]).multiplyScalar(0.3), q, s.set(k, 0.7, k))
  })

  // ---- three counter-rotating habitat rings
  ;[[1.2, 0.5, 0.1, 0.05], [1.36, -0.7, 1.0, -0.035], [1.54, 1.3, -0.4, 0.025]].forEach(([r, rx, rz, sp], k) => {
    const parts = [tint(new THREE.TorusGeometry(r, 0.014, 6, 140), '#39435f'), tint(new THREE.TorusGeometry(r + 0.02, 0.004, 4, 140), k === 1 ? '#ffb347' : '#58e6ff', 3)]
    const n = 30 + k * 8
    for (let i = 0; i < n; i++) {
      const an = (i / n) * Math.PI * 2
      const big = i % 5 === 0
      parts.push(box(big ? 0.09 : 0.045, big ? 0.05 : 0.03, big ? 0.07 : 0.04, big ? '#8b96b8' : '#4b577a', 0, 0).rotateZ(an).translate(Math.cos(an) * r, Math.sin(an) * r, 0))
      if (big) parts.push(box(0.1, 0.008, 0.075, '#ffe08a', 3, 0).rotateZ(an).translate(Math.cos(an) * r, Math.sin(an) * r, 0))
      // spokes to the shell every few modules
      if (i % 10 === 0) parts.push(box(0.006, r - 1.0, 0.006, '#39435f', 0, 0).translate(0, 1.0 + (r - 1.0) / 2, 0).rotateZ(an - Math.PI / 2))
    }
    const ring = w.mesh(merge(parts), prop, w.group)
    ring.rotation.set(rx, 0, rz)
    w.updaters.push((tt) => (ring.rotation.z = rz + tt * sp))
  })

  // ---- collector swarm between the star and the shell
  const sat = merge([tint(new THREE.PlaneGeometry(1, 0.5), '#9fb7ff', 0.9), box(0.12, 0.12, 0.12, '#c9d2ea', 0, 0)])
  const sw = Array.from({ length: 520 }, () => ({ axis: w.randDir().clone(), r: w.rand(0.46, 0.8), sp: w.rand(0.1, 0.35) * (w.rng() > 0.5 ? 1 : -1), ph: w.rand(0, 6.28), s: w.rand(0.012, 0.03) }))
  const base = new THREE.Vector3()
  w.animated(sat, w.prop({ twoSided: true, emitGain: 3 }), sw.length, (i, tt, m) => {
    const o = sw[i]
    base.set(1, 0, 0).addScaledVector(o.axis, -o.axis.x).normalize()
    _d.copy(base).applyAxisAngle(o.axis, o.ph + tt * o.sp)
    q.setFromUnitVectors(up, _d)
    m.compose(_d2.copy(_d).multiplyScalar(o.r), q, s.setScalar(o.s))
  })

  // ---- construction plates still being moved into place + builder drones
  const plate = merge([tint(new THREE.SphereGeometry(1.08, 10, 6, 0, 0.5, 1.2, 0.42), '#222a44'), tint(new THREE.SphereGeometry(1.083, 10, 2, 0, 0.5, 1.38, 0.02), '#ffb347', 3)])
  const plates = Array.from({ length: 7 }, (_, i) => ({ ry: i * 0.9, rz: (i % 3) * 0.7 - 0.6, ph: i * 1.3 }))
  const e = new THREE.Euler()
  w.animated(plate, w.prop({ twoSided: true, emitGain: 3 }), plates.length, (i, tt, m) => {
    const p = plates[i]
    const k = 1 + (Math.sin(tt * 0.25 + p.ph) * 0.5 + 0.5) * 0.14
    m.compose(_d.set(0, 0, 0), q.setFromEuler(e.set(0, p.ry + tt * 0.01, p.rz)), s.setScalar(k))
  })
  w.animated(merge([box(0.5, 0.3, 1, '#dfe6ff', 0, 0), box(0.2, 0.2, 0.2, '#ff8a3c', 4, 0).translate(0, 0, -0.55)]), prop, 60, (i, tt, m) => {
    const axis = nodeList[(i * 7) % nodeList.length]
    const sign = i % 2 ? 1 : -1
    const an = tt * 0.12 * sign + i
    w.onCircle(axis, 0.5 + (i % 5) * 0.2, an, _d)
    w.onCircle(axis, 0.5 + (i % 5) * 0.2, an + 0.04 * sign, _d2)
    w.orient(_d, _d2.sub(_d), { scale: 0.018, lift: 0.04 + (i % 4) * 0.03, out: m })
  })
  void cone
  return w
}
