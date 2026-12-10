// Geometry and motion ported from ElenixOS eos_bubble_grid.c (Apache-2.0).
// This TypeScript port uses floating-point texture coordinates and Canvas rendering.
import * as T from 'three'
import { roundBubble, roundCore, roundDiameter, shapeTransitionSeconds } from './round-grid'
import atlasUrl from '../assets/watch-app-icons.png'
import { makeMenuEditor } from './menu-editor'
import { drawDial, makeClockFace } from './clock-face'

// Atlas order follows these rows. Artwork: Apple Watch User Guide, Apps included with Apple Watch.
const rows = [
  ['App Store', 'Podcasts', 'Home', 'Wallet'],
  ['Audiobooks', 'Phone', 'Mail', 'Messages', 'Camera Remote'],
  ['Mindfulness', 'Activity', 'Workout', 'Settings'],
  ['Weather', 'Timers', 'Calendar', 'Stopwatch', 'Calculator'],
  ['World Clock', 'Maps', 'Alarms', 'Tides'],
  ['Sleep', 'Depth', 'Compass', 'Music', 'Noise'],
  ['Heart Rate', 'Shortcuts', 'Photos', 'Voice Memos'],
  ['Clock'],
]
const { clamp } = T.MathUtils
const grid = rows.flatMap((names, row) =>
  names.map((name, column) => ({ name, row, x: (column - (names.length - 1) / 2) * 92 })),
)
const rowPitch = 80
const clockZoomSeconds = 0.36
const halfHeight = grid.find(slot => slot.name === 'Calendar')!.row * rowPitch
const horizontalExtent = Math.max(...grid.map((node) => Math.abs(node.x)))

function drag(offset: number, extent: number) {
  const limit = extent + Math.min(180, 48 + 0.7 * extent)
  const excess = Math.abs(offset) - limit
  return excess > 0 ? Math.sign(offset) * (limit + excess / (1 + excess / 20)) : offset
}

function compact(value: number, core: number) {
  const excess = Math.max(0, Math.abs(value) - core)
  return value - Math.sign(value) * excess * 0.55 * Math.min(1, excess / 120)
}

function visual(x: number, y: number, round: boolean) {
  if (round) {
    const distance = Math.hypot(x, y)
    const rimWeight = 1 - T.MathUtils.smoothstep(distance / (roundDiameter / 2), 0.45, 1)
    const magnification = 1 + 0.135 * Math.exp(-12 * (distance / (roundDiameter / 2)) ** 2) * rimWeight
    const spread = 1 + 0.12 * Math.exp(-(distance ** 2) / (2 * 92 ** 2)) * rimWeight
    return roundBubble(x * spread, y * spread, 40 * magnification)
  }
  const dx = Math.abs(x),
    dy = Math.abs(y)
  let edge = dx > 70 && dy > 100 ? Math.hypot(dx - 70, dy - 100) - 50 : Math.max(dx - 120, dy - 150)
  // Ease through the core boundary where the corner distance first takes effect.
  edge = Math.max(0, edge) * T.MathUtils.smoothstep(Math.max(dx - 120, dy - 150), -8, 0)
  const fringe = clamp(edge / 120, 0, 1)
  x = compact(x, 120)
  y = compact(y, 150)
  const limit = 92 * 0.08
  const pull = limit * fringe + 2 * Math.max(0, edge - 140)
  const cx = Math.abs(x) - 70,
    cy = Math.abs(y) - 100
  if (cx > 0 && cy > 0) {
    const length = Math.hypot(cx, cy)
    x -= Math.sign(x) * Math.min(limit, (pull * cx) / length)
    y -= Math.sign(y) * Math.min(limit, (pull * cy) / length)
  } else if (Math.abs(x) > 120) {
    x -= Math.sign(x) * Math.min(limit, pull)
  } else if (Math.abs(y) > 150) {
    y -= Math.sign(y) * Math.min(limit, pull)
  }
  // Nested superellipses approximate the rounded 414 x 505 display contour.
  // Keep the deformation anchored at the rim as the grid moves underneath it.
  const surfaceDistance = ((x / 207) ** 4 + (y / 252.5) ** 4) ** 0.25
  const rimWeight = 1 - T.MathUtils.smoothstep(surfaceDistance, 0.45, 1)
  const magnification = 1 + 0.135 * Math.exp(-12 * surfaceDistance ** 2) * rimWeight
  // Give the upper and lower rows a gentle crown across their width.
  // It fades toward the rim and leaves the focused bubble at its original size.
  const rowBend = T.MathUtils.smoothstep(dy, 80, 160) * (1 - T.MathUtils.smoothstep(dy, 160, 240))
  const centerWeight = Math.exp(-0.5 * (x / 46) ** 2)
  const radius = 40 * (1 - 0.94 * fringe) * magnification * (1 + 0.055 * rowBend * centerWeight)

  // Radial displacement peaks one honeycomb pitch from the focus. The six
  // nearest neighbors gain clearance while further rows share the falloff.
  const spread = 0.12 * Math.exp(-(x * x + y * y) / (2 * 92 ** 2)) * rimWeight
  return { x: x * (1 + spread), y: y * (1 + spread), radius }
}

