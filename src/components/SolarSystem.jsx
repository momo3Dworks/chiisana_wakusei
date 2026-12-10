import * as THREE from 'three/webgpu'
import {
  vec3, vec4, float, positionLocal, positionWorld, normalWorld, normalize, sin, mix, smoothstep, mx_noise_float,
  mx_fractal_noise_float, mx_worley_noise_float, normalView, positionViewDirection, dot, pow, abs, length, clamp,
  max, uv, atan, exp,
} from 'three/tsl'
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  mulberry32, SUN_POS, SUN_RADIUS, SUN_COLOR, HERO_ORBIT, HERO_ORBIT_SPEED, ECL_MATRIX,
} from '../world/config.js'
import { uTime, uSunPos } from '../tsl/common.js'
import { registerBody, bodies, focus } from '../world/focus.js'
import { BLACK_HOLE_POS, BLACK_HOLE_SCALE } from '../world/config.js'
import { createDesert } from '../worlds/desert.js'
import { createMech } from '../worlds/mech.js'
import { createWater } from '../worlds/water.js'
import { createNeo } from '../worlds/neo.js'
import { createGas } from '../worlds/gas.js'
import { createDyson } from '../worlds/dyson.js'

const P = positionLocal
const fresnel = (p = 3) => pow(float(1).sub(clamp(dot(normalView, positionViewDirection), 0, 1)), p)

// Each body is lit from the real sun position (a directional light would be wrong for planets on
// the other side of the sun), so they use an unlit material with hand-written lambert + rim.
function lit(albedo, { emissive = null, rim = vec3(0.5, 0.7, 1.0), twoSided = false } = {}) {
  const m = new THREE.MeshBasicNodeMaterial()
  const L = normalize(uSunPos.sub(positionWorld))
  const ndl = dot(normalWorld, L)
  const diff = twoSided ? abs(ndl).mul(0.8).add(0.2) : smoothstep(-0.12, 0.55, ndl)
  const sunCol = vec3(SUN_COLOR.r, SUN_COLOR.g, SUN_COLOR.b).mul(1.5)
  let c = albedo.mul(sunCol.mul(diff).add(vec3(0.035, 0.045, 0.085)))
  if (!twoSided) c = c.add(rim.mul(fresnel(2.6)).mul(diff.mul(0.75).add(0.08)))
  if (emissive) c = c.add(emissive)
  m.colorNode = c
  return m
}

