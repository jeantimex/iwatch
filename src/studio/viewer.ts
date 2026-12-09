import * as T from 'three'
import {
  bandColors,
  caseFinishes,
  makeIwatch,
  type BandColor,
  type CaseFinish,
  type WatchShape,
} from '../device/iwatch'
import { readPreference, savePreference } from '../preferences'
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
  const environment = lightStudio(renderer, scene)

  const savedCase = readPreference('case')
  const initialCase: CaseFinish =
    savedCase && Object.prototype.hasOwnProperty.call(caseFinishes, savedCase) ? (savedCase as CaseFinish) : 'natural'
  const savedBand = readPreference('band')
  const initialBand: BandColor =
    savedBand && Object.prototype.hasOwnProperty.call(bandColors, savedBand) ? (savedBand as BandColor) : 'orange'

  const device = makeIwatch(initialCase, initialBand, environment)
  scene.add(device.model)

  const caseButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.swatch[data-case]'))
  for (const button of caseButtons) {
    const finish = button.dataset.case as CaseFinish
    button.setAttribute('aria-pressed', String(finish === initialCase))
    button.onclick = () => {
      if (!(finish in caseFinishes)) return
      device.setCaseFinish(finish)
      savePreference('case', finish)
      for (const option of caseButtons)
        option.setAttribute('aria-pressed', String(option === button))
      viewDirty = true
    }
  }

  const bandButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.swatch[data-band]'))
  for (const button of bandButtons) {
    const band = button.dataset.band as BandColor
    button.setAttribute('aria-pressed', String(band === initialBand))
    button.onclick = () => {
      if (!(band in bandColors)) return
      device.setBandColor(band)
      savePreference('band', band)
      for (const option of bandButtons)
        option.setAttribute('aria-pressed', String(option === button))
      viewDirty = true
    }
  }

  const floor = -5.58
  const reflection = makeFloorReflection(device.model)
  reflection.mirror.position.y = floor
  scene.add(reflection.mirror)
  scene.traverse((part) => {
    if (part instanceof T.Light) part.layers.enable(1)
  })

  let revealed = false,
    atlasSettled = false,
    modelReady = false,
    viewportReady = false
  const waves = makeWaves(() => {
    atlasSettled = true
    render()
  })
  scene.add(waves.group)

  const shadow = addFloor(scene, floor, waves.theme)
  camera.position.set(0, 0, 24)

  const homeDistance = camera.position.z
  const bodySize = new T.Vector3(6.1, 10.4, 1.1)
  let frontZ = 0.6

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
  let faceDrag: { id: number; move: (event: PointerEvent) => void } | undefined
  function aimAtPointer(event: MouseEvent) {
    const rect = canvas.getBoundingClientRect()
    ray.setFromCamera(new T.Vector2(
      2 * (event.clientX - rect.left) / rect.width - 1,
      1 - 2 * (event.clientY - rect.top) / rect.height,
    ), camera)
  }

  const crownMeshes = new Set(['obj_34', 'obj_35', 'obj_36', 'obj_37', 'obj_38', 'obj_39', 'obj_40'])
  let crown: Awaited<ReturnType<typeof device.getModel>>['crown'] | undefined
  const caseButtons3D = [
    { cap: 'obj_26', surround: 'obj_27', depth: 0.065, event: 'watch-action' },
    { cap: 'obj_29', surround: 'obj_30', depth: -0.065, event: 'watch-side-button' },
  ].map(spec => ({ ...spec, mesh: undefined as T.Object3D | undefined, travel: 0, completePress: false }))
  let buttonGesture: { id: number; button: typeof caseButtons3D[number] } | undefined
  function turnCrown(pixels: number) {
    crown?.turn(pixels)
    if (device.display.editing) device.display.scrollEditor(pixels)
  }
  let crownGesture: { id: number; downAt: number; startX: number; startY: number; last: number; turned: boolean } | undefined
  canvas.addEventListener('wheel', (e) => {
    aimAtPointer(e)
    const hit = ray.intersectObject(device.model)[0]
    if (!hit || !(crownMeshes.has(hit.object.name) || (device.display.editing && hit.object.name === 'obj_42'))) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (crownGesture && e.deltaY !== 0) crownGesture.turned = true
    turnCrown(e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 505 : 1))
  }, { capture: true, passive: false })
  canvas.addEventListener('pointerdown', (event) => {
    if (faceDrag || crownGesture || buttonGesture) {
      event.stopImmediatePropagation()
      return
    }
    if (!event.isPrimary || event.button !== 0) return
    aimAtPointer(event)
    const hit = ray.intersectObject(device.model)[0]
    const button = hit && caseButtons3D.find(control => control.mesh === hit.object)
    if (button) {
      buttonGesture = { id: event.pointerId, button }
      button.completePress = false
      orbit.stop()
      tap = false
      canvas.setPointerCapture(event.pointerId)
      event.stopImmediatePropagation()
      return
    }
    if (hit && crownMeshes.has(hit.object.name)) {
      crownGesture = {
        id: event.pointerId, downAt: event.timeStamp,
        startX: event.clientX, startY: event.clientY, last: event.clientY, turned: false,
      }
      orbit.stop()
      tap = false
      canvas.setPointerCapture(event.pointerId)
      event.stopImmediatePropagation()
      return
    }
    if (!(hit?.object instanceof T.Mesh) || hit.object.name !== 'obj_42' || !hit.face || !hit.uv) return
    const mesh = hit.object
    const indices = [hit.face.a, hit.face.b, hit.face.c]
    const [a, b, c] = indices.map(i => mesh.localToWorld(mesh.getVertexPosition(i, new T.Vector3())))
    const [ua, ub, uc] = indices.map(i => new T.Vector2().fromBufferAttribute(mesh.geometry.attributes.uv, i))
    // Extend the touched triangle's UV plane so a captured drag can cross the bezel.
    const plane = new T.Plane().setFromCoplanarPoints(a, b, c)
    const startX = event.clientX, startY = event.clientY
    let moved = false
    const last = hit.uv.clone()
    device.display.press(last)
    const point = new T.Vector3()
    const uv = new T.Vector2()
    faceDrag = {
      id: event.pointerId,
      move(e) {
        if (!moved) {
          if (Math.hypot(e.clientX - startX, e.clientY - startY) <= 6) return
          moved = true
          orbit.stop()
        }
        aimAtPointer(e)
        if (!ray.ray.intersectPlane(plane, point)) return
        if (!T.Triangle.getInterpolation(point, a, b, c, ua, ub, uc, uv)) return
        device.display.pan(uv.x - last.x, uv.y - last.y)
        last.copy(uv)
        reflection.invalidate()
        viewDirty = true
      },
    }
    tap = false
    canvas.setPointerCapture(event.pointerId)
    event.stopImmediatePropagation()
  }, true)
  canvas.addEventListener('pointermove', (e) => {
    if (crownGesture?.id === e.pointerId) {
      if (!crownGesture.turned && Math.hypot(e.clientX - crownGesture.startX, e.clientY - crownGesture.startY) > 4) {
        crownGesture.turned = true
      }
      if (crownGesture.turned) {
        turnCrown(2 * (e.clientY - crownGesture.last))
        crownGesture.last = e.clientY
      }
    }
    if (faceDrag?.id === e.pointerId) faceDrag.move(e)
  })
  const endFaceDrag = (e: PointerEvent) => {
    if (e.pointerId === buttonGesture?.id) {
      const { button } = buttonGesture
      buttonGesture = undefined
      aimAtPointer(e)
      const hit = ray.intersectObject(device.model)[0]
      if (e.type === 'pointerup' && hit && (hit.object === button.mesh || hit.object.name === button.surround)) {
        button.completePress = button.travel < 1
        canvas.dispatchEvent(new CustomEvent(button.event, { bubbles: true }))
      }
      return
    }
    if (crownGesture?.id === e.pointerId) {
      const click = e.type === 'pointerup' && !crownGesture.turned &&
        e.timeStamp - crownGesture.downAt <= 300 &&
        Math.hypot(e.clientX - crownGesture.startX, e.clientY - crownGesture.startY) <= 4
      if (click) crown?.click()
      if (click && device.display.editing) {
        device.display.finishEditing()
        reflection.invalidate()
        viewDirty = true
      }
      crownGesture = undefined
    }
    if (faceDrag?.id !== e.pointerId) return
    faceDrag = undefined
    device.display.release(e.type === 'pointerup')
  }
  canvas.addEventListener('pointerup', endFaceDrag)
  canvas.addEventListener('pointercancel', endFaceDrag)
  canvas.addEventListener('lostpointercapture', endFaceDrag)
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
    // An atlas or model callback can arrive before layout. Reveal only after a sized frame.
    if (viewportReady && atlasSettled && modelReady && !revealed) {
      revealed = true
      onReady()
    }
  }

  function updateViewport() {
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
    const frontDistance = Math.max(1, homeDistance - frontZ)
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
  }

  const observer = new ResizeObserver(updateViewport)
  observer.observe(stage)

  const shapeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-shape]'))
  const shapeError = document.getElementById('shape-error')!
  let activeShape: WatchShape | undefined
  let request = 0
  async function selectShape(shape: WatchShape) {
    const current = ++request
    shapeError.hidden = true
    try {
      const [asset] = await Promise.all([device.getModel(), device.display.ready])
      if (current !== request) return
      if (activeShape !== shape) {
        faceDrag = undefined
        crownGesture = undefined
        crown = asset.crown
        buttonGesture = undefined
        for (const button of caseButtons3D) {
          button.completePress = false
          button.mesh = asset.root.getObjectByName(button.cap)
        }
        device.display.release(false)
        asset.setShape(shape, activeShape !== undefined && !motion.matches)
        if (!activeShape) device.model.add(asset.root)
        device.model.updateMatrixWorld(true)
      }
      activeShape = shape
      savePreference('shape', shape)
      for (const button of shapeButtons)
        button.setAttribute('aria-pressed', String(button.dataset.shape === shape))
      device.model.traverse((part) => {
        part.layers.enable(1)
        if (part instanceof T.Mesh) {
          const mats = Array.isArray(part.material) ? part.material : [part.material]
          const opaque = mats.every((m) => !m.transparent)
          if (opaque) {
            part.castShadow = true
            part.receiveShadow = true
          }
        }
      })
      const bounds = asset.bounds
      if (!bounds.isEmpty()) {
        bounds.getSize(bodySize)
        frontZ = bounds.max.z
      }
      renderer.shadowMap.needsUpdate = true
      reflection.invalidate()
      modelReady = true
      viewDirty = true
      updateViewport()
    } catch (error) {
      if (current !== request) return
      console.error('Failed to load iWatch model', error)
      shapeError.textContent = 'Could not load this watch shape. Select it to retry.'
      shapeError.hidden = false
      for (const button of shapeButtons)
        button.setAttribute('aria-pressed', String(button.dataset.shape === activeShape))
      modelReady = true
      viewDirty = true
      render()
    }
  }
  for (const button of shapeButtons)
    button.onclick = () => void selectShape(button.dataset.shape as WatchShape)
  void selectShape(readPreference('shape') === 'round' ? 'round' : 'rectangle')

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
    const shapeChanged = device.updateShape(elapsed, motion.matches)
    const crownChanged = crown?.update(elapsed, motion.matches)
    let buttonChanged = false
    for (const button of caseButtons3D) {
      const target = buttonGesture?.button === button || button.completePress ? 1 : 0
      if (!button.mesh || button.travel === target) continue
      const next = motion.matches ? target : T.MathUtils.damp(button.travel, target, 42, elapsed)
      button.travel = Math.abs(next - target) < 0.02 ? target : next
      if (button.travel === 1) button.completePress = false
      button.mesh.position.x = button.depth * button.travel
      buttonChanged = true
    }
    if (shapeChanged || crownChanged || buttonChanged) renderer.shadowMap.needsUpdate = true
    const displayChanged = device.display.update(elapsed, motion.matches)
    if (device.updateAppearance(elapsed, motion.matches) || displayChanged || shapeChanged || crownChanged || buttonChanged) {
      reflection.invalidate()
      viewDirty = true
    }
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
