import { MathUtils, Spherical, Vector2 } from 'three'
import type { PerspectiveCamera } from 'three'
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js'

/** Track angular motion during direct manipulation, then integrate friction after release. */
export function bindReleaseInertia(
  controls: OrbitControls,
  camera: PerspectiveCamera,
  canvas: HTMLCanvasElement,
  motion: MediaQueryList,
) {
  const speed = new Vector2()
  const previous = new Vector2()
  const offset = new Spherical()
  let tracking = false
  let lastMove = 0

  function stop() {
    tracking = false
    speed.set(0, 0)
  }

  controls.addEventListener('start', () => {
    stop()
    tracking = true
    previous.set(controls.getAzimuthalAngle(), controls.getPolarAngle())
    lastMove = performance.now()
  })
  controls.addEventListener('change', () => {
    if (!tracking) return
    const yaw = controls.getAzimuthalAngle()
    const pitch = controls.getPolarAngle()
    const now = performance.now()
    const dt = Math.max((now - lastMove) / 1000, 0.004)
    // Average recent motion and unwrap yaw so crossing ±π cannot reverse a flick.
    const weight = -Math.expm1(-dt / 0.035)
    const delta = yaw - previous.x
    speed.x = MathUtils.lerp(speed.x, Math.atan2(Math.sin(delta), Math.cos(delta)) / dt, weight)
    speed.y = MathUtils.lerp(speed.y, (pitch - previous.y) / dt, weight)
    previous.set(yaw, pitch)
    lastMove = now
  })
  controls.addEventListener('end', () => {
    tracking = false
    const idle = (performance.now() - lastMove) / 1000
    if (motion.matches || idle >= 0.12) return stop()
    speed.multiplyScalar(Math.exp(-idle / 0.055)).clampLength(0, 5)
  })
  canvas.addEventListener('pointercancel', stop, true)
  window.addEventListener('blur', stop)

  function update(seconds: number) {
    if (tracking || speed.lengthSq() === 0) return
    if (motion.matches || speed.length() < 0.08) return stop()
    // Integrate exponential decay over the frame so travel is consistent across refresh rates.
    const decayTime = 0.16
    const decay = Math.exp(-seconds / decayTime)
    const travel = decayTime * (1 - decay)
    offset.set(
      controls.getDistance(),
      controls.getPolarAngle() + speed.y * travel,
      controls.getAzimuthalAngle() + speed.x * travel,
    )
    offset.phi = MathUtils.clamp(offset.phi, controls.minPolarAngle, controls.maxPolarAngle)
    offset.makeSafe()
    camera.position.setFromSpherical(offset).add(controls.target)
    speed.multiplyScalar(decay)
    controls.update()
  }
  return { stop, update }
}