function material(type) {
  if (type === 'moon') {
    const w = mx_worley_noise_float(P.mul(2.6))
    const n = mx_fractal_noise_float(P.mul(2.0), 3, 2.0, 0.5)
    const c = mix(vec3(0.62, 0.6, 0.78), vec3(0.93, 0.9, 1.0), n.mul(0.5).add(0.5)).mul(smoothstep(0.05, 0.4, w).mul(0.45).add(0.55))
    return lit(c, { rim: vec3(0.7, 0.7, 1.0) })
  }
  if (type === 'gas') {
    const y = normalize(P).y
    const turb = mx_noise_float(P.mul(vec3(1.5, 5.0, 1.5)).add(vec3(uTime.mul(0.01), 0, 0)))
    const band = sin(y.mul(13).add(turb.mul(1.6)))
    let c = mix(vec3(1.0, 0.72, 0.5), vec3(0.93, 0.42, 0.6), band.mul(0.5).add(0.5))
    c = mix(c, vec3(1.0, 0.93, 0.8), smoothstep(0.3, 0.9, sin(y.mul(5.0).add(turb))).mul(0.6))
    return lit(c, { rim: vec3(1.0, 0.6, 0.7) })
  }
  if (type === 'lava') {
    const ridge = float(1).sub(abs(mx_noise_float(P.mul(2.3))))
    const crack = pow(ridge, 14).add(pow(float(1).sub(abs(mx_noise_float(P.mul(5.1).add(3)))), 18).mul(0.5))
    const c = mix(vec3(0.1, 0.07, 0.09), vec3(0.25, 0.1, 0.08), mx_noise_float(P.mul(4)).mul(0.5).add(0.5))
    const e = vec3(1.0, 0.33, 0.06).mul(crack).mul(sin(uTime.mul(0.8).add(P.y.mul(4))).mul(0.25).add(1.0)).mul(5.0)
    return lit(c, { emissive: e, rim: vec3(1.0, 0.4, 0.15) })
  }
  if (type === 'ice') {
    const n = mx_fractal_noise_float(P.mul(1.8), 4, 2.1, 0.55)
    return lit(mix(vec3(0.45, 0.85, 1.0), vec3(1, 1, 1), smoothstep(-0.2, 0.5, n)), { rim: vec3(0.5, 0.9, 1.0) })
  }
  if (type === 'candy') {
    const n = mx_noise_float(P.mul(1.6))
    const s = sin(P.y.mul(7).add(P.x.mul(3.5)).add(n.mul(3.2)))
    return lit(mix(vec3(1.0, 0.55, 0.75), vec3(0.6, 1.0, 0.85), smoothstep(-0.25, 0.25, s)), { rim: vec3(1.0, 0.7, 0.9) })
  }
  // tiny sibling world: land & sea
  const n = mx_fractal_noise_float(P.mul(1.5).add(7), 4, 2.0, 0.5)
  const land = smoothstep(0.02, 0.07, n)
  const c = mix(vec3(0.05, 0.35, 0.75), mix(vec3(0.35, 0.75, 0.3), vec3(0.9, 0.85, 0.6), smoothstep(0.05, 0.02, n.sub(0.05))), land)
  return lit(c, { rim: vec3(0.4, 0.75, 1.0) })
}

// Living worlds orbiting the sun (heliocentric radius). The hero planet rides the HERO_ORBIT ring.
const WORLDS = [
  { id: 'desert', make: createDesert, orbit: 150, phase: 5.75 },
  { id: 'mech', make: createMech, orbit: 245, phase: 0.75 },
  { id: 'water', make: createWater, orbit: 520, phase: 0.42 },
  { id: 'neo', make: createNeo, orbit: 640, phase: -0.28 },
  { id: 'gas', make: createGas, orbit: 790, phase: 0.62 },
  { id: 'dyson', make: createDyson, orbit: 940, phase: -0.1 },
]
// Moons of the hero planet (planet-centric).
const MOONS = [
  { type: 'moon', size: 1.1, orbit: 20, speed: 0.1, tilt: [-0.42, 0.2], phase: 2.6 },
  { type: 'candy', size: 0.55, orbit: 15.5, speed: -0.17, tilt: [0.9, -0.3], phase: 4.0 },
]
const _ray = new THREE.Ray(), _inv = new THREE.Matrix4(), _hit = new THREE.Vector3(), _last = new THREE.Vector3()
const _unit = new THREE.Sphere(new THREE.Vector3(), 1)
const kepler = (r) => HERO_ORBIT_SPEED * Math.pow(HERO_ORBIT / r, 1.5)

