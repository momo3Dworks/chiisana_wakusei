import * as THREE from 'three/webgpu'
import {
  pass, Fn, Loop, If, vec2, vec3, vec4, float, uniform, screenUV, screenCoordinate, length, exp, step, pow,
  interleavedGradientNoise, smoothstep,
} from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { SUN_POS, SUN_RADIUS, SUN_COLOR } from '../world/config.js'

const _v = new THREE.Vector3()

/** Render pipeline: scene → bloom → screen-space volumetric light shafts from the sun → vignette. */
export default function Post() {
  const { gl, scene, camera, size } = useThree()

  const { pipeline, U } = useMemo(() => {
    const U = {
      sunUV: uniform(new THREE.Vector2(0.5, 0.5)),
      sunVis: uniform(0),
      aspect: uniform(1),
      sunR: uniform(0.1), // sun radius in screen-uv units (vertical)
    }
    const scenePass = pass(scene, camera)
    const color = scenePass.getTextureNode('output')
    const depth = scenePass.getTextureNode('depth')

    const bloomPass = bloom(color, 0.36, 0.5, 1.0)

    // God rays: march from each pixel towards the sun; sky pixels near the sun contribute light,
    // anything with depth (planet, moons, trees) blocks it → shafts streaming around silhouettes.
    const SAMPLES = 28
    const shafts = Fn(() => {
      const uv = screenUV
      const asp = vec2(U.aspect, 1)
      const delta = U.sunUV.sub(uv)
      const dist = length(delta.mul(asp))
      const acc = float(0).toVar()
      If(U.sunVis.greaterThan(0.001).and(dist.lessThan(1.1)), () => {
        const jitter = interleavedGradientNoise(screenCoordinate.xy)
        Loop(SAMPLES, ({ i }) => {
          const f = float(i).add(jitter).div(SAMPLES)
          const suv = uv.add(delta.mul(f).mul(0.97))
          const sky = step(0.99999, depth.sample(suv).r)
          const sd = length(U.sunUV.sub(suv).mul(asp))
          const glow = smoothstep(U.sunR.mul(1.5), U.sunR.mul(0.7), sd).add(exp(sd.mul(sd).mul(-30)).mul(0.05))
          acc.addAssign(sky.mul(glow).mul(pow(float(0.965), float(i))))
        })
      })
      return acc.div(SAMPLES).mul(U.sunVis).mul(smoothstep(0.85, 0.05, dist))
    })()

    const sunCol = vec3(SUN_COLOR.r, SUN_COLOR.g * 0.9, SUN_COLOR.b * 0.72)
    const vig = smoothstep(1.25, 0.35, length(screenUV.sub(0.5).mul(vec2(1.15, 1.0)).mul(2)))
    const out = color.rgb.add(bloomPass.rgb).add(sunCol.mul(shafts).mul(1.0)).mul(vig.mul(0.45).add(0.55))

    const pipeline = new THREE.RenderPipeline(gl)
    pipeline.outputNode = vec4(out, 1)
    return { pipeline, U }
  }, [gl, scene, camera])

  useEffect(() => () => pipeline.dispose?.(), [pipeline])

  useFrame(() => {
    const sunDist = camera.position.distanceTo(SUN_POS)
    U.sunR.value = Math.atan(SUN_RADIUS / sunDist) / ((camera.fov * Math.PI) / 180)
    _v.copy(SUN_POS).project(camera)
    const inFront = _v.z < 1
    U.sunUV.value.set(_v.x * 0.5 + 0.5, 1 - (_v.y * 0.5 + 0.5))
    const edge = Math.max(Math.abs(_v.x), Math.abs(_v.y))
    const fade = 1 - Math.min(1, Math.max(0, (edge - 1.0) / 0.5))
    U.sunVis.value = inFront ? fade : 0
    U.aspect.value = size.width / size.height
    pipeline.render()
  }, 1)

  return null
}
