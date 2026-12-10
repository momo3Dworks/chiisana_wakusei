import * as THREE from 'three/webgpu'
import {
  Fn, Loop, If, Break, vec3, vec4, float, mat3, normalize, positionGeometry, cameraPosition, modelWorldMatrix,
  modelWorldMatrixInverse, texture, cubeTexture, uniform, color, length, abs, max, min, mix, clamp, sin, cos, sub,
  mul, step, pow, add, cross, smoothstep, screenCoordinate, interleavedGradientNoise, time, vec2,
  viewportSharedTexture, cameraProjectionMatrix, cameraViewMatrix,
} from 'three/tsl'
import { useMemo } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import { BLACK_HOLE_POS, BLACK_HOLE_SCALE, GALAXY_QUAT } from '../world/config.js'

/*
 * Singularity — ported from https://github.com/MisterPrada/singularity (BlackHole.js)
 * Same gravitational-lens raymarch + accretion disc look, reworked for performance:
 *   · adaptive step: big strides in empty space, fine steps only inside the thin disc slab
 *   · disc noise is only sampled inside the slab (it was 2 texture taps × 128 steps before)
 *   · early exit when the ray leaves the volume, falls into the horizon or saturates
 *   · explicit mip level from screen coverage (stable + cache friendly when far away)
 *   · front faces only, lensing looks up the pre-baked nebula cube instead of a 36MB EXR
 */

// ---- helpers ported from the repo's TSL-utils
const rotateAxis = Fn(([axis_immutable, angle_immutable]) => {
  const angle = float(angle_immutable).toVar()
  const axis = vec3(axis_immutable).toVar()
  const s = float(sin(angle)).toVar()
  const c = float(cos(angle)).toVar()
  const oc = float(sub(1.0, c)).toVar()
  return mat3(
    oc.mul(axis.x).mul(axis.x).add(c),
    oc.mul(axis.x).mul(axis.y).sub(axis.z.mul(s)),
    oc.mul(axis.z).mul(axis.x).add(axis.y.mul(s)),
    oc.mul(axis.x).mul(axis.y).add(axis.z.mul(s)),
    oc.mul(axis.y).mul(axis.y).add(c),
    oc.mul(axis.y).mul(axis.z).sub(axis.x.mul(s)),
    oc.mul(axis.z).mul(axis.x).sub(axis.y.mul(s)),
    oc.mul(axis.y).mul(axis.z).add(axis.x.mul(s)),
    oc.mul(axis.z).mul(axis.z).add(c),
  )
})

const srgbToLinear = Fn(([rgb]) =>
  mix(rgb.div(12.92), pow(add(rgb, 0.055).div(1.055), vec3(2.4)), step(0.04045, rgb)),
)
const linearToSrgb = Fn(([lin]) => {
  const low = lin.mul(12.92)
  const high = pow(lin, vec3(1.0 / 2.4)).mul(1.055).sub(0.055)
  return mix(low, high, step(0.0031308, lin))
})
const vecToFac = (v) => v.r.mul(0.2126).add(v.g.mul(0.7152)).add(v.b.mul(0.0722))

const CatmulRom = Fn(([T, D, C, B, A]) =>
  mul(
    0.5,
    mul(2.0, B)
      .add(A.negate().add(C).mul(T))
      .add(mul(2.0, A).sub(mul(5.0, B)).add(mul(4.0, C)).sub(D).mul(T).mul(T))
      .add(A.negate().add(mul(3.0, B)).sub(mul(3.0, C)).add(D).mul(T).mul(T).mul(T)),
  ),
)

const ColorRamp3_BSpline = Fn(([T, A, B, C]) => {
  const AB = B.w.sub(A.w)
  const BC = C.w.sub(B.w)
  const iAB = T.sub(A.w).div(AB).saturate()
  const iBC = T.sub(B.w).div(BC).saturate()
  const cA = CatmulRom(float(1).sub(iAB), A.xyz, A.xyz, B.xyz, C.xyz)
  const cB = CatmulRom(iAB.sub(iBC), A.xyz, B.xyz, C.xyz, C.xyz)
  const out = vec3(C.xyz).toVar()
  If(T.lessThan(B.w), () => {
    out.assign(cA)
  }).ElseIf(T.lessThan(C.w), () => {
    out.assign(cB)
  })
  return out
})