export function makeWatchDisplay() {
  const rectWidth = 414
  const rectHeight = 505 * 1.005
  const canvas = document.createElement('canvas')
  // Leave texture space around the grid for the larger Series 8 round crystal.
  canvas.width = canvas.height = 576
  const ctx = canvas.getContext('2d')!
  ctx.translate(canvas.width / 2, canvas.height / 2)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.flipY = false
  texture.center.set(0.5, 0.5)
  texture.repeat.set(rectWidth * 0.95 / canvas.width, rectHeight / canvas.height)
  texture.anisotropy = 8

  const atlas = new Image()
  atlas.src = atlasUrl
  const ready = atlas.decode()
  const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short' })
  const calendar = document.createElement('canvas')
  calendar.width = calendar.height = 128
  let dayStart = 0, nextDay = 0
  function refreshCalendar() {
    const now = Date.now()
    if (now >= dayStart && now < nextDay) return false
    const date = new Date(now)
    const face = calendar.getContext('2d')!
    face.clearRect(0, 0, 128, 128)
    face.fillStyle = '#fff'
    face.beginPath()
    face.arc(64, 64, 64, 0, 2 * Math.PI)
    face.fill()
    face.textAlign = 'center'
    face.fillStyle = '#e53434'
    face.font = '600 27px system-ui'
    face.fillText(weekdayFormat.format(date), 64, 34, 92)
    face.fillStyle = '#111'
    face.font = '400 72px system-ui'
    face.fillText(String(date.getDate()), 64, 100)
    dayStart = date.setHours(0, 0, 0, 0)
    nextDay = date.setDate(date.getDate() + 1)
    return true
  }
  refreshCalendar()
  function drawApp(
    ctx: CanvasRenderingContext2D,
    id: number,
    x: number,
    y: number,
    rx: number,
    ry: number,
  ) {
    if (grid[id].name === 'Clock') {
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(rx, ry)
      ctx.fillStyle = '#28282b'
      ctx.beginPath()
      ctx.arc(0, 0, 1, 0, 2 * Math.PI)
      ctx.fill()
      drawDial(ctx, 0.9, 1, new Date())
      ctx.restore()
      return
    }
    if (grid[id].name === 'Calendar') {
      ctx.drawImage(calendar, x - rx, y - ry, 2 * rx, 2 * ry)
      return
    }
    if (!atlas.naturalWidth) return
    const tile = atlas.naturalWidth / 8
    ctx.drawImage(
      atlas,
      (id % 8) * tile,
      Math.floor(id / 8) * tile,
      tile,
      tile,
      x - rx,
      y - ry,
      2 * rx,
      2 * ry,
    )
  }
  const editor = makeMenuEditor(grid, drawApp)
  const clock = makeClockFace()
  let holdTimer: number | undefined
  let goalX = 0,
    goalY = 0
  let x = 0,
    y = 0
  let dragging = false
  let pressAmount = 0,
    pressTarget = 0
  let travelX = 0,
    travelY = 0
  let pressedIcon = -1
  let round = false
  let dialDiameterRatio = 0.92
  let iconAspect = 0.95
  let horizontalPitch = 0
  let launch: { x: number; y: number; radius: number; aspect: number; elapsed: number; grid: HTMLCanvasElement; face?: HTMLCanvasElement } | undefined
  let crownRemainder = 0, crownDirection = 0, lastCrownTime = -Infinity
  function positions() {
    const points = editor.order.map((_, i) =>
      visual(grid[i].x + x, grid[i].row * rowPitch - halfHeight + y, round),
    )
    // Keep the larger bubbles' silhouettes. As a side bubble runs out of
    // space, its available radius falls continuously to zero.
    const bySize = [...points].sort((a, b) => b.radius - a.radius)
    for (let i = 1; i < bySize.length; i++) {
      const bubble = bySize[i]
      if (round ? Math.hypot(bubble.x, bubble.y) <= roundCore : Math.abs(bubble.x) <= 120) continue
      for (let j = 0; j < i; j++) {
        const neighbor = bySize[j]
        if (neighbor.radius < 2) continue
        const distance = Math.hypot((bubble.x - neighbor.x) / (round ? 1 : 0.95), bubble.y - neighbor.y)
        bubble.radius = Math.max(0, Math.min(bubble.radius, distance - neighbor.radius - 2))
      }
    }
    return points
  }
  // Display geometry is independent of pointer event frequency. A short
  // time-based filter also eases clearance changes as neighboring bubbles pass.
  const displayed = positions()
  const normalPose = displayed.map((bubble) => ({ ...bubble }))
  let editProgress = 0
  let animating = true
  let shapeTransition: { from: typeof normalPose; aspect: number; elapsed: number } | undefined
  function draw(seconds: number, immediate = false) {
    ctx.fillStyle = '#000'
    ctx.fillRect(-canvas.width / 2, -canvas.height / 2, canvas.width, canvas.height)
    const blend = immediate ? 1 : -Math.expm1(-seconds / 0.032)
    let shapeMix = 1
    if (shapeTransition) {
      shapeTransition.elapsed += seconds
      shapeMix = immediate ? 1 : T.MathUtils.smoothstep(shapeTransition.elapsed, 0, shapeTransitionSeconds)
      iconAspect = T.MathUtils.lerp(shapeTransition.aspect, round ? 1 : 0.95, shapeMix)
    }
    animating = shapeMix < 1
    positions().forEach((point, i) => {
      const hiddenAtEdge = round
        ? Math.hypot(point.x, point.y) > roundCore
        : Math.abs(point.x) > 120 || Math.abs(point.y) > 150
      const threshold = hiddenAtEdge ? 3 : 2
      // Fade out the last few pixels instead of removing a visible disk.
      point.radius *= T.MathUtils.smoothstep(point.radius, threshold - 0.5, threshold + 1)
      const bubble = displayed[i]
      for (const key of ['x', 'y', 'radius'] as const) {
        const delta = point[key] - bubble[key]
        if (shapeTransition) bubble[key] = T.MathUtils.lerp(shapeTransition.from[i][key], point[key], shapeMix)
        else if (Math.abs(delta) < 0.015 || immediate) bubble[key] = point[key]
        else {
          bubble[key] += delta * blend
          animating = true
        }
      }
    })
    const focus = displayed[pressedIcon]
    displayed.forEach((bubble, i) => {
      let { x, y, radius } = bubble
      if (i === pressedIcon) radius *= 1 - 0.08 * pressAmount
      else if (focus && pressAmount > 0) {
        const dx = focus.x - x,
          dy = focus.y - y
        const distance = Math.hypot(dx, dy)
        if (distance > 0 && distance < 140) {
          const pull = (8 * (1 - distance / 140) * pressAmount) / distance
          x += dx * pull
          y += dy * pull
        }
      }
      if (round) {
        const rim = roundDiameter / 2 - 2
        const from = shapeTransition?.from[i]
        // A rectangular corner icon can start outside the final circle. Ease its
        // clearance with the case so the first frame keeps its painted radius.
        const startRim = from ? Math.max(rim, Math.hypot(from.x, from.y) + from.radius) : rim
        const clearance = T.MathUtils.lerp(startRim, rim, shapeMix) - Math.hypot(x, y)
        radius = Math.min(radius, Math.max(0, clearance))
      }
      normalPose[i] = { x, y, radius }
      if (radius < 0.1) return
      ctx.beginPath()
      ctx.ellipse(x, y, radius * iconAspect, radius, 0, 0, 2 * Math.PI)
      drawApp(ctx, editor.order[i], x, y, radius * iconAspect, radius)
      if (i === pressedIcon && pressAmount > 0) {
        ctx.fillStyle = `rgb(0 0 0 / ${0.3 * pressAmount})`
        ctx.fill()
      }
    })
    if (shapeMix === 1) shapeTransition = undefined
    texture.needsUpdate = true
  }

  function snapshot() {
    const copy = canvas.cloneNode() as HTMLCanvasElement
    copy.getContext('2d')!.drawImage(canvas, 0, 0)
    return copy
  }

  function drawLaunch(seconds: number, width: number, height: number, aspect: number) {
    if (!launch) return false
    launch.elapsed += clock.active ? seconds : -seconds
    if (clock.active ? launch.elapsed >= clockZoomSeconds : launch.elapsed <= 0) {
      launch = undefined
      clock.invalidate()
      animating = true
      return false
    }
    if (!launch.face) {
      const face = canvas.cloneNode() as HTMLCanvasElement
      const faceCtx = face.getContext('2d')!
      faceCtx.translate(face.width / 2, face.height / 2)
      faceCtx.scale(aspect, 1)
      clock.draw(faceCtx, width, height, dialDiameterRatio, 0, true, round)
      launch.face = face
    }
    const progress = T.MathUtils.smootherstep(launch.elapsed, 0, clockZoomSeconds)
    const cx = launch.x * (1 - progress), cy = launch.y * (1 - progress)
    const dialRadius = Math.min(width, height) * dialDiameterRatio / 2
    // Both layers share a moving pivot and hand length, so the icon becomes
    // the dial even when opening a small bubble near the edge of the glass.
    const startY = launch.radius * 0.9 / dialRadius
    const startX = startY * launch.aspect / aspect
    const scaleX = T.MathUtils.lerp(startX, 1, progress)
    const scaleY = T.MathUtils.lerp(startY, 1, progress)
    ctx.fillStyle = '#000'
    ctx.fillRect(-canvas.width / 2, -canvas.height / 2, canvas.width, canvas.height)
    ctx.save()
    ctx.translate(cx, cy)
    ctx.scale(scaleX / startX, scaleY / startY)
    ctx.globalAlpha = 1 - T.MathUtils.smoothstep(progress, 0.35, 0.9)
    ctx.drawImage(launch.grid, -canvas.width / 2 - launch.x, -canvas.height / 2 - launch.y)
    ctx.restore()
    ctx.save()
    ctx.translate(cx, cy)
    ctx.scale(scaleX, scaleY)
    const reveal = T.MathUtils.lerp(dialRadius / 0.9, Math.hypot(width, height) / 2, progress)
    ctx.beginPath()
    ctx.ellipse(0, 0, reveal * aspect, reveal, 0, 0, 2 * Math.PI)
    ctx.clip()
    ctx.globalAlpha = T.MathUtils.smoothstep(progress, 0, 0.65)
    ctx.drawImage(launch.face, -canvas.width / 2, -canvas.height / 2)
    ctx.restore()
    return true
  }

  draw(0, true)
  return {
    texture,
    setRound(value: boolean, screenWidth: number, screenHeight: number, animate: boolean) {
      launch = undefined
      dialDiameterRatio = value ? 0.98 : 0.92
      lastCrownTime = -Infinity
      // Both models use the Ultra's original vertical pitch (5.30 studio units
      // across the 505-pixel rectangular face). More glass reveals more canvas.
      const pitch = 5.30 / rectHeight
      const width = screenWidth / pitch * (value ? 1 : 0.95)
      const height = screenHeight / pitch
      texture.repeat.set(width / canvas.width, height / canvas.height)
      clock.invalidate()
      if (horizontalPitch && value === round) return
      const nextPitch = screenWidth / width
      // Carry the painted positions onto the new mesh at their physical offsets.
      const scaleX = horizontalPitch ? horizontalPitch / nextPitch : 1
      horizontalPitch = nextPitch
      const lastFrame = editProgress > 0 ? editor.painted : normalPose
      displayed.length = editor.order.length
      normalPose.length = editor.order.length
      shapeTransition = animate
        ? {
            from: editor.order.map((_, i) => ({ ...lastFrame[i], x: lastFrame[i].x * scaleX })),
            aspect: (editProgress > 0 ? (round ? 1 : 0.95) : iconAspect) * scaleX,
            elapsed: 0,
          }
        : undefined
      clearTimeout(holdTimer)
      editor.finish()
      editProgress = 0
      pressedIcon = -1
      pressAmount = pressTarget = 0
      round = value
      if (!animate) iconAspect = round ? 1 : 0.95
      editor.setRound(round)
      if (!clock.active) draw(0, !animate)
    },
    ready: ready.then(() => draw(0, true)),
    get editing() {
      return editor.active
    },
    toggleClock() {
      clearTimeout(holdTimer)
      if (clock.editingColor) {
        clock.saveColor()
        lastCrownTime = -Infinity
        return
      }
      if (clock.active && !launch) {
        const face = snapshot()
        refreshCalendar()
        draw(0, true)
        const slot = editor.order.findIndex(id => grid[id].name === 'Clock')
        if (slot >= 0) {
          let pose = normalPose[slot]
          // A Crown shortcut can open Clock while its grid row is offscreen.
          if (pose.radius < 2 || Math.abs(pose.x) > canvas.width * texture.repeat.x / 2 ||
              Math.abs(pose.y) > canvas.height * texture.repeat.y / 2) {
            x = goalX = -grid[slot].x
            y = goalY = halfHeight - grid[slot].row * rowPitch
            draw(0, true)
            pose = normalPose[slot]
          }
          launch = { ...pose, aspect: iconAspect, elapsed: clockZoomSeconds, grid: snapshot(), face }
        }
      } else if (launch && !launch.face) {
        // The Crown can be pressed before the first opening frame is painted.
        launch = undefined
      }
      clock.toggle()
      pressedIcon = -1
      pressAmount = pressTarget = 0
      animating = true
    },
    scrollCrown(pixels: number, time: number, start: boolean) {
      if (clock.active && !clock.editingColor) return
      if (editor.active) {
        editor.scroll(pixels)
        lastCrownTime = -Infinity
        return
      }
      if (!pixels || (!clock.editingColor && (dragging || !editor.order.length))) return
      const direction = Math.sign(pixels)
      // Step immediately on a fresh turn; accumulate fine trackpad or drag
      // deltas during the same turn so each event doesn't advance a whole row.
      const newTurn = start || direction !== crownDirection || time - lastCrownTime > 240
      const detent = 100
      crownRemainder = newTurn ? Math.max(detent, Math.abs(pixels)) : crownRemainder + Math.abs(pixels)
      const steps = Math.floor(crownRemainder / detent)
      crownRemainder %= detent
      crownDirection = direction
      lastCrownTime = time
      if (clock.editingColor) {
        clock.turnColor(direction * steps)
        return
      }
      const row = Math.round((halfHeight - goalY) / rowPitch)
      const lastRow = grid[editor.order.length - 1].row
      goalY = halfHeight - clamp(row + direction * steps, 0, lastRow) * rowPitch
    },
    finishEditing() {
      clearTimeout(holdTimer)
      editor.finish()
      displayed.splice(0, displayed.length, ...positions())
      animating = true
    },
    press(uv: T.Vector2) {
      const px = (uv.x - 0.5) * texture.repeat.x * canvas.width
      const py = (uv.y - 0.5) * texture.repeat.y * canvas.height
      clearTimeout(holdTimer)
      if (launch && !clock.active) return
      if (clock.active) {
        launch = undefined
        clock.invalidate()
        clock.press(px / (round ? 1 : 0.95), py)
        holdTimer = window.setTimeout(() => clock.hold(), 650)
        return
      }
      if (editor.active) {
        editor.press({ x: px, y: py })
        return
      }
      if (editProgress > 0) return
      pressedIcon = -1
      let largest = 0
      normalPose.forEach((bubble, i) => {
        if (
          bubble.radius > largest &&
          bubble.radius >= 2 &&
          Math.hypot((px - bubble.x) / iconAspect, py - bubble.y) <= bubble.radius
        ) {
          largest = bubble.radius
          pressedIcon = i
        }
      })
      if (pressedIcon >= 0) {
        holdTimer = window.setTimeout(() => {
          editor.enter(pressedIcon, { x: px, y: py })
          pressedIcon = -1
          pressAmount = pressTarget = 0
        }, 650)
      }
      travelX = travelY = 0
      pressTarget = Number(pressedIcon >= 0)
      animating = true
    },
    pan(du: number, dv: number) {
      const dx = du * texture.repeat.x * canvas.width
      const dy = dv * texture.repeat.y * canvas.height
      clearTimeout(holdTimer)
      if (launch && !clock.active) return
      if (clock.active) {
        clock.pan(dx, dy)
        return
      }
      if (editor.active) {
        editor.move(dx, dy)
        return
      }
      if (editProgress > 0) return
      travelX += dx
      travelY += dy
      if (Math.max(Math.abs(travelX), Math.abs(travelY)) > 12) pressTarget = 0
      dragging = true
      x = drag(x + dx, horizontalExtent)
      y = drag(y + dy, halfHeight)
      animating = true
    },
    release(commit = true) {
      clearTimeout(holdTimer)
      if (launch && !clock.active) return
      if (clock.active) {
        clock.release(commit)
        return
      }
      if (editor.active) {
        editor.release(commit)
        return
      }
      pressTarget = 0
      animating = true
      if (commit && !dragging && grid[editor.order[pressedIcon]]?.name === 'Clock') {
        const pose = normalPose[pressedIcon]
        if (pose.radius > 0) {
          launch = { ...pose, aspect: iconAspect, elapsed: 0, grid: snapshot() }
        }
        clock.toggle()
        pressedIcon = -1
        pressAmount = 0
        return
      }
      if (!dragging || !editor.order.length) return
      // Choose both axes from one occupied honeycomb slot, including partial rows.
      const distance = (node: (typeof grid)[number]) =>
        Math.hypot(node.x + x, node.row * rowPitch - halfHeight + y)
      const node = grid
        .slice(0, editor.order.length)
        .reduce((a, b) => (distance(a) <= distance(b) ? a : b))
      goalX = -node.x
      goalY = halfHeight - node.row * rowPitch
      animating = true
      dragging = false
    },
    update(seconds: number, reducedMotion: boolean) {
      if (clock.active || launch) {
        // The grid compensates its icon widths for rectangular UVs. Apply the
        // same correction to the whole dial so both hands and ticks stay round.
        const aspect = round ? 1 : 0.95
        const width = texture.repeat.x * canvas.width / aspect
        const height = texture.repeat.y * canvas.height
        if (reducedMotion && launch) {
          launch = undefined
          clock.invalidate()
          animating = true
        }
        if (drawLaunch(seconds, width, height, aspect)) {
          texture.needsUpdate = true
          return true
        }
        if (clock.active) {
          ctx.save()
          ctx.scale(aspect, 1)
          const changed = clock.draw(ctx, width, height, dialDiameterRatio, seconds, reducedMotion, round)
          ctx.restore()
          if (changed) texture.needsUpdate = true
          return changed
        }
      }
      if (refreshCalendar()) animating = true
      if (editor.active || editProgress > 0) {
        const target = Number(editor.active)
        editProgress = reducedMotion
          ? target
          : clamp(editProgress + ((editor.active ? 1 : -1) * seconds) / 0.3, 0, 1)
        // Refresh destinations after a reorder or deletion before blending back.
        if (!editor.active) draw(0, true)
        if (editProgress > 0) {
          const mix = T.MathUtils.smoothstep(editProgress, 0, 1)
          editor.draw(ctx, seconds, reducedMotion, mix, normalPose)
          texture.needsUpdate = true
        }
        return true
      }
      const moving = !dragging && (x !== goalX || y !== goalY)
      if (!moving && !animating && pressAmount === pressTarget) return false
      // Match the widget's 22% attack and 18% release per 16 ms tick.
      const decay = pressTarget > pressAmount ? 0.78 : 0.82
      pressAmount = reducedMotion
        ? pressTarget
        : pressTarget + (pressAmount - pressTarget) * Math.pow(decay, seconds / 0.016)
      if (Math.abs(pressTarget - pressAmount) < 1 / 256) pressAmount = pressTarget
      const ease = reducedMotion ? 1 : -Math.expm1(-seconds / 0.085)
      if (moving) {
        x += (goalX - x) * ease
        y += (goalY - y) * ease
        if (Math.abs(goalX - x) < 0.015) x = goalX
        if (Math.abs(goalY - y) < 0.015) y = goalY
      }
      draw(seconds, reducedMotion)
      return true
    },
  }
}
