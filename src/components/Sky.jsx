import * as THREE from 'three/webgpu'
import {
  Fn, Loop, If, vec3, vec4, float, normalize, positionWorld, cameraPosition, texture3D, uniform, floor, fract,
  length, step, sin, mix, smoothstep, dot, max, pow, exp, screenCoordinate, interleavedGradientNoise,
} from 'three/tsl'
import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { LightProbeGenerator } from 'three/addons/lights/LightProbeGenerator.js'
import { uTime, uSunDir, uSunPos, hash31, hash33, getNoiseVolume } from '../tsl/common.js'
import { SUN_COLOR, BLACK_HOLE_POS } from '../world/config.js'

export const skyState = { envCube: null }
const BAKE_LAYER = 5

const starLayer = Fn(([rd, scale, thresh, size]) => {
  const p = rd.mul(scale)
  const id = floor(p)
  const f = fract(p).sub(0.5)
  const h = hash33(id)
  const d = length(f.sub(h.sub(0.5).mul(0.7)))
  const on = step(thresh, hash31(id.add(7.7)))
  const tw = sin(uTime.mul(h.x.mul(3).add(1)).add(h.y.mul(40))).mul(0.3).add(0.7)
  const b = smoothstep(size, 0, d).pow(2).mul(on).mul(tw).mul(h.z.mul(h.z).mul(3).add(0.25))
  const tint = mix(vec3(0.6, 0.76, 1), vec3(1, 0.8, 0.6), h.y)
  return tint.mul(b)
})

function createSky() {
  const noiseTex = getNoiseVolume()
  const uBake = uniform(0)
  const uFrame = uniform(0)
  const uBH = uniform(BLACK_HOLE_POS.clone().normalize())

  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false })
  mat.toneMapped = true

  mat.colorNode = Fn(() => {
    const ro = cameraPosition
    const rd = normalize(positionWorld.sub(cameraPosition)).toVar()

    // ---- stars
    const stars = starLayer(rd, float(64), float(0.45), float(0.11)).mul(2.6)
      .add(starLayer(rd, float(170), float(0.62), float(0.16)).mul(1.1))

    // ---- raymarched volumetric nebula (exponential steps, 3D noise volume)
    const STEPS = 20
    const tMin = 70, tMax = 900
    const k = Math.log(tMax / tMin)
    // temporal blue-ish noise: the dither pattern changes every frame so the eye integrates it away
    const jitter = fract(interleavedGradientNoise(screenCoordinate.xy).add(uFrame.mul(0.61803)))
    const col = vec3(0).toVar()
    const T = float(1).toVar()
    const drift = vec3(uTime.mul(0.0006), uTime.mul(0.0003), uTime.mul(-0.0004))

    Loop(STEPS, ({ i }) => {
      const f = float(i).add(jitter).div(STEPS)
      const t = exp(f.mul(k)).mul(tMin)
      const dt = t.mul(k / STEPS)
      const p = ro.add(rd.mul(t))
      const r = length(p)
      // clear bubble around the hero planet; the nebula fills the rest of the system
      const shell = smoothstep(110, 320, r)

      const s1 = texture3D(noiseTex, p.mul(0.00155).add(drift)).level(0)
      const big = smoothstep(0.53, 0.74, s1.r)
      const m = big.mul(shell)

      If(m.greaterThan(0.004), () => {
        const s2 = texture3D(noiseTex, p.mul(0.0061).sub(drift.mul(3))).level(0)
        const dens = m.mul(smoothstep(0.3, 0.75, s2.g.mul(0.65).add(s2.b.mul(0.35)))).mul(s2.b.add(0.35))

        // cheap volumetric lighting: one extra tap towards the sun
        const sL = texture3D(noiseTex, p.add(uSunDir.mul(42)).mul(0.00155).add(drift)).level(0)
        const shade = exp(smoothstep(0.53, 0.74, sL.r).mul(-2.2)).mul(1.25).add(0.28)

        const hue = smoothstep(0.38, 0.62, s1.a)
        const c1 = vec3(0.07, 0.2, 0.95) // deep blue
        const c2 = vec3(0.62, 0.16, 0.85) // violet
        const c3 = vec3(0.05, 0.75, 0.85) // teal
        let c = mix(c1, c2, hue)
        c = mix(c, c3, smoothstep(0.5, 0.72, s2.r).mul(0.7))
        // warm glow in the direction of the singularity
        const toBH = max(dot(normalize(p), uBH), 0)
        c = mix(c, vec3(1.0, 0.42, 0.16), pow(toBH, 6).mul(0.5))

        col.addAssign(T.mul(c).mul(shade).mul(dens).mul(dt).mul(0.0042))
        T.mulAssign(exp(dens.mul(dt).mul(-0.0075)))
      })
    })

    // ---- soft halo around the (real, mesh) sun. Hidden while baking the IBL cube.
    const mu = max(dot(rd, normalize(uSunPos.sub(ro))), 0)
    const sun = vec3(SUN_COLOR.r, SUN_COLOR.g * 0.85, SUN_COLOR.b * 0.6)
      .mul(pow(mu, 420).mul(0.45).add(pow(mu, 60).mul(0.07)).add(pow(mu, 8).mul(0.012)))
      .mul(float(1).sub(uBake))

    return vec4(stars.mul(T).add(col).add(sun.mul(T.mul(0.5).add(0.5))), 1)
  })()

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat)
  mesh.scale.setScalar(60000)
  mesh.frustumCulled = false
  mesh.renderOrder = 1000 // after other opaques → early-z kills covered pixels
  mesh.layers.enable(BAKE_LAYER)
  return { mesh, uBake, uFrame }
}

/** Nebula + stars + sun. Also bakes itself into a cube map used for IBL, a light probe and black hole lensing. */
export default function Sky({ onBaked }) {
  const { mesh, uBake, uFrame } = useMemo(createSky, [])
  const { scene, gl } = useThree()
  const baked = useRef(false)
  const probe = useMemo(() => new THREE.LightProbe(undefined, 0), [])

  useFrame(({ camera }) => {
    mesh.position.copy(camera.position)
    uFrame.value = (uFrame.value + 1) % 64
    if (!baked.current) {
      baked.current = true
      const rt = new THREE.CubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
      const cubeCam = new THREE.CubeCamera(1, 130000, rt)
      cubeCam.layers.set(BAKE_LAYER)
      cubeCam.children.forEach((c) => c.layers.set(BAKE_LAYER))
      mesh.position.set(0, 0, 0)
      mesh.updateMatrixWorld()
      uBake.value = 1
      cubeCam.update(gl, scene)
      uBake.value = 0
      mesh.position.copy(camera.position)
      skyState.envCube = rt.texture
      scene.environment = rt.texture
      scene.environmentIntensity = 0.7
      // Light probe (SH) from the same nebula cube → soft coloured ambient.
      Promise.resolve(LightProbeGenerator.fromCubeRenderTarget(gl, rt))
        .then((p) => {
          probe.copy(p)
          probe.intensity = 1.0
        })
        .catch((e) => console.warn('light probe failed', e))
      onBaked?.(rt.texture)
    }
  }, -2)

  return (
    <>
      <primitive object={mesh} />
      <primitive object={probe} />
    </>
  )
}
