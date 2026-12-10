import * as THREE from 'three/webgpu'
import { vec3, attribute, mix } from 'three/tsl'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { R, VILLAGE_DIR, POND_DIR, OCEAN_DIR, SUN_DIR, mulberry32 } from '../world/config.js'
import { heightAtDir, villageDir } from '../world/terrain.js'
import { orientedMatrix } from '../world/layout.js'
import { uTime, uSunLocal } from '../tsl/common.js'
import { setWake, WAKE_SEGS } from './Planet.jsx'

const rng = mulberry32(99)
const rand = (a = 0, b = 1) => a + (b - a) * rng()
const nightCPU = (dir) => {
  const d = dir.dot(uSunLocal.value)
  const t = Math.min(1, Math.max(0, (0.12 - d) / 0.34))
  return t * t * (3 - 2 * t)
}

const _m = new THREE.Matrix4()
const _d = new THREE.Vector3()
const _d2 = new THREE.Vector3()
const _f = new THREE.Vector3()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()

// ------------------------------------------------------------------ villagers
const SHIRTS = ['#e85d75', '#4d9de0', '#f2c14e', '#7bc950', '#b388eb', '#ff9f68', '#3bceac', '#f25f5c']
function Villagers() {
  const people = useMemo(() => {
    const body = new THREE.CapsuleGeometry(0.085, 0.1, 3, 8).translate(0, 0.14, 0)
    const head = new THREE.SphereGeometry(0.078, 10, 8).translate(0, 0.34, 0)
    const hat = new THREE.ConeGeometry(0.1, 0.1, 8).translate(0, 0.44, 0)
    const skin = new THREE.MeshStandardNodeMaterial({ color: '#ffd9b8', roughness: 0.8 })
    const list = []
    for (let i = 0; i < 12; i++) {
      const g = new THREE.Group()
      const shirt = new THREE.MeshStandardNodeMaterial({ color: SHIRTS[i % SHIRTS.length], roughness: 0.8 })
      const b = new THREE.Mesh(body, shirt)
      const h = new THREE.Mesh(head, skin)
      b.castShadow = h.castShadow = true
      g.add(b, h)
      if (i % 3 === 0) {
        const c = new THREE.Mesh(hat, new THREE.MeshStandardNodeMaterial({ color: SHIRTS[(i + 3) % SHIRTS.length], roughness: 0.8 }))
        c.castShadow = true
        g.add(c)
      }
      g.matrixAutoUpdate = false
      const ring = i < 8
      list.push({
        g,
        ring,
        speed: (ring ? rand(0.07, 0.13) : rand(0.25, 0.4)) * (i % 2 ? 1 : -1),
        phase: rand(0, 6.28),
        spoke: [90, 180, 270, 90][i % 4],
        size: rand(0.85, 1.15),
      })
    }
    return list
  }, [])

  useFrame(() => {
    const t = uTime.value
    for (const p of people) {
      let u, v, u2, v2
      if (p.ring) {
        const a = p.phase + t * p.speed
        const a2 = a + Math.sign(p.speed) * 0.05
        u = 3.05 * Math.cos(a); v = 3.05 * Math.sin(a)
        u2 = 3.05 * Math.cos(a2); v2 = 3.05 * Math.sin(a2)
      } else {
        const a = (p.spoke * Math.PI) / 180
        const s = Math.sin(t * p.speed * 0.5 + p.phase)
        const dirSign = Math.cos(t * p.speed * 0.5 + p.phase) >= 0 ? 1 : -1
        const r = 3.3 + s * 1.3
        u = r * Math.cos(a); v = r * Math.sin(a)
        u2 = (r + dirSign * 0.1) * Math.cos(a); v2 = (r + dirSign * 0.1) * Math.sin(a)
      }
      villageDir(u, v, _d)
      villageDir(u2, v2, _d2)
      _f.copy(_d2).sub(_d)
      const hop = Math.abs(Math.sin(t * 7 + p.phase)) * 0.05
      orientedMatrix(_d, _f, p.size, hop, p.g.matrix)
      p.g.matrixWorldNeedsUpdate = true
    }
  })
  return people.map((p) => <primitive key={p.g.uuid} object={p.g} />)
}

