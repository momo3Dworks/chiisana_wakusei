import * as THREE from 'three/webgpu'
import {
  Fn, Loop, vec3, vec4, float, normalize, positionWorld, cameraPosition, length, dot, max, min, exp, sqrt,
  smoothstep, select, screenCoordinate, interleavedGradientNoise,
} from 'three/tsl'
import { useMemo } from 'react'
import { R, ATMO_R } from '../world/config.js'
import { uSunDir } from '../tsl/common.js'

// Single-scattering raymarched atmosphere (Rayleigh + Mie) with planet shadow,
// so the terminator, sunsets on the limb and the night side come for free.
function createAtmosphere() {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    fog: false,
  })

  const VIEW_STEPS = 10
  const LIGHT_STEPS = 4
  const Rp = R * 0.992
  const HR = 0.55 // rayleigh scale height
  const HM = 0.3
  const betaR = vec3(0.16, 0.42, 1.0).mul(0.2)
  const betaM = float(0.03)

  mat.colorNode = Fn(() => {
    const ro = cameraPosition
    const rd = normalize(positionWorld.sub(cameraPosition))
    const b = dot(ro, rd)
    const r2 = dot(ro, ro)
    const sq = sqrt(max(b.mul(b).sub(r2.sub(ATMO_R * ATMO_R)), 0))
    const tNear = max(b.negate().sub(sq), 0)
    const tAtmoFar = b.negate().add(sq)
    const dP = b.mul(b).sub(r2.sub(Rp * Rp))
    const tFar = select(dP.greaterThan(0), min(tAtmoFar, b.negate().sub(sqrt(max(dP, 0)))), tAtmoFar)
    const dt = max(tFar.sub(tNear), 0).div(VIEW_STEPS)
    const jitter = interleavedGradientNoise(screenCoordinate.xy)

    const odR = float(0).toVar()
    const odM = float(0).toVar()
    const sumR = vec3(0).toVar()
    const sumM = vec3(0).toVar()

    Loop(VIEW_STEPS, ({ i }) => {
      const p = ro.add(rd.mul(tNear.add(dt.mul(float(i).add(jitter)))))
      const h = max(length(p).sub(R), 0)
      const dR = exp(h.div(-HR)).mul(dt)
      const dM = exp(h.div(-HM)).mul(dt)
      odR.addAssign(dR)
      odM.addAssign(dM)

      // light ray: optical depth to the edge of the atmosphere
      const pb = dot(p, uSunDir)
      const tL = pb.negate().add(sqrt(max(pb.mul(pb).sub(dot(p, p).sub(ATMO_R * ATMO_R)), 0)))
      const dl = tL.div(LIGHT_STEPS)
      let lR = float(0), lM = float(0)
      for (let j = 0; j < LIGHT_STEPS; j++) {
        const hl = max(length(p.add(uSunDir.mul(dl.mul(j + 0.5)))).sub(R), 0)
        lR = lR.add(exp(hl.div(-HR)))
        lM = lM.add(exp(hl.div(-HM)))
      }
      lR = lR.mul(dl)
      lM = lM.mul(dl)

      // soft planet shadow
      const closest = length(p.sub(uSunDir.mul(pb)))
      const lit = select(pb.greaterThan(0), float(1), smoothstep(Rp * 0.96, Rp * 1.05, closest))

      const tau = betaR.mul(odR.add(lR)).add(betaM.mul(1.1).mul(odM.add(lM)))
      const att = exp(tau.negate()).mul(lit)
      sumR.addAssign(att.mul(dR))
      sumM.addAssign(att.mul(dM))
    })

    const mu = dot(rd, uSunDir)
    const phaseR = mu.mul(mu).add(1).mul(3 / (16 * Math.PI))
    const g = 0.76
    const phaseM = float((3 * (1 - g * g)) / (8 * Math.PI * (2 + g * g)))
      .mul(mu.mul(mu).add(1))
      .div(float(1 + g * g).sub(mu.mul(2 * g)).pow(1.5))

    const scatter = sumR.mul(betaR).mul(phaseR).add(sumM.mul(betaM).mul(phaseM)).mul(9)
    return vec4(scatter, 1)
  })()

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(ATMO_R, 64, 48), mat)
  mesh.renderOrder = 50
  return mesh
}

export default function Atmosphere() {
  const mesh = useMemo(createAtmosphere, [])
  return <primitive object={mesh} />
}
