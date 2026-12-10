import * as THREE from 'three/webgpu'
import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { bodies, focus, intro } from '../world/focus.js'
import { BLACK_HOLE_POS, GALAXY_QUAT } from '../world/config.js'

// ---- intro: from far outside the galaxy, down into the arm where the solar system lives
const INTRO_TIME = 13
const smooth = (x) => x * x * x * (x * (x * 6 - 15) + 10)
const _n = new THREE.Vector3(0, 1, 0).applyQuaternion(GALAXY_QUAT)
const _toUs = BLACK_HOLE_POS.clone().negate().normalize()
const _side = new THREE.Vector3().crossVectors(_n, _toUs)
const START = BLACK_HOLE_POS.clone().addScaledVector(_n, 20000).addScaledVector(_toUs, 26000).addScaledVector(_side, 9000)
const _dir = new THREE.Vector3(), _look = new THREE.Vector3(), _zero = new THREE.Vector3()

const _t = new THREE.Vector3()
const _o = new THREE.Vector3()
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)

/** Keeps the orbit camera locked onto the focused body (they all move) and flies between bodies. */
export default function CameraRig() {
  const { camera, controls } = useThree()
  const s = useRef({ id: null, k: 1, from: new THREE.Vector3(), d0: 30, d1: 30, dur: 3, ik: 0, end: null })

  useEffect(() => focus.subscribe(() => (s.current.pending = true)), [])

  useFrame((_, dt) => {
    if (!controls) return
    const st = s.current
    if (intro.get() !== 'done') {
      if (!st.end) st.end = camera.position.clone() // the normal home view
      if (intro.freeze !== null) st.ik = intro.freeze
      else if (intro.get() === 'playing') st.ik = Math.min(1, st.ik + (dt * (intro.fast ? 7 : 1)) / INTRO_TIME)
      const e = smooth(st.ik)
      // constant "zoom speed": distance shrinks geometrically, so every scale of the universe gets its moment
      const d0 = START.length(), d1 = st.end.length()
      _dir.copy(START).normalize().lerp(_t.copy(st.end).normalize(), e).normalize()
      camera.position.copy(_dir).multiplyScalar(d0 * Math.pow(d1 / d0, e))
      _look.lerpVectors(BLACK_HOLE_POS, _zero, THREE.MathUtils.smoothstep(st.ik, 0.04, 0.62))
      camera.lookAt(_look)
      controls.enabled = false
      if (st.ik >= 1 && intro.freeze === null) {
        controls.target.set(0, 0, 0)
        controls.enabled = true
        controls.update()
        intro.set('done')
      }
      return
    }
    const id = focus.get()
    const body = bodies[id]
    if (!body) return
    if (st.id === null) {
      // first frame: snap (supports ?focus=…)
      st.id = id
      if (id !== 'hero') {
        _o.copy(camera.position).sub(controls.target).setLength(body.view)
        controls.target.copy(body.pos)
        camera.position.copy(body.pos).add(_o)
      }
      st.last = body.pos.clone()
      controls.minDistance = body.min
      controls.maxDistance = body.max
    }
    if (st.pending || st.id !== id) {
      st.pending = false
      st.id = id
      st.k = 0
      st.from.copy(controls.target)
      st.d0 = camera.position.distanceTo(controls.target)
      st.d1 = body.view
      st.dur = THREE.MathUtils.clamp(1.2 + Math.log10(1 + st.from.distanceTo(body.pos) / 60) * 2.6, 2.2, 8)
      controls.minDistance = 0.01
      controls.maxDistance = Infinity
    }
    _o.copy(camera.position).sub(controls.target)
    if (st.k < 1) {
      st.k = Math.min(1, st.k + dt / st.dur)
      const e = ease(st.k)
      _t.lerpVectors(st.from, body.pos, e)
      // pull back a little mid-flight for a nicer arc
      const arc = Math.sin(Math.PI * e) * st.from.distanceTo(body.pos) * 0.06
      _o.setLength(THREE.MathUtils.lerp(st.d0, st.d1, e) + arc)
      if (st.k === 1) {
        controls.minDistance = body.min
        controls.maxDistance = body.max
      }
    } else {
      _t.copy(body.pos) // follow the moving body
    }
    controls.target.copy(_t)
    camera.position.copy(_t).add(_o)
  }, 0)

  return null
}