function createSun() {
  const g = new THREE.Group()
  // plasma surface
  const mat = new THREE.MeshBasicNodeMaterial({ depthWrite: false, fog: false })
  const t = uTime.mul(0.06)
  const n1 = mx_fractal_noise_float(P.mul(2.2).add(vec3(t, t.mul(0.7), 0)), 4, 2.1, 0.55)
  const n2 = mx_worley_noise_float(P.mul(3.5).add(vec3(0, t.mul(1.3), t)))
  const heat = clamp(n1.mul(0.5).add(0.5).mul(0.7).add(n2.mul(0.45)), 0, 1)
  const limb = pow(clamp(dot(normalView, positionViewDirection), 0, 1), 0.55)
  mat.colorNode = mix(vec3(1.0, 0.3, 0.04), vec3(1.0, 0.86, 0.45), smoothstep(0.25, 0.9, heat))
    .mul(heat.mul(1.5).add(0.85))
    .mul(limb.mul(0.75).add(0.25))
  const body = new THREE.Mesh(new THREE.SphereGeometry(SUN_RADIUS, 64, 48), mat)
  body.renderOrder = 1001 // after the sky; depthWrite off so the light-shaft mask still sees "sky" here
  g.add(body)

  // corona: camera facing additive sprite with animated streamers
  const cm = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
  const c = uv().sub(0.5).mul(2)
  const d = length(c)
  const ang = atan(c.y, c.x)
  const rays = mx_noise_float(vec3(ang.mul(5.0), d.mul(2.0).sub(uTime.mul(0.12)), uTime.mul(0.05))).mul(0.5).add(0.5)
  const inner = SUN_RADIUS / (SUN_RADIUS * 4.2)
  const fall = exp(max(d.sub(inner), 0).mul(-9.5))
  const glow = fall.mul(rays.mul(0.6).add(0.55)).add(exp(d.mul(d).mul(-9)).mul(0.12)).mul(smoothstep(1.0, 0.75, d))
  cm.colorNode = vec4(vec3(1.0, 0.62, 0.28).mul(glow).mul(0.85), 1)
  const corona = new THREE.Sprite(cm)
  corona.scale.setScalar(SUN_RADIUS * 8.4)
  corona.renderOrder = 1002
  g.add(corona)
  return g
}

