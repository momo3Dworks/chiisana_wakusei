import * as THREE from 'three/webgpu'
import {
  vec3, vec4, float, positionWorld, normalWorld, normalize, smoothstep, dot, pow, clamp, abs, attribute, uniform,
  normalView, positionViewDirection, mix, Fn, Loop, If, Break, cameraPosition, texture3D, length, max, min, exp, sqrt,
  select, sin, cos, fract, screenCoordinate, screenUV, interleavedGradientNoise, viewportDepthTexture,
  perspectiveDepthToViewZ, cameraNear, cameraFar, cameraViewMatrix, uniformArray, positionLocal, modelWorldMatrix,
} from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { SUN_COLOR, mulberry32 } from '../world/config.js'
import { uSunPos, uTime, getNoiseVolume } from '../tsl/common.js'

export const fresnel = (p = 3) => pow(float(1).sub(clamp(dot(normalWorld, normalize(cameraPosition.sub(positionWorld))), 0, 1)), p)
const SUN = vec3(SUN_COLOR.r, SUN_COLOR.g, SUN_COLOR.b).mul(0.62) // three's ACES pre-scales by 1/0.6
const AMBIENT = vec3(0.04, 0.05, 0.09)
const rotY = (p, a) => {
  const c = cos(a), s = sin(a)
  return vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s)))
}
const _m4 = new THREE.Matrix4()
const DEBUG = new URLSearchParams(location.search)

/**
 * A small living world. Everything is authored on a unit sphere inside `group` (scaled by `size`).
 * Lighting is hand written (lambert from the real sun position + planet self-shadow + rim) because
 * every world sits somewhere else around the sun.
 */
