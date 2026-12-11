import * as THREE from 'three/webgpu'
import { useEffect, useRef } from 'react'
import { DESTINATIONS, bodies, focus } from '../world/focus.js'
import { ECL_MATRIX, HERO_ORBIT } from '../world/config.js'
import { useT } from '../i18n.js'

const SIZE = 216
const MAX_R = 940
// inner orbits get a bit more room than a linear scale would give them
const squash = (r) => Math.pow(r / MAX_R, 0.72)
const _v = new THREE.Vector3()
const _inv = new THREE.Matrix4()

/** Rotatable 3D map of the solar system (drag = rotate, wheel = zoom, hover = name, click = travel). */
export default function MiniMap() {
  const ref = useRef()
  const { t } = useT()

  useEffect(() => {
    const cv = ref.current
    const ctx = cv.getContext('2d')
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    cv.width = cv.height = SIZE * dpr
    const view = { yaw: 0.6, pitch: 0.95, zoom: 1, drag: null, moved: 0, mouse: null, hover: null }
    let raf = 0, last = performance.now()

    // heliocentric (ecliptic) → screen
    const project = (x, y, z) => {
      const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw)
      const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch)
      const x1 = x * cy + z * sy, z1 = z * cy - x * sy
      const y2 = y * cp - z1 * sp, z2 = z1 * cp + y * sp
      const k = 3.4 / (3.4 - z2) // perspective
      const s = SIZE * 0.36 * view.zoom * k
      return [SIZE / 2 + x1 * s, SIZE / 2 - y2 * s, z2, k]
    }

    const draw = (now) => {
      raf = requestAnimationFrame(draw)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      if (!view.drag && !view.mouse) view.yaw += dt * 0.12
      if (!bodies.sun) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, SIZE, SIZE)
      _inv.copy(ECL_MATRIX).setPosition(0, 0, 0).transpose()

      const items = []
      for (const d of DESTINATIONS) {
        const b = bodies[d.id]
        if (!b) continue
        let x = 0, y = 0, z = 0, orbit = d.id === 'hero' ? HERO_ORBIT : b.orbit
        if (d.id !== 'sun') {
          _v.copy(b.pos).sub(bodies.sun.pos).applyMatrix4(_inv)
          const r = _v.length()
          if (!(r > 1e-3)) continue // not placed yet
          const rr = d.id === 'blackhole' ? 1.26 : squash(r)
          x = (_v.x / r) * rr; y = (_v.y / r) * rr; z = (_v.z / r) * rr
        }
        items.push({ d, orbit, p: project(x, y, z) })
      }

      // orbits, depth shaded
      ctx.lineWidth = 1
      for (const it of items) {
        if (!it.orbit) continue
        const rr = squash(it.orbit), on = focus.get() === it.d.id
        let prev = project(rr, 0, 0)
        for (let i = 1; i <= 72; i++) {
          const a = (i / 72) * Math.PI * 2
          const p = project(Math.cos(a) * rr, 0, Math.sin(a) * rr)
          ctx.strokeStyle = on ? it.d.color : '#a9c8ff'
          ctx.globalAlpha = (on ? 0.75 : 0.3) * (0.45 + 0.55 * THREE.MathUtils.smoothstep(p[2], -1, 1))
          ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(p[0], p[1]); ctx.stroke()
          prev = p
        }
      }

      // bodies, back to front
      items.sort((a, b) => a.p[2] - b.p[2])
      view.hover = null
      let best = 14
      for (const it of items) {
        const [x, y, , k] = it.p
        const id = it.d.id
        const rad = (id === 'sun' ? 7 : id === 'blackhole' ? 5 : id === 'gas' || id === 'dyson' ? 4.4 : 3.4) * k * Math.sqrt(view.zoom)
        it.rad = rad
        ctx.globalAlpha = 1
        if (id === 'sun') {
          const g = ctx.createRadialGradient(x, y, 0, x, y, rad * 3.2)
          g.addColorStop(0, '#fff6d8'); g.addColorStop(0.3, '#ffc35a'); g.addColorStop(1, 'rgba(255,150,40,0)')
          ctx.fillStyle = g
          ctx.beginPath(); ctx.arc(x, y, rad * 3.2, 0, 7); ctx.fill()
        } else if (id === 'blackhole') {
          ctx.fillStyle = '#05030a'
          ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill()
          ctx.strokeStyle = it.d.color; ctx.lineWidth = 1.6
          ctx.beginPath(); ctx.ellipse(x, y, rad * 1.7, rad * 0.6, -0.4, 0, 7); ctx.stroke()
          ctx.lineWidth = 1
        } else {
          const g = ctx.createRadialGradient(x - rad * 0.35, y - rad * 0.35, 0, x, y, rad)
          g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, it.d.color); g.addColorStop(1, it.d.dark || it.d.color)
          ctx.fillStyle = g
          ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill()
          if (id === 'gas') {
            ctx.strokeStyle = it.d.color; ctx.globalAlpha = 0.8
            ctx.beginPath(); ctx.ellipse(x, y, rad * 1.9, rad * 0.55, -0.3, 0, 7); ctx.stroke()
          }
        }
        if (focus.get() === id) {
          ctx.globalAlpha = 0.9; ctx.strokeStyle = '#ffffff'
          ctx.beginPath(); ctx.arc(x, y, rad + 3.5, 0, 7); ctx.stroke()
        }
        if (view.mouse) {
          const dist = Math.hypot(view.mouse[0] - x, view.mouse[1] - y)
          if (dist < best) { best = dist; view.hover = it }
        }
      }

      // hover label
      cv.style.cursor = view.hover ? 'pointer' : view.drag ? 'grabbing' : 'grab'
      if (view.hover) {
        const { d, p, rad } = view.hover
        const text = `${d.jp} · ${d.label}`
        ctx.globalAlpha = 1
        ctx.font = '600 11px "Zen Maru Gothic", system-ui, sans-serif'
        const w = ctx.measureText(text).width + 14
        const lx = THREE.MathUtils.clamp(p[0] - w / 2, 3, SIZE - w - 3)
        const ly = p[1] - rad - 26 < 3 ? p[1] + rad + 8 : p[1] - rad - 26
        ctx.fillStyle = 'rgba(14,12,34,0.88)'
        ctx.beginPath(); ctx.roundRect(lx, ly, w, 20, 7); ctx.fill()
        ctx.strokeStyle = d.color; ctx.globalAlpha = 0.7; ctx.stroke()
        ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'
        ctx.fillText(text, lx + 7, ly + 10.5)
        ctx.strokeStyle = '#fff'
        ctx.beginPath(); ctx.arc(p[0], p[1], rad + 2, 0, 7); ctx.stroke()
      }
    }
    raf = requestAnimationFrame(draw)

    const pos = (e) => {
      const r = cv.getBoundingClientRect()
      return [((e.clientX - r.left) / r.width) * SIZE, ((e.clientY - r.top) / r.height) * SIZE]
    }
    const down = (e) => {
      cv.setPointerCapture(e.pointerId)
      view.drag = [e.clientX, e.clientY]
      view.moved = 0
    }
    const move = (e) => {
      view.mouse = pos(e)
      if (!view.drag) return
      const dx = e.clientX - view.drag[0], dy = e.clientY - view.drag[1]
      view.moved += Math.abs(dx) + Math.abs(dy)
      view.yaw -= dx * 0.011
      view.pitch = THREE.MathUtils.clamp(view.pitch + dy * 0.011, -1.5, 1.5)
      view.drag = [e.clientX, e.clientY]
    }
    const up = () => {
      if (view.drag && view.moved < 5 && view.hover) focus.set(view.hover.d.id)
      view.drag = null
    }
    const leave = () => { if (!view.drag) view.mouse = null }
    const wheel = (e) => {
      e.preventDefault()
      view.zoom = THREE.MathUtils.clamp(view.zoom * Math.exp(-e.deltaY * 0.0012), 0.6, 2.6)
    }
    cv.addEventListener('pointerdown', down)
    cv.addEventListener('pointermove', move)
    cv.addEventListener('pointerup', up)
    cv.addEventListener('pointerleave', leave)
    cv.addEventListener('wheel', wheel, { passive: false })
    return () => {
      cancelAnimationFrame(raf)
      cv.removeEventListener('pointerdown', down)
      cv.removeEventListener('pointermove', move)
      cv.removeEventListener('pointerup', up)
      cv.removeEventListener('pointerleave', leave)
      cv.removeEventListener('wheel', wheel)
    }
  }, [])

  return (
    <div className="ui-map" title={t('mapTitle')}>
      <canvas ref={ref} style={{ width: SIZE, height: SIZE }} />
      <span>{t('mapLabel')}</span>
    </div>
  )
}