/** Sun + planets on heliocentric orbits (the hero planet rides one of them) + asteroid belt + moons. */
export default function SolarSystem({ assets }) {
  const { sys, planets, moons, moonRoot, belt } = useMemo(() => {
    // `sys` is the heliocentric frame; it is moved every frame so the hero planet stays at the origin.
    const sys = new THREE.Group()
    sys.matrixAutoUpdate = false
    sys.add(createSun())
    const sphere = new THREE.SphereGeometry(1, 48, 32)

    const planets = WORLDS.map((d) => {
      const world = d.make(assets)
      sys.add(world.group)
      const size = world.group.scale.x
      registerBody(d.id, size, { orbit: d.orbit, ...(d.id === 'dyson' ? { view: size * 4.6, min: size * 1.75 } : d.id === 'gas' ? { view: size * 4.2, min: size * 1.25 } : {}) })
      return { ...d, world, mesh: world.group, speed: kepler(d.orbit) }
    })
    registerBody('sun', SUN_RADIUS, { view: SUN_RADIUS * 4.5, min: SUN_RADIUS * 1.6 })
    registerBody('blackhole', BLACK_HOLE_SCALE, { view: BLACK_HOLE_SCALE * 2.3, min: BLACK_HOLE_SCALE * 1.12, max: BLACK_HOLE_SCALE * 12 }).pos.copy(BLACK_HOLE_POS)

    // orbit guides (including the hero planet's own orbit)
    const circle = new Float32Array(257 * 3)
    for (let i = 0; i <= 256; i++) {
      const a = (i / 256) * Math.PI * 2
      circle.set([Math.cos(a), 0, Math.sin(a)], i * 3)
    }
    const circleGeo = new THREE.BufferGeometry()
    circleGeo.setAttribute('position', new THREE.BufferAttribute(circle, 3))
    const lineMat = new THREE.LineBasicNodeMaterial({ color: '#9fc4ff', transparent: true, opacity: 0.16, depthWrite: false })
    for (const r of [...WORLDS.map((p) => p.orbit), HERO_ORBIT]) {
      const line = new THREE.Line(circleGeo, lineMat)
      line.scale.setScalar(r)
      line.frustumCulled = false
      sys.add(line)
    }

    // asteroid belt around the sun, between the candy planet and the hero orbit
    const rng = mulberry32(31)
    const N = 700
    const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), lit(vec3(0.6, 0.57, 0.7)), N)
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3()
    for (let i = 0; i < N; i++) {
      const a = rng() * Math.PI * 2
      const r = 305 + (rng() + rng() - 1) * 26
      p.set(Math.cos(a) * r, (rng() - 0.5) * 12, Math.sin(a) * r)
      q.setFromEuler(new THREE.Euler(rng() * 6, rng() * 6, rng() * 6))
      const sc = 0.5 + Math.pow(rng(), 3) * 2.6
      s.set(sc, sc * (0.6 + rng() * 0.6), sc * (0.7 + rng() * 0.5))
      rocks.setMatrixAt(i, m.compose(p, q, s))
    }
    rocks.frustumCulled = false
    const belt = new THREE.Group()
    belt.add(rocks)
    sys.add(belt)

    // moons of the hero planet
    const moonRoot = new THREE.Group()
    const moons = MOONS.map((d) => {
      const pivot = new THREE.Group()
      pivot.rotation.set(d.tilt[0], 0, d.tilt[1])
      const mesh = new THREE.Mesh(sphere, material(d.type))
      mesh.scale.setScalar(d.size)
      pivot.add(mesh)
      moonRoot.add(pivot)
      return { ...d, mesh }
    })
    return { sys, planets, moons, moonRoot, belt }
  }, [assets])

  // cursor ripples on the water of whichever world is being visited (same behaviour as the hero ocean)
  const { gl, raycaster } = useThree()
  const ptr = useRef({ lastT: 0, moved: false, click: false, over: false })
  useEffect(() => {
    const el = gl.domElement
    const move = () => (ptr.current.moved = true)
    const down = () => (ptr.current.click = true)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerdown', down)
    return () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerdown', down)
    }
  }, [gl])
  useFrame(({ pointer, camera }) => {
    const s = ptr.current
    const world = planets.find((p) => p.id === focus.get())?.world
    const now = uTime.value
    if (!world?.addRipple || (!s.moved && !s.click && now - s.lastT < 0.7)) {
      s.moved = s.click = false
      return
    }
    raycaster.setFromCamera(pointer, camera)
    _ray.copy(raycaster.ray).applyMatrix4(_inv.copy(world.spinner.matrixWorld).invert())
    const wasMoved = s.moved
    s.moved = false
    if (_ray.intersectSphere(_unit, _hit)) {
      _hit.normalize()
      const far = _hit.distanceTo(_last) * 10
      if (s.click) {
        world.addRipple(_hit, 2.2)
        s.lastT = now
        _last.copy(_hit)
      } else if ((wasMoved && far > 0.45 && now - s.lastT > 0.05) || (s.over && now - s.lastT > 0.7)) {
        world.addRipple(_hit, wasMoved ? 1 : 0.6)
        s.lastT = now
        _last.copy(_hit)
      }
      s.over = true
    } else s.over = false
    s.click = false
  })

  useFrame((state, dt) => {
    const t = uTime.value
    // SUN_POS was updated for this frame by <Lights/>: place the heliocentric frame there.
    sys.matrix.copy(ECL_MATRIX).setPosition(SUN_POS)
    sys.matrixWorldNeedsUpdate = true
    bodies.sun.pos.copy(SUN_POS)
    for (const b of planets) {
      const a = b.phase + t * b.speed
      b.mesh.position.set(Math.cos(a) * b.orbit, 0, Math.sin(a) * b.orbit)
      bodies[b.id].pos.copy(b.mesh.position).applyMatrix4(sys.matrix)
      sys.updateMatrixWorld(true)
      b.world.update(t, dt, state.camera)
    }
    belt.rotation.y = t * kepler(305)
    for (const b of moons) {
      const a = b.phase + t * b.speed
      b.mesh.position.set(Math.cos(a) * b.orbit, 0, Math.sin(a) * b.orbit)
      b.mesh.rotation.y += dt * 0.12
    }
  }, -2)

  return (
    <>
      <primitive object={sys} />
      <primitive object={moonRoot} />
    </>
  )
}