// ------------------------------------------------------------------ chimney smoke (stylised puffs)
function Smoke({ village, assets }) {
  const PUFFS = 5
  const sources = useMemo(() => {
    const src = []
    village.houses.forEach((h, i) => {
      if (i % 3 === 2) return
      const top = assets[h.name].boundingBox.max.y
      const local = new THREE.Vector3(0.12, top * 0.93, 0.1).applyMatrix4(h.m)
      src.push({ pos: local, up: h.dir, phase: rand(0, 10), scale: 1 })
    })
    if (village.campfire) {
      const p = village.campfire.clone().multiplyScalar(R + heightAtDir(village.campfire) + 0.15)
      src.push({ pos: p, up: village.campfire, phase: 0, scale: 0.8 })
    }
    return src
  }, [village])

  const mesh = useMemo(() => {
    const mat = new THREE.MeshStandardNodeMaterial({ color: '#f4f1ee', roughness: 1, flatShading: true })
    mat.emissiveNode = vec3(0.05, 0.05, 0.07)
    const m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), mat, sources.length * PUFFS)
    m.frustumCulled = false
    m.castShadow = true
    return m
  }, [sources])

  const wind = useMemo(() => new THREE.Vector3(0.5, 0.1, -0.8).normalize(), [])
  useFrame(() => {
    const t = uTime.value
    let k = 0
    for (const s of sources) {
      for (let i = 0; i < PUFFS; i++) {
        const life = (t * 0.22 + s.phase + i / PUFFS) % 1
        const size = Math.pow(Math.sin(Math.PI * life), 0.7) * (0.07 + life * 0.13) * s.scale
        _p.copy(s.pos).addScaledVector(s.up, life * 1.5 + 0.05)
          .addScaledVector(wind, life * life * 0.7 + Math.sin(life * 9 + i) * 0.03)
        _s.setScalar(size)
        _m.compose(_p, _q, _s)
        mesh.setMatrixAt(k++, _m)
      }
    }
    mesh.instanceMatrix.needsUpdate = true
  })
  return <primitive object={mesh} />
}

// ------------------------------------------------------------------ sheep grazing in a meadow
function Sheep({ village, assets }) {
  const flock = useMemo(() => {
    const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.95, flatShading: true })
    const [mu, mv] = village.meadow
    return Array.from({ length: 7 }, (_, i) => {
      const mesh = new THREE.Mesh(assets.sheep, mat)
      mesh.matrixAutoUpdate = false
      mesh.castShadow = true
      return { mesh, u: mu + rand(-0.9, 0.9), v: mv + rand(-0.9, 0.9), a: rand(0, 6.28), phase: rand(0, 20), size: rand(0.34, 0.46) }
    })
  }, [village, assets])

  useFrame(() => {
    const t = uTime.value
    for (const s of flock) {
      // lazy wander: slow loops with pauses
      const k = t * 0.12 + s.phase
      const walk = Math.max(0, Math.sin(k * 1.7))
      const u = s.u + Math.cos(k + s.a) * 0.45
      const v = s.v + Math.sin(k * 0.8 + s.a) * 0.45
      villageDir(u, v, _d)
      villageDir(u - Math.sin(k + s.a) * 0.1, v + Math.cos(k * 0.8 + s.a) * 0.08, _d2)
      _f.copy(_d2).sub(_d)
      orientedMatrix(_d, _f, s.size, Math.abs(Math.sin(t * 5 + s.phase)) * 0.025 * walk, s.mesh.matrix)
      s.mesh.matrixWorldNeedsUpdate = true
    }
  })
  return flock.map((s) => <primitive key={s.mesh.uuid} object={s.mesh} />)
}

// ------------------------------------------------------------------ fireflies
function Fireflies({ fireflies }) {
  const mesh = useMemo(() => {
    const mat = new THREE.MeshBasicNodeMaterial()
    mat.colorNode = vec3(2.6, 3.4, 0.9)
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), mat, fireflies.length)
    m.frustumCulled = false
    return m
  }, [fireflies])

  useFrame(() => {
    const t = uTime.value
    fireflies.forEach((f, i) => {
      const n = nightCPU(f.dir)
      const blink = 0.5 + 0.5 * Math.sin(t * 2.2 + f.phase * 7)
      _p.copy(f.dir).multiplyScalar(R + f.h + 0.35 + Math.sin(t * 0.7 + f.phase) * 0.18)
      _p.x += Math.sin(t * 0.5 + f.phase * 3) * 0.25
      _p.y += Math.cos(t * 0.4 + f.phase * 5) * 0.25
      _p.z += Math.sin(t * 0.6 + f.phase * 2) * 0.25
      _s.setScalar(0.03 * n * (0.35 + blink))
      _m.compose(_p, _q, _s)
      mesh.setMatrixAt(i, _m)
    })
    mesh.instanceMatrix.needsUpdate = true
  })
  return <primitive object={mesh} />
}