export function createWorld({ size, spin = 0.05, tilt = 0.3, seed = 1, atmo = null, clouds = null, lod = true }) {
  const group = new THREE.Group()
  const spinner = new THREE.Group() // rotates on its axis
  group.add(spinner)
  group.scale.setScalar(size)
  group.rotation.z = tilt
  const uCenter = uniform(new THREE.Vector3())
  const rng = mulberry32(seed)
  const rand = (a = 0, b = 1) => a + (b - a) * rng()
  const updaters = []
  const api = { addRipple: null } // set by surface({ waves }) → the world has interactive water

  const L = normalize(uSunPos.sub(positionWorld))
  const sphereN = normalize(positionWorld.sub(uCenter))
  /** 1 on the day side of the world, 0 at night (soft terminator). */
  const day = smoothstep(-0.18, 0.22, dot(sphereN, L))
  const night = float(1).sub(smoothstep(-0.25, 0.1, dot(sphereN, L)))

  // ---- sky: same techniques as the hero planet, in unit-sphere space around this world's centre
  const sunC = normalize(uSunPos.sub(uCenter))
  const toUnit = (p) => p.sub(uCenter).div(size)
  const cl = clouds && { inner: 1.2, outer: 1.3, thresh: 0.6, freq: 1, drift: 0.012, color: vec3(1, 1, 1), opacity: 1, ...clouds }
  const coverage = (q) => {
    const noise = getNoiseVolume()
    const off = seed * 0.173
    const a = texture3D(noise, q.mul(0.68 * cl.freq).add(vec3(0.13 + off, 0.37, 0.71))).level(0)
    const b = texture3D(noise, q.mul(2.7 * cl.freq).add(vec3(0.5, 0.1 + off, 0.3))).level(0)
    return a.r.mul(0.7).add(b.g.mul(0.3))
  }
  /** Soft shadow of the volumetric cloud layer on whatever is being shaded. */
  const cloudShadow = cl
    ? Fn(() => {
        const P = toUnit(positionWorld)
        const b = dot(P, sunC)
        const rm = (cl.inner + cl.outer) / 2
        const sT = b.negate().add(sqrt(max(b.mul(b).sub(dot(P, P).sub(rm * rm)), 0)))
        const q = rotY(P.add(sunC.mul(sT)), uTime.mul(-cl.drift))
        const d = clamp(coverage(q).sub(cl.thresh).mul(9), 0, 1)
        return float(1).sub(d.mul(0.5 * cl.opacity).mul(smoothstep(-0.05, 0.2, dot(normalize(P), sunC))))
      })()
    : float(1)

  /** Material for the planet body. albedo/emissive are nodes (use positionLocal = unit sphere). */
  function surface(albedo, { emissive, nightEmissive, rim = vec3(0.5, 0.7, 1.0), rimPower = 2.6, waves = 0 } = {}) {
    const m = new THREE.MeshBasicNodeMaterial()
    const ndl = dot(normalWorld, L)
    const diff = smoothstep(-0.1, 0.6, ndl).mul(cloudShadow)
    let c = albedo.mul(SUN.mul(diff).add(AMBIENT))
    if (waves) {
      // animated wave normals + sun glitter, like the hero planet's ocean
      const noise = getNoiseVolume()
      const P = toUnit(positionWorld)
      const n1 = texture3D(noise, P.mul(3.1).add(vec3(uTime.mul(0.011), 0, uTime.mul(0.007)))).level(0).rgb
      const n2 = texture3D(noise, P.mul(7.3).sub(vec3(0, uTime.mul(0.017), uTime.mul(0.009)))).level(0).rgb
      // interactive ripples (same ring-buffer technique as the hero ocean), in spinner-local unit space
      const N_RIP = 16
      const data = Array.from({ length: N_RIP }, () => new THREE.Vector4(0, 1, 0, -100))
      const uRip = uniformArray(data)
      let cursor = 0
      api.addRipple = (dir, amp = 1) => {
        data[cursor].set(dir.x * amp, dir.y * amp, dir.z * amp, uTime.value)
        cursor = (cursor + 1) % N_RIP
      }
      const rippleField = Fn(() => {
        const acc = vec4(0).toVar()
        Loop(N_RIP, ({ i }) => {
          const rp = uRip.element(i)
          const amp = length(rp.xyz)
          const dv = positionLocal.sub(rp.xyz.div(amp)).mul(10)
          const age = uTime.sub(rp.w)
          const d = length(dv)
          const x = d.sub(age.mul(2.1))
          const env = exp(x.mul(x).mul(-2.6)).mul(exp(age.mul(-0.8))).mul(smoothstep(0.0, 0.1, age)).mul(amp)
          const ph = x.mul(8.5)
          acc.addAssign(vec4(dv.div(d.add(0.001)).mul(cos(ph).mul(env)), sin(ph).mul(env)))
        })
        return acc
      })
      const rip = rippleField()
      const gW = normalize(modelWorldMatrix.mul(vec4(rip.xyz, 0)).xyz.add(vec3(0, 1e-5, 0))).mul(length(rip.xyz))
      const gT = gW.sub(normalWorld.mul(dot(gW, normalWorld)))
      c = c.add(vec3(0.45, 0.8, 0.85).mul(smoothstep(0.15, 0.9, rip.w)).mul(0.4).mul(diff.add(0.08)))
        .mul(float(1).sub(smoothstep(0.1, 0.9, rip.w.negate()).mul(0.25)))
      const N = normalize(normalWorld.add(n1.add(n2).sub(1).mul(0.22)).sub(gT.mul(0.9)))
      const V = normalize(cameraPosition.sub(positionWorld))
      const H = normalize(L.add(V))
      const spec = pow(max(dot(N, H), 0), 90).mul(2.2).add(pow(max(dot(N, H), 0), 14).mul(0.12))
      c = c.add(SUN.mul(spec).mul(diff).mul(waves))
    }
    c = c.add(rim.mul(fresnel(rimPower)).mul(diff.mul(0.5).add(0.05)))
    if (emissive) c = c.add(emissive)
    if (nightEmissive) c = c.add(nightEmissive.mul(night))
    m.colorNode = c
    return m
  }

  /**
   * Material for props: vertex colours, optional per-vertex `emit` attribute (0..n) for lights.
   * emitMode: 'always' | 'night'
   */
  function prop({ emitMode = 'always', emitGain = 3, twoSided = false, flat = true } = {}) {
    const m = new THREE.MeshBasicNodeMaterial({ side: twoSided ? THREE.DoubleSide : THREE.FrontSide })
    const col = attribute('color', 'vec3')
    const ndl = dot(normalWorld, L)
    const diff = (twoSided ? abs(ndl).mul(0.7).add(0.3) : smoothstep(-0.25, 0.7, ndl)).mul(day).mul(cloudShadow)
    let c = col.mul(SUN.mul(diff).add(AMBIENT.mul(1.6)))
    const e = attribute('emit', 'float')
    const glow = col.mul(e).mul(emitGain * 0.6)
    c = c.add(emitMode === 'night' ? glow.mul(night.mul(0.9).add(0.1)) : glow)
    m.colorNode = c
    void flat
    return m
  }

  /** Pure emissive material (vertex colour × gain), for lights, beams, holograms. */
  function glowMat(gain = 3, { additive = false, opacity = 1 } = {}) {
    const m = new THREE.MeshBasicNodeMaterial({
      transparent: additive || opacity < 1,
      depthWrite: !(additive || opacity < 1),
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      side: THREE.DoubleSide,
    })
    m.colorNode = attribute('color', 'vec3').mul(gain)
    if (opacity < 1) m.opacity = opacity
    return m
  }

  // ---- placement on the unit sphere
  const _q = new THREE.Quaternion(), _qy = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0)
  const _p = new THREE.Vector3(), _s = new THREE.Vector3()
  function place(dir, { yaw = 0, scale = 1, lift = 0, out = new THREE.Matrix4() } = {}) {
    _q.setFromUnitVectors(_up, dir)
    _q.multiply(_qy.setFromAxisAngle(_up, yaw))
    _p.copy(dir).multiplyScalar(1 + lift)
    if (typeof scale === 'number') _s.setScalar(scale)
    else _s.set(scale[0], scale[1], scale[2])
    return out.compose(_p, _q, _s)
  }
  /** +Y = normal, +Z = forward (tangent). */
  const _x = new THREE.Vector3(), _z = new THREE.Vector3()
  function orient(dir, forward, { scale = 1, lift = 0, out = new THREE.Matrix4() } = {}) {
    _z.copy(forward).addScaledVector(dir, -forward.dot(dir)).normalize()
    _x.crossVectors(dir, _z).normalize()
    out.makeBasis(_x, dir, _z)
    out.scale(_s.setScalar(scale))
    return out.setPosition(_p.copy(dir).multiplyScalar(1 + lift))
  }
  function randDir(out = new THREE.Vector3()) {
    const z = rand(-1, 1), a = rand(0, Math.PI * 2), s = Math.sqrt(1 - z * z)
    return out.set(s * Math.cos(a), z, s * Math.sin(a))
  }
  function nearDir(center, maxAngle, out = new THREE.Vector3()) {
    const ang = maxAngle * Math.sqrt(rng()), az = rand(0, Math.PI * 2)
    const t = Math.abs(center.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)
    const e1 = t.sub(center.clone().multiplyScalar(t.dot(center))).normalize()
    const e2 = new THREE.Vector3().crossVectors(center, e1)
    return out.copy(center).multiplyScalar(Math.cos(ang))
      .addScaledVector(e1, Math.sin(ang) * Math.cos(az)).addScaledVector(e2, Math.sin(ang) * Math.sin(az)).normalize()
  }
  /** Point on a great/small circle: axis = pole, radius = angular distance from the pole. */
  function onCircle(axis, angRadius, a, out = new THREE.Vector3()) {
    const t = Math.abs(axis.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)
    const e1 = t.sub(_p.copy(axis).multiplyScalar(t.dot(axis))).normalize()
    const e2 = _x.crossVectors(axis, e1)
    return out.copy(axis).multiplyScalar(Math.cos(angRadius))
      .addScaledVector(e1, Math.sin(angRadius) * Math.cos(a)).addScaledVector(e2, Math.sin(angRadius) * Math.sin(a)).normalize()
  }

  // ---- meshes
  function instanced(geo, mat, matrices, parent = spinner) {
    const mesh = new THREE.InstancedMesh(geo, mat, matrices.length)
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m))
    mesh.instanceMatrix.needsUpdate = true
    mesh.frustumCulled = false
    parent.add(mesh)
    return mesh
  }
  /** Instanced mesh whose matrices are rewritten every frame: fn(i, t, matrix). */
  function animated(geo, mat, count, fn, parent = spinner) {
    const mesh = new THREE.InstancedMesh(geo, mat, count)
    mesh.frustumCulled = false
    parent.add(mesh)
    const m = new THREE.Matrix4()
    updaters.push((t, dt) => {
      if (!mesh.visible) return // LOD: far away
      for (let i = 0; i < count; i++) {
        fn(i, t, m, dt)
        mesh.setMatrixAt(i, m)
      }
      mesh.instanceMatrix.needsUpdate = true
    })
    return mesh
  }
  function mesh(geo, mat, parent = spinner) {
    const m = new THREE.Mesh(geo, mat)
    m.frustumCulled = false
    parent.add(m)
    return m
  }

  // ---- raymarched atmosphere (Rayleigh + Mie single scattering with planet shadow)
  if (atmo && !DEBUG.has('noatmo')) {
    const { height = 0.22, rayleigh = vec3(0.16, 0.42, 1.0), mie = 0.03, strength = 9 } = atmo
    const RA = 1 + height, Rp = 0.992, HR = 0.055 * (height / 0.22), HM = 0.03 * (height / 0.22)
    const VIEW = 8, LIGHT = 3
    const betaR = rayleigh.mul(2.0), betaM = float(mie * 10)
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
    mat.colorNode = Fn(() => {
      const ro = toUnit(cameraPosition)
      const rd = normalize(positionWorld.sub(cameraPosition))
      const b = dot(ro, rd), r2 = dot(ro, ro)
      const sq = sqrt(max(b.mul(b).sub(r2.sub(RA * RA)), 0))
      const tNear = max(b.negate().sub(sq), 0)
      const tAtmoFar = b.negate().add(sq)
      const dP = b.mul(b).sub(r2.sub(Rp * Rp))
      const tFar = select(dP.greaterThan(0), min(tAtmoFar, b.negate().sub(sqrt(max(dP, 0)))), tAtmoFar)
      const dt = max(tFar.sub(tNear), 0).div(VIEW)
      const jitter = interleavedGradientNoise(screenCoordinate.xy)
      const odR = float(0).toVar(), odM = float(0).toVar(), sumR = vec3(0).toVar(), sumM = vec3(0).toVar()
      Loop(VIEW, ({ i }) => {
        const p = ro.add(rd.mul(tNear.add(dt.mul(float(i).add(jitter)))))
        const h = max(length(p).sub(1), 0)
        const dR = exp(h.div(-HR)).mul(dt), dM = exp(h.div(-HM)).mul(dt)
        odR.addAssign(dR)
        odM.addAssign(dM)
        const pb = dot(p, sunC)
        const tL = pb.negate().add(sqrt(max(pb.mul(pb).sub(dot(p, p).sub(RA * RA)), 0)))
        const dl = tL.div(LIGHT)
        let lR = float(0), lM = float(0)
        for (let j = 0; j < LIGHT; j++) {
          const hl = max(length(p.add(sunC.mul(dl.mul(j + 0.5)))).sub(1), 0)
          lR = lR.add(exp(hl.div(-HR)))
          lM = lM.add(exp(hl.div(-HM)))
        }
        const closest = length(p.sub(sunC.mul(pb)))
        const lit = select(pb.greaterThan(0), float(1), smoothstep(Rp * 0.96, Rp * 1.05, closest))
        const tau = betaR.mul(odR.add(lR.mul(dl))).add(betaM.mul(1.1).mul(odM.add(lM.mul(dl))))
        const att = exp(tau.negate()).mul(lit)
        sumR.addAssign(att.mul(dR))
        sumM.addAssign(att.mul(dM))
      })
      const mu = dot(rd, sunC)
      const phaseR = mu.mul(mu).add(1).mul(3 / (16 * Math.PI))
      const g = 0.76
      const phaseM = float((3 * (1 - g * g)) / (8 * Math.PI * (2 + g * g))).mul(mu.mul(mu).add(1))
        .div(float(1 + g * g).sub(mu.mul(2 * g)).pow(1.5))
      return vec4(sumR.mul(betaR).mul(phaseR).add(sumM.mul(betaM).mul(phaseM)).mul(strength), 1)
    })()
    const a = new THREE.Mesh(new THREE.SphereGeometry(RA, 48, 32), mat)
    a.renderOrder = 50
    a.frustumCulled = false
    group.add(a)
  }

  // ---- volumetric clouds: raymarched up close, a single-sample shell when far away (LOD)
  let cloudNear = null, cloudFar = null
  if (cl) {
    const STEPS = 14
    const density = (q) => {
      const r = length(q)
      const hProf = smoothstep(cl.inner, cl.inner + 0.022, r).mul(smoothstep(cl.outer, cl.outer - 0.055, r))
      return clamp(coverage(q).sub(cl.thresh).mul(11), 0, 1).mul(hProf)
    }
    const shade = (n) => {
      const ndl = dot(n, sunC)
      const dayC = smoothstep(-0.28, 0.12, ndl)
      const warm = mix(vec3(1.0, 0.42, 0.18), vec3(1, 1, 1), smoothstep(-0.1, 0.4, ndl))
      return { dayC, direct: vec3(1.0, 0.95, 0.86).mul(1.2).mul(warm).mul(dayC), ambient: mix(vec3(0.035, 0.04, 0.09), vec3(0.3, 0.36, 0.52), dayC) }
    }
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false })
    mat.colorNode = Fn(() => {
      const ro = toUnit(cameraPosition)
      const rd = normalize(positionWorld.sub(cameraPosition))
      const b = dot(ro, rd), r2 = dot(ro, ro)
      const sqO = sqrt(max(b.mul(b).sub(r2.sub(cl.outer * cl.outer)), 0))
      const tNear = max(b.negate().sub(sqO), 0)
      const tOut = b.negate().add(sqO)
      const dI = b.mul(b).sub(r2.sub(cl.inner * cl.inner))
      const tFar0 = select(dI.greaterThan(0), min(tOut, b.negate().sub(sqrt(max(dI, 0)))), tOut)
      const viewZ = perspectiveDepthToViewZ(viewportDepthTexture(screenUV).r, cameraNear, cameraFar)
      const sceneT = viewZ.div(cameraViewMatrix.mul(vec4(rd, 0)).z).div(size)
      const dt = max(min(tFar0, sceneT).sub(tNear), 0).div(STEPS)
      const jitter = fract(interleavedGradientNoise(screenCoordinate.xy).add(fract(uTime.mul(9.7))))
      const C = vec3(0).toVar(), T = float(1).toVar()
      const ang = uTime.mul(-cl.drift)
      const Lq = rotY(sunC, ang)
      Loop(STEPS, ({ i }) => {
        const p = ro.add(rd.mul(tNear.add(dt.mul(float(i).add(jitter)))))
        const q = rotY(p, ang)
        const d = density(q)
        If(d.greaterThan(0.01), () => {
          const od = density(q.add(Lq.mul(0.03))).mul(0.55).add(density(q.add(Lq.mul(0.09))).mul(0.65))
          const s = shade(normalize(p))
          const beer = exp(od.mul(-3.4))
          const powder = float(1).sub(exp(d.mul(-2.5))).mul(0.5).add(0.5)
          const a = float(1).sub(exp(d.mul(dt).mul(-75 * cl.opacity)))
          C.addAssign(T.mul(a).mul(cl.color.mul(s.direct.mul(beer).mul(powder).add(s.ambient))))
          T.mulAssign(float(1).sub(a))
          If(T.lessThan(0.02), () => {
            Break()
          })
        })
      })
      const alpha = float(1).sub(T)
      return vec4(C.div(max(alpha, 0.0001)), alpha)
    })()
    cloudNear = new THREE.Mesh(new THREE.SphereGeometry(cl.outer, 48, 32), mat)
    cloudNear.renderOrder = 40
    cloudNear.frustumCulled = false
    group.add(cloudNear)

    const fm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false })
    fm.colorNode = Fn(() => {
      const P = toUnit(positionWorld)
      const d = clamp(coverage(rotY(P, uTime.mul(-cl.drift))).sub(cl.thresh).mul(9), 0, 1)
      const s = shade(normalize(P))
      return vec4(cl.color.mul(s.direct.mul(0.8).add(s.ambient)), d.mul(Math.min(1, 0.9 * cl.opacity)))
    })()
    cloudFar = new THREE.Mesh(new THREE.SphereGeometry((cl.inner + cl.outer) / 2, 40, 28), fm)
    cloudFar.renderOrder = 40
    cloudFar.frustumCulled = false
    cloudFar.visible = false
    group.add(cloudFar)
  }

  // ---- LOD: small props disappear far away, clouds drop to one sample
  let details = null
  const state = { near: true, detail: true }
  function classify() {
    details = []
    spinner.traverse((m) => {
      if (!m.isMesh) return
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere()
      let r = m.geometry.boundingSphere.radius * Math.max(m.scale.x, m.scale.y, m.scale.z)
      if (m.isInstancedMesh && m.count > 0) {
        m.getMatrixAt(0, _m4)
        r *= _m4.getMaxScaleOnAxis()
      }
      if (r < 0.3) details.push(m)
    })
  }
  function update(t, dt, camera) {
    spinner.rotation.y += dt * spin
    group.getWorldPosition(uCenter.value)
    for (const u of updaters) u(t, dt)
    if (!camera) return
    if (!details) classify()
    const d = camera.position.distanceTo(uCenter.value)
    const near = d < size * 24, detail = !lod || d < size * 60
    if (cloudNear && near !== state.near) {
      cloudNear.visible = near
      cloudFar.visible = !near
    }
    if (detail !== state.detail) for (const m of details) m.visible = detail
    state.near = near
    state.detail = detail
  }

  Object.assign(api, {
    group, spinner, uCenter, rng, rand, updaters, L, sphereN, day, night,
    state, surface, prop, glowMat, place, orient, randDir, nearDir, onCircle, instanced, animated, mesh, update,
    pick: (arr) => arr[Math.floor(rng() * arr.length)],
  })
  return api
}

