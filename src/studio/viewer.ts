import * as T from 'three'
import { makeIwatch } from '../device/iwatch'
import { makeWaves } from '../waves/waves'
import { addFloor } from './floor'
import { makeFloorReflection } from './floor-reflection'
import { lightStudio } from './lighting'
import { bindOrbit } from './orbit'

export function startViewer(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  isDark: () => boolean,
  onReady: () => void,
) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.setClearColor(0, 0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05

  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.1, 180)
  lightStudio(renderer, scene)

  const device = makeIwatch()
  scene.add(device.model)
  device.model.traverse((part) => {
    if (
      part instanceof T.Mesh &&
      part.material instanceof T.MeshStandardMaterial &&
      !part.material.transparent
    ) {
      part.castShadow = true
      part.receiveShadow = true
    }
  })

  const floor = -5.58
  const reflection = makeFloorReflection(device.model)
  reflection.mirror.position.y = floor
  scene.add(reflection.mirror)
  scene.traverse((part) => {
    if (part instanceof T.Light) part.layers.enable(1)
  })

  let revealed = false,
    atlasSettled = false,
    viewportReady = false
  const waves = makeWaves(() => {
    atlasSettled = true
    render()
  })
  scene.add(waves.group)

  const shadow = addFloor(scene, floor, waves.theme)
  camera.position.set(0, 0, 24)

  const homeDistance = camera.position.z
  const homeBounds = new T.Box3().setFromObject(device.model)
  const fallbackSize = new T.Vector3(6.1, 10.4, 1.1)
  const bodySize = homeBounds.isEmpty() ? fallbackSize : homeBounds.getSize(new T.Vector3())
  const frontZ = homeBounds.isEmpty() ? 0.6 : homeBounds.max.z

  let viewDirty = true
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const orbit = bindOrbit(
    canvas,
    camera,
    device.model,
    shadow,
    bodySize,
    waves.rotation.value,
    motion,
    () => {
      renderer.shadowMap.needsUpdate = true
      reflection.invalidate()
      viewDirty = true
    },
  )

  canvas.addEventListener(
    'pointerdown',
    () => {
      canvas.dataset.pointerFocus = ''
    },
    true,
  )
  const clearPointerFocus = () => {
    delete canvas.dataset.pointerFocus
  }
  canvas.addEventListener('blur', clearPointerFocus)
  canvas.addEventListener('keydown', clearPointerFocus)

  const ray = new T.Raycaster(),
    press = new T.Vector2()
  let tap = false
  canvas.addEventListener('pointerdown', (e) => {
    tap = e.isPrimary && e.button === 0
    press.set(e.clientX, e.clientY)
  })
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons && press.distanceToSquared({ x: e.clientX, y: e.clientY }) > 36) tap = false
  })
  canvas.addEventListener('pointercancel', () => {
    tap = false
  })
  canvas.addEventListener('click', (e) => {
    if (!tap || Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) return
    tap = false
    const rect = canvas.getBoundingClientRect()
    const point = new T.Vector2(
      (2 * (e.clientX - rect.left)) / rect.width - 1,
      1 - (2 * (e.clientY - rect.top)) / rect.height,
    )
    ray.setFromCamera(point, camera)
    const hit = ray.intersectObjects(
      device.model.children.filter((part) => part.visible),
      true,
    )[0]
    if (!hit) {
      waves.ripple(point.x, point.y, motion.matches)
      viewDirty = true
    }
  })

  function render() {
    if (document.hidden) return
    shadow.visible = camera.position.y > floor
    renderer.render(scene, camera)
    // An atlas callback can arrive before layout. Reveal only after a correctly sized frame.
    if (viewportReady && atlasSettled && !revealed) {
      revealed = true
      onReady()
    }
  }

  const observer = new ResizeObserver(() => {
    const w = stage.clientWidth,
      h = stage.clientHeight
    if (!w || !h) return
    const aspect = w / h
    const margin = T.MathUtils.clamp(Math.min(w, h) * 0.045, 12, 40)
    const stageRect = stage.getBoundingClientRect()
    const footerTop = document.getElementById('reset-view')!.getBoundingClientRect().top
    // The canvas fills the viewport. Frame the device between the portrait overlays.
    const portrait = h >= w
    const topSpace = portrait
      ? document.querySelector<HTMLElement>('.caption')!.getBoundingClientRect().bottom -
        stageRect.top
      : 0
    const footerSpace = portrait ? stageRect.bottom - footerTop : 0
    const fittedScale = Math.min(
      Math.max(1, w - 2 * margin) / bodySize.x,
      Math.max(1, h - topSpace - footerSpace - 2 * margin) / bodySize.y,
    )
    const scale = fittedScale * 0.855
    const frontDistance = homeDistance - frontZ
    waves.viewportHeight.value = h
    waves.aspect.value = aspect
    camera.aspect = aspect
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(h / (2 * scale * frontDistance)))
    camera.updateProjectionMatrix()
    const { gestureCamera } = orbit
    gestureCamera.aspect = aspect
    gestureCamera.fov = camera.fov
    gestureCamera.updateProjectionMatrix()
    // Supersample fine edges, limiting the extra work on large displays.
    const baseRatio = Math.min(devicePixelRatio, 2)
    const pixelRatio = Math.min(baseRatio * 1.25, Math.sqrt(3_000_000 / (w * h)))
    waves.pixelRatio.value = pixelRatio
    renderer.setDrawingBufferSize(w, h, pixelRatio)
    viewportReady = true
    render()
  })
  observer.observe(stage)

  const waveSpeed = 0.35
  // The slow ribbons need fewer frames than direct manipulation. Track their
  // deadline separately so a pointer move never waits for a background frame.
  const backgroundInterval = 1000 / 30
  let nextBackgroundFrame = 0
  let lastFrame = 0
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true

  function animate(now: number) {
    const elapsed = Math.min((now - lastFrame) / 1000, 0.05)
    lastFrame = now
    orbit.update(now, elapsed)
    const target = isDark() ? 1 : 0
    const fading = waves.theme.value !== target
    const interactive = viewDirty || fading || renderer.shadowMap.needsUpdate
    const backgroundDue = !motion.matches && now + 0.1 >= nextBackgroundFrame
    if (!motion.matches) {
      waves.time.value += elapsed * waveSpeed
      waves.advance(elapsed)
    }
    const step = motion.matches ? 1 : elapsed / 0.8
    waves.theme.value += T.MathUtils.clamp(target - waves.theme.value, -step, step)
    if (interactive || backgroundDue) render()
    if (backgroundDue) {
      nextBackgroundFrame += backgroundInterval
      if (nextBackgroundFrame <= now) nextBackgroundFrame = now + backgroundInterval
    }
    viewDirty = false
  }

  function syncVisibility() {
    lastFrame = performance.now()
    nextBackgroundFrame = lastFrame
    viewDirty = true
    renderer.setAnimationLoop(document.hidden ? null : animate)
  }
  document.addEventListener('visibilitychange', syncVisibility)
  syncVisibility()
}