// ------------------------------------------------------------------ boats (each one leaves a real wake trail)
function Boats({ assets }) {
  const boats = useMemo(() => {
    const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.8, flatShading: true })
    const mk = (geo, cfg) => {
      const mesh = new THREE.Mesh(geo, mat)
      mesh.matrixAutoUpdate = false
      mesh.castShadow = true
      // shrink the route until it is entirely over water
      let radius = cfg.radius
      for (let tries = 0; tries < 12; tries++) {
        let ok = true
        for (let a = 0; a < 6.28; a += 0.3) if (heightAtDir(route(cfg.center, radius, a, _d)) > -0.12) ok = false
        if (ok) break
        radius *= 0.85
      }
      return { mesh, ...cfg, radius, trail: null }
    }
    return [
      mk(assets['unit-ship-large'], { center: OCEAN_DIR, radius: 0.33, speed: 0.11, scale: 2.4, phase: 0, lift: -0.02, spacing: 0.15, stern: 0.55 }),
      mk(assets['ship-small'], { center: OCEAN_DIR, radius: 0.17, speed: -0.16, scale: 0.13, phase: 2, lift: -0.03, spacing: 0.12, stern: 0.4, flip: true }),
      mk(assets['boat-row-small'], { center: POND_DIR, radius: 0.055, speed: 0.22, scale: 0.3, phase: 1, lift: 0.0, spacing: 0.05, stern: 0.2 }),
    ]
  }, [assets])

  useFrame(() => {
    const t = uTime.value
    boats.forEach((b, bi) => {
      const a = b.phase + t * b.speed
      route(b.center, b.radius, a, _d)
      route(b.center, b.radius, a + Math.sign(b.speed) * 0.05, _d2)
      _f.copy(_d2).sub(_d)
      if (b.flip) _f.negate()
      // boats sit on sea level, not on the sea bed
      _f.addScaledVector(_d, -_f.dot(_d)).normalize()
      const x = new THREE.Vector3().crossVectors(_d, _f)
      const m = b.mesh.matrix
      // some rocking
      const up = _d2.copy(_d).addScaledVector(x, Math.sin(t * 1.7 + b.phase) * 0.06).addScaledVector(_f, Math.sin(t * 1.3) * 0.04).normalize()
      const xx = new THREE.Vector3().crossVectors(up, _f).normalize()
      const zz = new THREE.Vector3().crossVectors(xx, up)
      // Kenney ships point along +X or +Z depending on the kit: align model X with travel for the hex ship
      if (b.scale > 1) m.makeBasis(zz, up, xx.negate())
      else m.makeBasis(xx, up, zz)
      m.scale(_s.setScalar(b.scale))
      m.setPosition(_p.copy(_d).multiplyScalar(R + b.lift + Math.sin(t * 1.9 + b.phase) * 0.015))
      b.mesh.matrixWorldNeedsUpdate = true
      // wake trail: stern position history (planet-local, at sea level)
      const back = route(b.center, b.radius, a - Math.sign(b.speed) * (b.stern / (Math.sin(b.radius) * R)), _d2)
      const head = _p.copy(back).multiplyScalar(R)
      if (!b.trail) b.trail = Array.from({ length: WAKE_SEGS + 1 }, () => ({ p: head.clone(), t: -1000 }))
      const tr = b.trail
      if (tr[1].t < -500 || head.distanceTo(tr[1].p) > b.spacing) {
        const last = tr.pop()
        last.p.copy(head)
        last.t = t
        tr.splice(1, 0, last)
      }
      tr[0].p.copy(head)
      tr[0].t = t
      setWake(bi, tr)
    })
  })
  return boats.map((b) => <primitive key={b.mesh.uuid} object={b.mesh} />)
}
function route(center, radius, a, out) {
  const t = new THREE.Vector3(0, 1, 0)
  const e1 = t.sub(_p.copy(center).multiplyScalar(t.dot(center))).normalize()
  const e2 = new THREE.Vector3().crossVectors(center, e1)
  return out.copy(center).multiplyScalar(Math.cos(radius))
    .addScaledVector(e1, Math.sin(radius) * Math.cos(a))
    .addScaledVector(e2, Math.sin(radius) * Math.sin(a))
    .normalize()
}