// ---- geometry helpers (all non-indexed, with `color` + `emit` attributes so they can be merged)
const _c = new THREE.Color()
export function tint(geo, color, emit = 0) {
  let g = geo.index ? geo.toNonIndexed() : geo
  g.deleteAttribute('uv')
  if (!g.attributes.normal) g.computeVertexNormals()
  const n = g.attributes.position.count
  if (color !== null) {
    _c.set(color)
    const c = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) c.set([_c.r, _c.g, _c.b], i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(c, 3))
  }
  g.setAttribute('emit', new THREE.BufferAttribute(new Float32Array(n).fill(emit), 1))
  return g
}
export const merge = (parts) => mergeGeometries(parts, false)
export const box = (w, h, d, color, emit = 0, y = h / 2) => tint(new THREE.BoxGeometry(w, h, d).translate(0, y, 0), color, emit)
export const cyl = (r1, r2, h, color, emit = 0, seg = 10, y = h / 2) => tint(new THREE.CylinderGeometry(r1, r2, h, seg).translate(0, y, 0), color, emit)
export const cone = (r, h, color, emit = 0, seg = 8, y = h / 2) => tint(new THREE.ConeGeometry(r, h, seg).translate(0, y, 0), color, emit)
export const ball = (r, color, emit = 0, detail = 1) => tint(new THREE.IcosahedronGeometry(r, detail), color, emit)
export const moved = (g, x, y, z) => g.translate(x, y, z)
/** Adds the `emit` attribute to a baked asset geometry (which already has vertex colours). */
export const asset = (geo, scale = 1) => {
  const g = tint(geo.clone(), null, 0)
  if (scale !== 1) g.scale(scale, scale, scale)
  return g
}

export function fibonacci(n) {
  const out = []
  const g = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2
    const r = Math.sqrt(1 - y * y)
    out.push(new THREE.Vector3(Math.cos(g * i) * r, y, Math.sin(g * i) * r))
  }
  return out
}

/** Toothed gear, axis = +Y. */
export function gear(radius, teeth, thickness, color, hole = 0.3, tooth = 0.82) {
  const shape = new THREE.Shape()
  const n = teeth * 4
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2
    const r = radius * (i % 4 < 2 ? 1 : tooth)
    const x = Math.cos(a) * r, y = Math.sin(a) * r
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  const h = new THREE.Path()
  h.absarc(0, 0, radius * hole, 0, Math.PI * 2, true)
  shape.holes.push(h)
  const g = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 8 })
  g.rotateX(-Math.PI / 2)
  return tint(g, color)
}
export { mix }
