import { useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import type { Mesh, WebGLRenderer } from 'three'
import { TEST_CUBE_COLOR, testState } from './testHook'

function SpinningCube() {
  const ref = useRef<Mesh>(null)
  useFrame((_state, delta) => {
    if (ref.current) ref.current.rotation.y += delta * 0.5
    testState().frames += 1
  })
  return (
    <mesh ref={ref}>
      <boxGeometry args={[1.4, 1.4, 1.4]} />
      {/* Unlit and not tone-mapped so the rendered pixel colour is exactly checkable by the E2E test. */}
      <meshBasicMaterial color={TEST_CUBE_COLOR} toneMapped={false} />
    </mesh>
  )
}

function captureContextInfo(gl: WebGLRenderer) {
  const s = testState()
  s.canvasMounted = true
  s.webgl2 = gl.capabilities.isWebGL2
  const ctx = gl.getContext()
  const dbg = ctx.getExtension('WEBGL_debug_renderer_info')
  s.rendererString = dbg ? String(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(ctx.getParameter(ctx.RENDERER))
  s.vendorString = dbg ? String(ctx.getParameter(dbg.UNMASKED_VENDOR_WEBGL)) : String(ctx.getParameter(ctx.VENDOR))
}

/** Minimal R3F canvas + test object. NOT the agricultural scene. */
export function ToolchainScene() {
  return (
    <div data-testid="scene-host" style={{ width: '100%', height: '100%' }}>
      <Canvas
        camera={{ position: [0, 0, 4], fov: 50 }}
        // preserveDrawingBuffer lets the E2E test read back pixels to prove a frame was really drawn.
        gl={{ preserveDrawingBuffer: true, antialias: false }}
        onCreated={({ gl }) => captureContextInfo(gl)}
      >
        <color attach="background" args={['#101820']} />
        <SpinningCube />
        <OrbitControls enablePan={false} />
      </Canvas>
    </div>
  )
}
