import * as THREE from 'three/webgpu'
import {
  Fn, Loop, If, Break, vec3, vec4, float, normalize, positionWorld, cameraPosition, texture3D, length, dot, max, min,
  exp, sqrt, smoothstep, select, mix, clamp, sin, cos, screenCoordinate, screenUV, interleavedGradientNoise, uniform,
  viewportDepthTexture, perspectiveDepthToViewZ, cameraNear, cameraFar, cameraViewMatrix, fract,
} from 'three/tsl'
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { R } from '../world/config.js'
import { uTime, uSunDir, uSunLocal, getNoiseVolume } from '../tsl/common.js'

// Cloud layer shell (world units from the planet centre)
const R_IN = R + 2.3
const R_OUT = R + 3.25
const DRIFT = 0.012 // rad / s relative to the ground

export const uCloudWorld = uniform(0) // rotation of the cloud field in world space
const uFrame = uniform(0)

const rotY = (p, a) => {
  const c = cos(a), s = sin(a)
  return vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s)))
}

// Puffy, well separated cumulus: low-frequency coverage eroded by a detail octave.
const coverage = (q) => {
  const noise = getNoiseVolume()
  const a = texture3D(noise, q.mul(0.068).add(vec3(0.13, 0.37, 0.71))).level(0)
  const b = texture3D(noise, q.mul(0.27).add(vec3(0.5, 0.1, 0.3))).level(0)
  return a.r.mul(0.7).add(b.g.mul(0.3))
}
const THRESH = 0.6
const density = (q) => {
  const r = length(q)
  const hProf = smoothstep(R_IN, R_IN + 0.22, r).mul(smoothstep(R_OUT, R_OUT - 0.55, r))
  return clamp(coverage(q).sub(THRESH).mul(11), 0, 1).mul(hProf)
}

/** Soft cloud shadow for a planet-local surface position (used by terrain + water). */
export const cloudShadow = (P) => {
  const L = uSunLocal
  const b = dot(P, L)
  const rm = (R_IN + R_OUT) / 2
  const s = b.negate().add(sqrt(max(b.mul(b).sub(dot(P, P).sub(rm * rm)), 0)))
  const q = rotY(P.add(L.mul(s)), uTime.mul(-DRIFT))
  const d = clamp(coverage(q).sub(THRESH).mul(9), 0, 1)
  return float(1).sub(d.mul(0.5).mul(smoothstep(-0.05, 0.2, dot(normalize(P), L))))
}

function createClouds() {
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.FrontSide, fog: false })
  const STEPS = 18

  mat.colorNode = Fn(() => {
    const ro = cameraPosition
    const rd = normalize(positionWorld.sub(cameraPosition))
    const b = dot(ro, rd)
    const r2 = dot(ro, ro)
    const sqO = sqrt(max(b.mul(b).sub(r2.sub(R_OUT * R_OUT)), 0))
    const tNear = max(b.negate().sub(sqO), 0)
    const tOut = b.negate().add(sqO)
    // stop at the cloud base when the ray dives towards the ground…
    const dI = b.mul(b).sub(r2.sub(R_IN * R_IN))
    const tFar0 = select(dI.greaterThan(0), min(tOut, b.negate().sub(sqrt(max(dI, 0)))), tOut)
    // …and at whatever opaque geometry is in front (mountain tops, moons, birds)
    const viewZ = perspectiveDepthToViewZ(viewportDepthTexture(screenUV).r, cameraNear, cameraFar)
    const sceneT = viewZ.div(cameraViewMatrix.mul(vec4(rd, 0)).z)
    const tFar = min(tFar0, sceneT)
    const dt = max(tFar.sub(tNear), 0).div(STEPS)
    const jitter = fract(interleavedGradientNoise(screenCoordinate.xy).add(uFrame.mul(0.61803)))

    const C = vec3(0).toVar()
    const T = float(1).toVar()
    const sunCol = vec3(1.0, 0.95, 0.86).mul(1.25)

    Loop(STEPS, ({ i }) => {
      const p = ro.add(rd.mul(tNear.add(dt.mul(float(i).add(jitter)))))
      const q = rotY(p, uCloudWorld.negate())
      const d = density(q)
      If(d.greaterThan(0.01), () => {
        // light march towards the sun (self shadowing → dense, sculpted look)
        const Lq = rotY(uSunDir, uCloudWorld.negate())
        const od = density(q.add(Lq.mul(0.3))).mul(0.55).add(density(q.add(Lq.mul(0.9))).mul(0.65))
        const n = normalize(p)
        const ndl = dot(n, uSunDir)
        // planet shadow + warm light near the terminator
        const day = smoothstep(-0.28, 0.12, ndl)
        const tint = mix(vec3(1.0, 0.42, 0.18), vec3(1, 1, 1), smoothstep(-0.1, 0.4, ndl))
        const beer = exp(od.mul(-3.4))
        const powder = float(1).sub(exp(d.mul(-2.5))).mul(0.5).add(0.5)
        const direct = sunCol.mul(tint).mul(beer).mul(powder).mul(day)
        const ambient = mix(vec3(0.035, 0.04, 0.09), vec3(0.3, 0.36, 0.52), day)
        const a = float(1).sub(exp(d.mul(dt).mul(-7.5)))
        C.addAssign(T.mul(a).mul(direct.add(ambient)))
        T.mulAssign(float(1).sub(a))
        If(T.lessThan(0.02), () => {
          Break()
        })
      })
    })
    const alpha = float(1).sub(T)
    return vec4(C.div(max(alpha, 0.0001)), alpha)
  })()

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(R_OUT, 64, 48), mat)
  mesh.renderOrder = 40
  return mesh
}

/** Raymarched volumetric cumulus layer around the hero planet. `planet` = the spinning planet group. */
export default function Clouds({ planet }) {
  const mesh = useMemo(createClouds, [])
  useFrame(() => {
    uFrame.value = (uFrame.value + 1) % 64
    uCloudWorld.value = (planet.current?.rotation.y ?? 0) + uTime.value * DRIFT
  })
  return <primitive object={mesh} />
}