// ------------------------------------------------------------------ birds
function Birds() {
  const birds = useMemo(() => {
    const wing = new THREE.BufferGeometry()
    wing.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0.09, 0, 0, -0.09, 0.26, 0, -0.04]), 3))
    wing.computeVertexNormals()
    const mat = new THREE.MeshStandardNodeMaterial({ color: '#fdfdfd', side: THREE.DoubleSide, roughness: 0.9 })
    mat.emissiveNode = vec3(0.12, 0.12, 0.16)
    const list = []
    for (let f = 0; f < 3; f++) {
      const axis = new THREE.Vector3(rand(-0.5, 0.5), 1, rand(-0.5, 0.5)).normalize()
      const speed = rand(0.16, 0.24) * (f % 2 ? -1 : 1)
      const alt = R + rand(2.4, 3.3)
      for (let i = 0; i < 5; i++) {
        const g = new THREE.Group()
        const l = new THREE.Mesh(wing, mat)
        const r = new THREE.Mesh(wing, mat)
        r.scale.x = -1
        g.add(l, r)
        g.matrixAutoUpdate = false
        const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1
        list.push({ g, l, r, axis, speed, alt, back: row * 0.035, lateral: i === 0 ? 0 : side * row * 0.3, phase: rand(0, 6), f })
      }
    }
    return list
  }, [])

  const base = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    const t = uTime.value
    for (const b of birds) {
      const a = t * b.speed + b.f * 2.1 - b.back * Math.sign(b.speed)
      base.set(1, 0, 0).addScaledVector(b.axis, -b.axis.x).normalize()
      _d.copy(base).applyAxisAngle(b.axis, a)
      _f.crossVectors(b.axis, _d).multiplyScalar(Math.sign(b.speed))
      _p.copy(_d).multiplyScalar(b.alt + Math.sin(t * 0.8 + b.phase) * 0.12).addScaledVector(b.axis, b.lateral)
      const x = _d2.crossVectors(_d, _f).normalize()
      b.g.matrix.makeBasis(x, _d, _f).setPosition(_p)
      b.g.matrixWorldNeedsUpdate = true
      const flap = Math.sin(t * 9 + b.phase) * 0.7
      b.l.rotation.z = flap
      b.r.rotation.z = -flap
    }
  })
  return birds.map((b) => <primitive key={b.g.uuid} object={b.g} />)
}

// ------------------------------------------------------------------ warm point lights that wake up at night
function NightLights({ village }) {
  const plaza = useRef()
  const fire = useRef()
  const plazaPos = useMemo(() => VILLAGE_DIR.clone().multiplyScalar(R + 1.4), [])
  const firePos = useMemo(
    () => (village.campfire ? village.campfire.clone().multiplyScalar(R + heightAtDir(village.campfire) + 0.9) : new THREE.Vector3()),
    [village],
  )
  useFrame(() => {
    const t = uTime.value
    plaza.current.intensity = nightCPU(VILLAGE_DIR) * 9
    if (village.campfire) fire.current.intensity = (0.03 + nightCPU(village.campfire)) * 4 * (0.85 + 0.15 * Math.sin(t * 11) * Math.sin(t * 7.3))
  })
  return (
    <>
      <pointLight ref={plaza} position={plazaPos} color="#ffb060" distance={9} decay={1.6} intensity={0} />
      <pointLight ref={fire} position={firePos} color="#ff7a30" distance={5} decay={1.8} intensity={0} />
    </>
  )
}

export default function Life({ assets, layout }) {
  return (
    <>
      <Villagers />
      <Smoke village={layout.village} assets={assets} />
      <Sheep village={layout.village} assets={assets} />
      <Fireflies fireflies={layout.fireflies} />
      <Boats assets={assets} />
      <Birds />
      <NightLights village={layout.village} />
    </>
  )
}
