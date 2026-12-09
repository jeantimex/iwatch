// Geometry and motion ported from ElenixOS eos_bubble_grid.c (Apache-2.0).
// This TypeScript port uses floating-point texture coordinates and Canvas rendering.
import * as T from 'three'
import { makeMenuEditor } from './menu-editor'

const rows = [
  ['#48c9d2', '#ff375f', '#a4e520', '#8094a9'],
  ['#ff9500', '#35c759', '#149bff', '#35c759', '#487aff'],
  ['#48c9d2', '#ff375f', '#a4e520', '#8094a9'],
  ['#1398ff', '#ff9500', '#f2f5fa', '#ff9500', '#32b8fc'],
  ['#ff9500', '#40abea', '#ff9500', '#32b8fc'],
  ['#487aff', '#1398ff', '#e8edf1', '#ff375f', '#35c759'],
  ['#ff453a', '#487aff', '#48c9d2', '#a4e520'],
]
const { clamp } = T.MathUtils
const grid = rows.flatMap((colors, row) =>
  colors.map((color, column) => ({ color, row, x: (column - (colors.length - 1) / 2) * 92 })),
)
const halfHeight = (grid[grid.length - 1].row * 80) / 2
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

function visual(x: number, y: number) {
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
  const canvas = document.createElement('canvas')
  canvas.width = 414
  canvas.height = 505
  const ctx = canvas.getContext('2d')!
  ctx.translate(canvas.width / 2, canvas.height / 2)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.flipY = false
  texture.center.set(0.5, 0.5)
  texture.repeat.set(0.95, 1.005)
  texture.anisotropy = 8

  const editor = makeMenuEditor(grid)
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
  function positions() {
    const points = editor.order.map((_, i) =>
      visual(grid[i].x + x, grid[i].row * 80 - halfHeight + y),
    )
    // Keep the larger bubbles' silhouettes. As a side bubble runs out of
    // space, its available radius falls continuously to zero.
    const bySize = [...points].sort((a, b) => b.radius - a.radius)
    for (let i = 1; i < bySize.length; i++) {
      const bubble = bySize[i]
      if (Math.abs(bubble.x) <= 120) continue
      for (let j = 0; j < i; j++) {
        const neighbor = bySize[j]
        if (neighbor.radius < 2) continue
        const distance = Math.hypot((bubble.x - neighbor.x) / 0.95, bubble.y - neighbor.y)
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
  function draw(seconds: number, immediate = false) {
    ctx.fillStyle = '#000'
    ctx.fillRect(-207, -252.5, 414, 505)
    const blend = immediate ? 1 : -Math.expm1(-seconds / 0.032)
    const resting = !dragging && x === goalX && y === goalY
    animating = false
    positions().forEach((point, i) => {
      const hiddenAtEdge = Math.abs(point.x) > 120 || Math.abs(point.y) > 150
      const threshold = hiddenAtEdge ? 3 : 2
      // Fade out the last few pixels instead of removing a visible disk.
      if (resting) {
        point.x = Math.round(point.x)
        point.y = Math.round(point.y)
        point.radius = point.radius < threshold ? 0 : Math.floor(point.radius)
      } else {
        point.radius *= T.MathUtils.smoothstep(point.radius, threshold - 0.5, threshold + 1)
      }
      const bubble = displayed[i]
      for (const key of ['x', 'y', 'radius'] as const) {
        const delta = point[key] - bubble[key]
        if (Math.abs(delta) < 0.015 || immediate) bubble[key] = point[key]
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
      normalPose[i] = { x, y, radius }
      if (radius < 0.1) return
      ctx.beginPath()
      ctx.ellipse(x, y, radius * 0.95, radius, 0, 0, 2 * Math.PI)
      ctx.fillStyle = grid[editor.order[i]].color
      ctx.fill()
      if (i === pressedIcon && pressAmount > 0) {
        ctx.fillStyle = `rgb(0 0 0 / ${0.3 * pressAmount})`
        ctx.fill()
      }
    })
    texture.needsUpdate = true
  }

  draw(0, true)
  return {
    texture,
    get editing() {
      return editor.active
    },
    scrollEditor(amount: number) {
      editor.scroll(amount)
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
      if (editor.active) {
        editor.press({ x: px, y: py })
        return
      }
      if (editProgress > 0) return
      pressedIcon = -1
      let largest = 0
      displayed.forEach((bubble, i) => {
        if (
          bubble.radius > largest &&
          bubble.radius >= 2 &&
          Math.hypot((px - bubble.x) / 0.95, py - bubble.y) <= bubble.radius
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
      if (editor.active) {
        editor.release(commit)
        return
      }
      pressTarget = 0
      animating = true
      if (!dragging || !editor.order.length) return
      // Choose both axes from one occupied honeycomb slot, including partial rows.
      const distance = (node: (typeof grid)[number]) =>
        Math.hypot(node.x + x, node.row * 80 - halfHeight + y)
      const node = grid
        .slice(0, editor.order.length)
        .reduce((a, b) => (distance(a) <= distance(b) ? a : b))
      goalX = -node.x
      goalY = halfHeight - node.row * 80
      animating = true
      dragging = false
    },
    update(seconds: number, reducedMotion: boolean) {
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
