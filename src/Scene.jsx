import * as THREE from 'three/webgpu'
import { Suspense, use, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { SUN_DIR, SUN_POS, SUN_COLOR, BLACK_HOLE_POS, PLANET_SPIN, updateSolar } from './world/config.js'
import { loadAssets } from './world/assets.js'
import { buildLayout } from './world/layout.js'
import { uTime, uSunLocal, uSunDir, uSunPos } from './tsl/common.js'
import Sky from './components/Sky.jsx'
import Atmosphere from './components/Atmosphere.jsx'
import BlackHole from './components/BlackHole.jsx'
import Galaxy from './components/Galaxy.jsx'
import Planet from './components/Planet.jsx'
import Props from './components/Props.jsx'
import Life from './components/Life.jsx'
import Clouds from './components/Clouds.jsx'
import SolarSystem from './components/SolarSystem.jsx'
import Post from './components/Post.jsx'
import CameraRig from './components/CameraRig.jsx'
import { registerBody } from './world/focus.js'

registerBody('hero', 10, { view: 34.5, min: 15.5, max: 110 })

const _q = new THREE.Quaternion()
const params = new URLSearchParams(location.search)
const T0 = parseFloat(params.get('t') || '0') // debug: start time offset in seconds
uTime.value = T0

function World({ onReady }) {
  const assets = use(loadAssets())
  const layout = useMemo(() => buildLayout(assets), [assets])
  const planet = useRef()

  useEffect(() => {
    planet.current.rotation.y = T0 * PLANET_SPIN
    onReady?.()
  }, [onReady])

  useFrame((_, dt) => {
    const d = Math.min(dt, 0.05)
    planet.current.rotation.y += d * PLANET_SPIN
    // sun direction in planet-local space drives night lights, fireflies, windows…
    _q.copy(planet.current.quaternion).invert()
    uSunLocal.value.copy(SUN_DIR).applyQuaternion(_q)
  }, -1)

  return (
    <>
    <Clouds planet={planet} />
    <group ref={planet}>
      <Planet />
      <Props assets={assets} layout={layout} />
      <Life assets={assets} layout={layout} />
    </group>
    </>
  )
}

function Systems() {
  const assets = use(loadAssets())
  return <SolarSystem assets={assets} />
}

function Lights() {
  const sun = useRef()
  const { scene } = useThree()
  useEffect(() => {
    const l = sun.current
    l.target.position.set(0, 0, 0)
    scene.add(l.target)
    const c = l.shadow.camera
    c.left = c.bottom = -14.5
    c.right = c.top = 14.5
    c.near = 30
    c.far = 90
    c.updateProjectionMatrix()
    return () => scene.remove(l.target)
  }, [scene])
  // global clock + heliocentric motion (runs before everything else each frame)
  useFrame((_, dt) => {
    uTime.value += Math.min(dt, 0.05)
    updateSolar(uTime.value)
    uSunDir.value.copy(SUN_DIR)
    uSunPos.value.copy(SUN_POS)
    sun.current.position.copy(SUN_DIR).multiplyScalar(60)
  }, -3)
  const bhDir = useMemo(() => BLACK_HOLE_POS.clone().normalize().multiplyScalar(50), [])
  return (
    <>
      <directionalLight
        ref={sun}
        color={SUN_COLOR}
        intensity={3.4}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.04}
        shadow-radius={3}
      />
      {/* warm rim light from the accretion disc */}
      <directionalLight position={bhDir} color="#ff8a3c" intensity={0.9} />
    </>
  )
}

export default function Scene({ onReady }) {
  const [envCube, setEnvCube] = useState(null)
  return (
    <>
      <Lights />
      <Sky onBaked={setEnvCube} />
      <Galaxy />
      <Suspense fallback={null}>
        <World onReady={onReady} />
        {envCube && <BlackHole envCube={envCube} />}
      </Suspense>
      <Atmosphere />
      <Suspense fallback={null}>
        <Systems />
      </Suspense>
      <OrbitControls
        makeDefault
        enablePan={false}
        enableDamping
        dampingFactor={0.06}
        rotateSpeed={0.55}
        zoomSpeed={0.7}
        autoRotate
        autoRotateSpeed={0.12}
      />
      <CameraRig />
      <Post />
    </>
  )
}
