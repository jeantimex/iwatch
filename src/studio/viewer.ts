import * as T from 'three'
import {
  bandColors,
  caseFinishes,
  displayDepth,
  series8Finishes,
  type Series8Finish,
  makeIwatch,
  type BandColor,
  type CaseFinish,
  type WatchShape,
  type WatchModel,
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
  const { environment, crystalEnvironment } = lightStudio(renderer, scene)

  const savedCase = readPreference('case')
  const initialCase: CaseFinish =
    savedCase && Object.prototype.hasOwnProperty.call(caseFinishes, savedCase) ? (savedCase as CaseFinish) : 'natural'
  const savedBand = readPreference('band')
  const initialBand: BandColor =
    savedBand && Object.prototype.hasOwnProperty.call(bandColors, savedBand) ? (savedBand as BandColor) : 'orange'

  const device = makeIwatch(initialCase, initialBand, environment, crystalEnvironment)
  const drawableScene = canvas as HTMLCanvasElement & {
    updateElementGeometry(element: HTMLElement, options: { canvasTransform: DOMMatrix }): void
  }
  drawableScene.setAttribute('content', 'drawable')
  const screenDOM = device.display.sourceCanvas
  drawableScene.append(screenDOM)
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

  const ultraCases = document.getElementById('ultra-cases')!
  const seriesCases = document.getElementById('series8-cases')!
  const savedSeriesCase = readPreference('series8-case')
  let selectedSeriesCase: Series8Finish =
    savedSeriesCase && Object.prototype.hasOwnProperty.call(series8Finishes, savedSeriesCase)
      ? savedSeriesCase as Series8Finish : 'aluminum-silver'
  const finishGroups = new Map<string, HTMLElement>()
  for (const id of Object.keys(series8Finishes) as Series8Finish[]) {
    const { group, name, color } = series8Finishes[id]
    let row = finishGroups.get(group)
    if (!row) {
      row = document.createElement('div')
      row.className = 'finish'
      row.setAttribute('role', 'group')
      row.setAttribute('aria-label', group)
      const label = document.createElement('span')
      label.textContent = group === 'Hermès stainless steel' ? 'Hermès' : group
      row.append(label)
      seriesCases.append(row)
      finishGroups.set(group, row)
    }
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'swatch'
    button.style.backgroundColor = '#' + color.toString(16).padStart(6, '0')
    button.dataset.seriesCase = id
    button.title = name + ' · ' + group
    button.setAttribute('aria-label', button.title)
    button.setAttribute('aria-pressed', String(id === selectedSeriesCase))
    button.onclick = () => {
      seriesCases.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false')
      button.setAttribute('aria-pressed', 'true')
      selectedSeriesCase = id
      if (asset && 'setSeriesCase' in asset) asset.setSeriesCase(id)
      savePreference('series8-case', id)
      reflection.invalidate()
      viewDirty = true
    }
    row.append(button)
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

  const ultraBands = document.getElementById('ultra-bands')!
  const seriesBands = document.getElementById('series8-bands')!
  const loopButtons = Array.from(seriesBands.querySelectorAll<HTMLButtonElement>('[data-loop]'))
  const savedLoop = readPreference('series8-band')
  let selectedLoop = loopButtons.find(button => button.dataset.loop === savedLoop)?.dataset.loop ?? 'Red'
  for (const button of loopButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.loop === selectedLoop))
    button.onclick = () => {
      selectedLoop = button.dataset.loop!
      if (asset && 'setSportLoop' in asset) asset.setSportLoop(selectedLoop)
      savePreference('series8-band', selectedLoop)
      for (const option of loopButtons) option.setAttribute('aria-pressed', String(option === button))
      reflection.invalidate()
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

  let asset: Awaited<ReturnType<typeof device.getModel>> | undefined
  const caseButtons3D = [
    { cap: 'obj_26', surround: 'obj_27', depth: 0.065, event: 'watch-action' },
    { cap: 'obj_29', surround: 'obj_30', depth: -0.065, event: 'watch-side-button' },
  ].map(spec => ({ ...spec, mesh: undefined as T.Object3D | undefined, travel: 0, completePress: false }))
  let buttonGesture: { id: number; button: typeof caseButtons3D[number] } | undefined
  function turnCrown(pixels: number, time: number, start = false) {
    asset?.crown.turn(pixels)
    device.display.scrollCrown(pixels, time, start)
  }
  let crownGesture: { id: number; downAt: number; startX: number; startY: number; last: number; turned: boolean } | undefined
  canvas.addEventListener('wheel', (e) => {
    aimAtPointer(e)
    const hit = ray.intersectObject(device.model)[0]
    if (!hit || !(asset?.crown.owns(hit.object) || (device.display.editing && hit.object === asset?.screen))) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (crownGesture && e.deltaY !== 0) crownGesture.turned = true
    turnCrown(e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 505 : 1), e.timeStamp)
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
    if (hit && asset?.crown.owns(hit.object)) {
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
    if (!(hit?.object instanceof T.Mesh) || hit.object !== asset?.screen || !hit.face || !hit.uv) return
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
        viewDirty = true
      },
    }
    tap = false
    canvas.setPointerCapture(event.pointerId)
    event.stopImmediatePropagation()
  }, true)
  canvas.addEventListener('pointermove', (e) => {
    if (crownGesture?.id === e.pointerId) {
      const start = !crownGesture.turned
      if (!crownGesture.turned && Math.hypot(e.clientX - crownGesture.startX, e.clientY - crownGesture.startY) > 4) {
        crownGesture.turned = true
      }
      if (crownGesture.turned) {
        turnCrown(2 * (e.clientY - crownGesture.last), e.timeStamp, start)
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
      if (click) {
        asset?.crown.click()
        if (device.display.editing) device.display.finishEditing()
        else device.display.toggleClock()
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

  // The texture and the inspectable DOM are the same canvas subtree. Project
  // its logical OLED plane into viewport CSS pixels for native hit testing.
  const inspectMatrix = new T.Matrix4()
  const lastInspectMatrix = new T.Matrix4()
  const logicalPlane = new T.Matrix4()
  const eye = new T.Vector3()
  function alignScreenDOM() {
    const display = device.display
    if (!asset || !display.logicalPixelWidth) return
    eye.copy(camera.position)
    device.model.worldToLocal(eye)
    const behind = eye.z <= displayDepth
    if (screenDOM.inert !== behind) screenDOM.inert = behind
    if (screenDOM.inert) return
    const w = canvas.clientWidth, h = canvas.clientHeight
    const logicalWidth = display.logicalWidth, logicalHeight = display.logicalHeight
    const x = display.logicalPixelWidth, y = display.logicalPixelHeight
    logicalPlane.makeScale(x, -y, 1).setPosition(-logicalWidth * x / 2, logicalHeight * y / 2, displayDepth)
    inspectMatrix.makeScale(w / 2, -h / 2, 1).setPosition(w / 2, h / 2, 0)
      .multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse)
      .multiply(device.model.matrixWorld).multiply(logicalPlane)
    if (!lastInspectMatrix.equals(inspectMatrix)) {
      drawableScene.updateElementGeometry(screenDOM, { canvasTransform: new DOMMatrix(inspectMatrix.elements) })
      lastInspectMatrix.copy(inspectMatrix)
    }
    const rx = display.logicalRepeatX, ry = display.texture.repeat.y
    const clip = activeShape === 'round'
      ? `ellipse(${50 * rx}% ${50 * ry}% at center)`
      : `inset(${50 * (1 - ry)}% ${50 * (1 - rx)}% round 16%)`
    if (screenDOM.style.clipPath !== clip) screenDOM.style.clipPath = clip
  }

  function render() {
    if (document.hidden) return
    const density = canvas.height * camera.projectionMatrix.elements[5] * device.display.logicalPixelHeight /
      (2 * Math.max(camera.near, camera.position.z - displayDepth))
    device.display.fitTexture(density)
    shadow.visible = camera.position.y > floor
    renderer.render(scene, camera)
    alignScreenDOM()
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
      Math.max(1, w - 2 * margin) / 6.1,
      Math.max(1, h - topSpace - footerSpace - 2 * margin) / 10,
    )
    const scale = fittedScale * 0.855
    const frontDistance = homeDistance - displayDepth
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
  const modelSelect = document.querySelector<HTMLSelectElement>('#watch-model')!
  let activeModel: WatchModel | undefined
  const shapes: Record<WatchModel, WatchShape> = {
    ultra: readPreference('shape') === 'round' ? 'round' : 'rectangle',
    series8: readPreference('series8-shape') === 'round' ? 'round' : 'rectangle',
  }
  let activeShape: WatchShape | undefined
  let request = 0
  async function selectWatch(id: WatchModel, shape: WatchShape) {
    const current = ++request
    shapeError.hidden = true
    try {
      const [next] = await Promise.all([device.getModel(id), device.display.ready])
      if (current !== request) return
      if (activeShape !== shape || activeModel !== id) {
        faceDrag = undefined
        crownGesture = undefined
        asset = next
        buttonGesture = undefined
        for (const button of caseButtons3D) {
          button.completePress = false
          if (button.mesh) button.mesh.position.x = 0
          button.travel = 0
          const cap = id === 'series8' && button.cap === 'obj_29' ? 'SideButton' : button.cap
          button.mesh = next.root.getObjectByName(cap)
        }
        device.display.release(false)
        next.setShape(shape, activeModel === id && !motion.matches)
        if (activeModel !== id) {
          device.model.clear()
          device.model.add(next.root)
        }
        device.model.updateMatrixWorld(true)
      }
      activeShape = shape
      activeModel = id
      modelSelect.value = id
      ultraBands.hidden = id !== 'ultra'
      seriesBands.hidden = id !== 'series8'
      if ('setSportLoop' in next) next.setSportLoop(selectedLoop)
      ultraCases.hidden = id !== 'ultra'
      seriesCases.hidden = id !== 'series8'
      if ('setSeriesCase' in next) next.setSeriesCase(selectedSeriesCase)
      document.getElementById('edition-year')!.textContent = id === 'series8' ? '2022' : '2025'
      savePreference('model', id)
      shapes[id] = shape
      savePreference(id === 'ultra' ? 'shape' : 'series8-shape', shape)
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
      const bounds = next.bounds
      if (!bounds.isEmpty()) {
        bounds.getSize(bodySize)
      }
      renderer.shadowMap.needsUpdate = true
      reflection.invalidate()
      const firstModel = !modelReady
      modelReady = true
      viewDirty = true
      // The OS keeps its projection when a different case or its controls appear.
      if (firstModel) updateViewport()
      else render()
    } catch (error) {
      if (current !== request) return
      console.error('Failed to load iWatch model', error)
      if (activeModel) modelSelect.value = activeModel
      shapeError.textContent = 'Could not load this watch. Select a model to retry.'
      shapeError.hidden = false
      for (const button of shapeButtons)
        button.setAttribute('aria-pressed', String(button.dataset.shape === activeShape))
      modelReady = true
      viewDirty = true
      render()
    }
  }
  for (const button of shapeButtons)
    button.onclick = () => void selectWatch(modelSelect.value as WatchModel, button.dataset.shape as WatchShape)
  modelSelect.onchange = () => {
    const id = modelSelect.value as WatchModel
    void selectWatch(id, activeShape ?? shapes[id])
  }
  modelSelect.value = readPreference('model') === 'series8' ? 'series8' : 'ultra'
  void selectWatch(modelSelect.value as WatchModel, shapes[modelSelect.value as WatchModel])

  const waveSpeed = 0.35
  // The slow ribbons need fewer frames than direct manipulation. Track their
  // deadline separately so a pointer move never waits for a background frame.
  const backgroundInterval = 1000 / 30
  let nextBackgroundFrame = 0
  let lastFrame = 0
  let pendingDisplayReflection = false
  let lastDisplayPaint = 0, lastReflection = 0
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true

  function animate(now: number) {
    const elapsed = Math.min((now - lastFrame) / 1000, 0.05)
    lastFrame = now
    const shapeChanged = asset?.updateShape(elapsed, motion.matches)
    const crownChanged = asset?.crown.update(elapsed, motion.matches)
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
    device.display.update(elapsed, motion.matches)
    const displayChanged = device.display.consumePaint()
    if (displayChanged) {
      pendingDisplayReflection = true
      lastDisplayPaint = now
      viewDirty = true
    }
    // The main OLED updates on every paint. Refresh its blurred floor image
    // periodically during a drag and once more when the dial settles.
    const reflectionDue = pendingDisplayReflection && (now - lastDisplayPaint >= 90 || now - lastReflection >= 350)
    if (device.updateAppearance(elapsed, motion.matches) || reflectionDue || shapeChanged || crownChanged || buttonChanged) {
      reflection.invalidate()
      pendingDisplayReflection = false
      lastReflection = now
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
