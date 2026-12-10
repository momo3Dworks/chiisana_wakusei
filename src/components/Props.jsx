import * as THREE from 'three/webgpu'
import {
  vec3, float, positionLocal, positionGeometry, instanceIndex, sin, cross, normalize, attribute, mix, floor, dot,
} from 'three/tsl'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { VEGETATION } from '../world/layout.js'
import { uTime, nightFactor, hash31 } from '../tsl/common.js'

function createMaterials() {
  const prop = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, flatShading: true })

  // vegetation sways in the wind (per-instance phase, stronger at the top)
  const veg = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, flatShading: true })
  const phase = float(instanceIndex).mul(1.618)
  const bend = positionGeometry.y.mul(positionGeometry.y)
  const tangent = normalize(cross(normalize(positionLocal), vec3(0.31, 0.9, 0.27)))
  veg.positionNode = positionLocal.add(
    tangent.mul(sin(uTime.mul(1.5).add(phase)).mul(0.035).add(sin(uTime.mul(3.7).add(phase.mul(2.3))).mul(0.012))).mul(bend),
  )

  // per-instance tint so the forest is not one flat colour
  const tint = hash31(vec3(float(instanceIndex).mul(0.37), 1.7, 4.2))
  veg.colorNode = attribute('color', 'vec3').mul(mix(vec3(0.85, 0.95, 0.8), vec3(1.15, 1.1, 0.85), tint))

  // emissive bits (windows, lantern bulbs): only glow on the night side, with a little flicker
  const glow = new THREE.MeshBasicNodeMaterial()
  const seed = hash31(floor(positionLocal.mul(3.0)))
  const flicker = sin(uTime.mul(seed.mul(4).add(2)).add(seed.mul(40))).mul(0.12).add(0.88)
  const night = nightFactor(positionLocal)
  glow.colorNode = mix(vec3(0.22, 0.16, 0.12), attribute('color', 'vec3').mul(5.5).mul(flicker), night)
  return { prop, veg, glow }
}

function glowGeometry(village, assets) {
  const parts = []
  const push = (g, m, color) => {
    g = g.index ? g.toNonIndexed() : g.clone()
    g.deleteAttribute('uv')
    g.applyMatrix4(m)
    const c = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < c.length; i += 3) c.set(color, i)
    g.setAttribute('color', new THREE.BufferAttribute(c, 3))
    parts.push(g)
  }
  const warm = [1.0, 0.62, 0.24]
  const lamp = [1.0, 0.78, 0.42]
  const T = new THREE.Matrix4()
  // window panes that came with the house models
  for (const h of village.houses) {
    const w = assets[`${h.name}-win`]
    if (w) push(w, h.m, warm)
  }
  const bulb = new THREE.SphereGeometry(0.085, 10, 8)
  for (const l of village.lanterns) push(bulb, T.makeTranslation(0, 1.33, 0).premultiply(l.m), lamp)
  return mergeGeometries(parts, false)
}

export default function Props({ assets, layout }) {
  const mats = useMemo(createMaterials, [])
  const blades = useRef()

  const meshes = useMemo(() => {
    const list = []
    for (const [name, matrices] of Object.entries(layout.inst)) {
      const geo = assets[name]
      if (!geo) {
        console.warn('missing asset', name)
        continue
      }
      const isVeg = VEGETATION.test(name)
      const mesh = new THREE.InstancedMesh(geo, isVeg ? mats.veg : mats.prop, matrices.length)
      matrices.forEach((m, i) => mesh.setMatrixAt(i, m))
      mesh.instanceMatrix.needsUpdate = true
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.frustumCulled = false
      list.push(mesh)
    }
    return list
  }, [assets, layout, mats])

  const glowGeo = useMemo(() => glowGeometry(layout.village, assets), [layout, assets])

  const millBase = useMemo(() => {
    const m = layout.village.mill.m.clone()
    return m.multiply(new THREE.Matrix4().makeTranslation(assets['mill-pivot']))
  }, [assets, layout])

  const _r = useMemo(() => new THREE.Matrix4(), [])
  useFrame(() => {
    if (blades.current) {
      blades.current.matrix.copy(millBase).multiply(_r.makeRotationX(uTime.value * 0.9))
      blades.current.matrixWorldNeedsUpdate = true
    }
  })

  return (
    <>
      {meshes.map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
      <mesh ref={blades} geometry={assets['mill-blades']} material={mats.prop} matrixAutoUpdate={false} castShadow />
      <mesh geometry={glowGeo} material={mats.glow} />
    </>
  )
}
