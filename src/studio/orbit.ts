import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { bindReleaseInertia } from './release-inertia'

// Only the device turns. The second camera tracks gestures and supplies a smaller,
// damped rotation for the background ribbons while the floor stays level.
export function bindOrbit(
  canvas: HTMLCanvasElement,
  camera: T.PerspectiveCamera,
  model: T.Group,
  shadow: T.Mesh,
  bodySize: T.Vector3,
  waveMatrix: T.Matrix4,
  motion: MediaQueryList,
  onChange: () => void,
) {
  const homeDistance = camera.position.z
  // Use OrbitControls for gesture input; the studio camera never orbits the floor.
  const gestureCamera = camera.clone()
  const controls = new OrbitControls(gestureCamera, canvas)
  // Apply the full pointer delta on each move. The waves handle their own easing below.
  controls.enableDamping = false
  controls.minDistance = 8
  controls.maxDistance = 40
  controls.update()
  const inertia = bindReleaseInertia(controls, gestureCamera, canvas, motion)
  const lastTarget = new T.Vector3(),
    panDelta = new T.Vector3()
  const footprint = new T.Matrix4()
  controls.addEventListener('change', () => {
    model.quaternion.copy(gestureCamera.quaternion).invert()
    panDelta.subVectors(controls.target, lastTarget).applyQuaternion(model.quaternion)
    lastTarget.copy(controls.target)
    camera.position.x += panDelta.x
    camera.position.y += panDelta.y
    camera.position.z = controls.getDistance()
    // Project the casing's three dimensions onto the two ground axes.
    const sx = Math.max(bodySize.x, 0.1)
    const sy = Math.max(bodySize.y, 0.1)
    const sz = Math.max(bodySize.z, 0.1)
    const m = footprint.makeRotationFromQuaternion(model.quaternion).elements
    shadow.scale.set(
      Math.hypot(sx * m[0], sy * m[4], sz * m[8]) / sx,
      Math.hypot(sx * 0.5 * m[2], sy * 0.48 * m[6], sz * 1.55 * m[10]) / (sz * 1.55),
      1,
    )
    model.updateMatrixWorld(true)
    camera.updateMatrixWorld()
    onChange()
  })
  const orbit = new T.Euler(0, 0, 0, 'YXZ')
  const followAngles = new T.Euler(0, 0, 0, 'YXZ')
  const targetRotation = new T.Quaternion(),
    waveRotation = new T.Quaternion()
  let lastYaw = 0,
    continuousYaw = 0
  const resetOffset = new T.Spherical()
  let resetView: ((now: number) => void) | undefined
  document.getElementById('reset-view')!.onclick = () => {
    if (resetView) return
    inertia.stop()
    const start = performance.now(),
      distance = controls.getDistance()
    const yaw = controls.getAzimuthalAngle(),
      polar = controls.getPolarAngle()
    const target = controls.target.clone(),
      framing = camera.position.clone()
    const waveYaw = continuousYaw
    controls.enabled = false
    resetView = (now) => {
      const t = motion.matches ? 1 : T.MathUtils.clamp((now - start) / 750, 0, 1)
      const remaining = 1 - T.MathUtils.smootherstep(t, 0, 1)
      controls.target.copy(target).multiplyScalar(remaining)
      resetOffset.set(
        T.MathUtils.lerp(homeDistance, distance, remaining),
        T.MathUtils.lerp(Math.PI / 2, polar, remaining),
        yaw * remaining,
      )
      gestureCamera.position.setFromSpherical(resetOffset).add(controls.target)
      controls.update()
      camera.position.set(framing.x * remaining, framing.y * remaining, resetOffset.radius)
      lastTarget.copy(controls.target)
      continuousYaw = waveYaw * remaining
      lastYaw = controls.getAzimuthalAngle()
      onChange()
      if (t === 1) {
        controls.enabled = true
        resetView = undefined
      }
    }
    resetView(start)
  }
  function update(now: number, elapsed: number) {
    if (resetView) resetView(now)
    else inertia.update(elapsed)
    orbit.setFromQuaternion(gestureCamera.quaternion, 'YXZ')
    // Unwrap the azimuth so a drag across the rear view never flips the wave.
    const delta = orbit.y - lastYaw
    continuousYaw += Math.atan2(Math.sin(delta), Math.cos(delta))
    lastYaw = orbit.y
    followAngles.set(orbit.x * 0.32, 0.6 * Math.tanh(continuousYaw * 0.55), orbit.z * 0.32, 'YXZ')
    targetRotation.setFromEuler(followAngles).invert()
    waveRotation.slerp(targetRotation, motion.matches ? 1 : 1 - Math.exp(-elapsed / 0.44))
    waveMatrix.makeRotationFromQuaternion(waveRotation)
  }
  return {
    gestureCamera,
    update,
    stop: () => {
      inertia.stop()
      resetView = undefined
      controls.enabled = true
    },
  }
}
