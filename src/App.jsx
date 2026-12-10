import * as THREE from 'three/webgpu'
import { useCallback, useState } from 'react'
import { Canvas, extend } from '@react-three/fiber'
import Scene from './Scene.jsx'
import { Overlay } from './components/Overlay.jsx'
import { intro } from './world/focus.js'

extend(THREE)

const camParam = new URLSearchParams(location.search).get('cam')
const CAM = camParam ? camParam.split(',').map(Number) : [1.5, 9.5, 33]

export default function App() {
  const [ready, setReady] = useState(false)
  const onReady = useCallback(() => setTimeout(() => {
    setReady(true)
    setTimeout(intro.start, 900) // let the loader fade over the far view first
  }, 600), [])

  return (
    <>
      <Canvas
        shadows
        dpr={[1, 1.5]}
        camera={{ position: CAM, fov: 40, near: 0.5, far: 70000 }}
        gl={async (props) => {
          const renderer = new THREE.WebGPURenderer({ ...props, antialias: true, powerPreference: 'high-performance' })
          await renderer.init()
          renderer.toneMapping = THREE.ACESFilmicToneMapping
          renderer.toneMappingExposure = 1.0
          renderer.shadowMap.type = THREE.PCFSoftShadowMap
          window.__renderer = renderer
          return renderer
        }}
      >
        <Scene onReady={onReady} />
      </Canvas>

      <div className={`loader ${ready ? 'done' : ''}`}>
        <span>小さな惑星…</span>
      </div>
      <Overlay />
    </>
  )
}