const smoothRange = Fn(([value, inMin, inMax, outMin, outMax]) => {
  const t = clamp(value.sub(inMin).div(inMax.sub(inMin)), 0.0, 1.0)
  const smoothT = t.mul(t).mul(float(3.0).sub(t.mul(2.0)))
  return mix(outMin, outMax, smoothT)
})

function createBlackHole(noiseTex, envCube) {
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping
  noiseTex.colorSpace = THREE.NoColorSpace
  noiseTex.generateMipmaps = true
  noiseTex.minFilter = THREE.LinearMipmapLinearFilter
  noiseTex.needsUpdate = true

  const U = {
    baseStep: uniform(0.0095), // fine step inside the disc (original: 0.0071)
    power: uniform(0.3),
    originRadius: uniform(0.13),
    width: uniform(0.03),
    rampCol1: uniform(color(0.95, 0.71, 0.44)),
    rampPos1: uniform(0.05),
    rampCol2: uniform(color(0.14, 0.05, 0.03)),
    rampPos2: uniform(0.425),
    rampCol3: uniform(color(0, 0, 0)),
    rampPos3: uniform(1.0),
    rampEmission: uniform(2.0),
    emissionColor: uniform(color(0.14, 0.129, 0.09)),
    lod: uniform(2.0),
    envIntensity: uniform(1.0),
  }
  const MAX_ITER = 72

  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.FrontSide, fog: false })

  mat.colorNode = Fn(() => {
    const toShader = (v) => v.mul(vec3(1, 1, -1)).xzy // repo convention: disc lies in shader XY plane

    // ray in object space (works for any position / rotation / uniform scale)
    const camObj = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz
    const dirObj = normalize(positionGeometry.sub(camObj))
    const rayDir = toShader(dirObj).toVar()
    const rayPos = toShader(positionGeometry).toVar()

    // impact parameter → soft edge so the lens blends into the real sky
    const impact = length(cross(rayPos, rayDir))

    const w = U.width
    const jitter = interleavedGradientNoise(screenCoordinate.xy)
    rayPos.addAssign(rayDir.mul(jitter.mul(U.baseStep).mul(2)))

    const colorAcc = vec3(0).toVar()
    const alphaAcc = float(0).toVar()

    Loop(MAX_ITER, () => {
      const rLen = length(rayPos)
      If(rLen.greaterThan(1.04).or(alphaAcc.greaterThan(0.985)), () => {
        Break()
      })

      // adaptive step: never jump over the disc slab (|z| < 2w), stay careful near the photon sphere
      const zAbs0 = abs(rayPos.z)
      const cap = mix(U.baseStep.mul(1.3), float(0.055), smoothstep(0.22, 0.75, rLen))
      const safe = zAbs0.sub(w.mul(2.0)).div(abs(rayDir.z).add(0.002)).mul(0.45)
      const s = clamp(safe, U.baseStep, cap)

      // gravitational steering (same integrator as the original, scaled by the local step)
      const steerMag = s.mul(U.power).div(rLen.mul(rLen))
      const range = clamp(rLen.sub(1.0).div(-0.5), 0.0, 1.0)
      const steeredDir = normalize(rayDir.sub(normalize(rayPos).mul(steerMag.mul(range))))

      const advance = rayDir.mul(s)
      rayPos.addAssign(advance)

      const rNow = length(rayPos)
      const zAbs = abs(rayPos.z)
      const insideCore = rNow.lessThan(U.originRadius)

      If(insideCore, () => {
        // event horizon: pure black, fully opaque
        colorAcc.assign(mix(colorAcc, vec3(0), alphaAcc.oneMinus()))
        alphaAcc.assign(1.0)
      }).ElseIf(zAbs.lessThan(w.mul(2.0)), () => {
        const xyLen = length(rayPos.xy)
        const rotPhase = xyLen.mul(4.27).sub(time.mul(0.1))
        const uvRot = rayPos.mul(rotateAxis(vec3(0, 0, 1), rotPhase))
        const uv = uvRot.mul(2)

        const noiseDeep = texture(noiseTex, uv.xy).level(U.lod).rgb

        // three stacked parabolic bands across the disc thickness
        const bandEnds = vec3(w.negate(), 0.0, w)
        const dz = sub(bandEnds, vec3(rayPos.z))
        const zBand = max(w.sub(dz.mul(dz).div(w)).div(w), 0.0)

        const noiseAmpLen = length(noiseDeep.mul(zBand))
        const noiseNormalLen = length(texture(noiseTex, uv.xy.mul(1.002)).level(U.lod).rgb.mul(zBand))

        const rampInput = xyLen.add(noiseAmpLen.sub(0.78).mul(1.5)).add(noiseAmpLen.sub(noiseNormalLen).mul(19.75))
        const baseCol = ColorRamp3_BSpline(
          rampInput,
          vec4(U.rampCol1, U.rampPos1),
          vec4(U.rampCol2, U.rampPos2),
          vec4(U.rampCol3, U.rampPos3),
        )
        const shadedCol = baseCol.mul(U.rampEmission).add(U.emissionColor)

        const aPre = zAbs.add(noiseAmpLen.sub(0.75).mul(-0.6))
        const aRadial = smoothRange(xyLen, float(1.0), float(0.0), float(0.0), float(1.0))
        const aBand = smoothRange(aPre, w, float(0), float(0), aRadial)
        // compensate opacity for the slightly larger step than the original
        const alphaLocal = float(1).sub(pow(float(1).sub(aBand).max(0), U.baseStep.div(0.0071)))

        const weight = alphaAcc.oneMinus().mul(alphaLocal)
        colorAcc.assign(mix(colorAcc, shadedCol, weight))
        alphaAcc.assign(mix(alphaAcc, 1.0, alphaLocal))
      })

      rayPos.addAssign(advance)
      rayDir.assign(steeredDir)
    })

    // lensed background from the baked nebula/star cube
    const dirObjOut = rayDir.mul(vec3(1, -1, 1)).xzy
    const dirWorld = normalize(modelWorldMatrix.mul(vec4(dirObjOut, 0)).xyz)
    // Lens the real surroundings: project the bent ray back to the screen and sample what was already
    // rendered there (galaxy stars, planets, sun…). The baked sky is only a fallback off-screen.
    const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(dirWorld, 0)))
    const ndc = clip.xy.div(max(clip.w, 0.0001))
    const suv = vec2(ndc.x.mul(0.5).add(0.5), ndc.y.mul(-0.5).add(0.5))
    const m = max(abs(ndc.x), abs(ndc.y))
    const onScreen = step(0.0001, clip.w).mul(smoothstep(1.0, 0.85, m))
    const sceneLin = viewportSharedTexture(clamp(suv, 0.001, 0.999)).rgb
    const envLin = mix(cubeTexture(envCube, dirWorld).level(0).rgb.mul(U.envIntensity), sceneLin, onScreen)
    const env = linearToSrgb(max(envLin, vec3(0)))

    const finalRGB = srgbToLinear(mix(colorAcc, env, alphaAcc.oneMinus()))
    const edge = smoothstep(0.995, 0.82, impact)
    return vec4(finalRGB, max(alphaAcc, edge))
  })()

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat)
  mesh.position.copy(BLACK_HOLE_POS)
  mesh.scale.setScalar(BLACK_HOLE_SCALE)
  mesh.quaternion.copy(GALAXY_QUAT) // accretion disc lies in the galactic plane
  mesh.renderOrder = 1100
  mesh.frustumCulled = false
  return { mesh, U }
}

export default function BlackHole({ envCube }) {
  const noiseTex = useLoader(THREE.TextureLoader, '/textures/noise_deep.png')
  const { mesh, U } = useMemo(() => createBlackHole(noiseTex, envCube), [noiseTex, envCube])

  useFrame(({ camera, size, gl }) => {
    // texels per pixel → mip level (uv = pos*2 → 2048 texels per object unit)
    const dist = camera.position.distanceTo(mesh.position)
    const px = size.height * gl.getPixelRatio()
    const unitsPerPixel = (dist * 2 * Math.tan((camera.fov * Math.PI) / 360)) / px / BLACK_HOLE_SCALE
    U.lod.value = Math.max(0, Math.log2(2048 * unitsPerPixel) - 0.5)
  })

  return <primitive object={mesh} />
}
