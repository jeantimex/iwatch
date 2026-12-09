// Geometry and motion ported from ElenixOS eos_bubble_grid.c (Apache-2.0).
// This TypeScript port uses floating-point texture coordinates and Canvas rendering.
import * as T from 'three'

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
const horizontal = { extent: Math.max(...grid.map((node) => Math.abs(node.x))), step: 46 }
const vertical = { extent: halfHeight, step: 78 }
type Axis = typeof horizontal

function snap(offset: number, { extent, step }: Axis) {
  return clamp(Math.sign(offset) * Math.round(Math.abs(offset) / step) * step, -extent, extent)
}

function drag(offset: number, axis: Axis) {
  const limit = axis.extent + Math.min(180, 48 + 0.7 * axis.extent)
  const excess = Math.abs(offset) - limit
  if (excess > 0) return Math.sign(offset) * (limit + excess / (1 + excess / 20))
  const correction = snap(offset, axis) - offset
  return Math.abs(correction) <= 118 ? offset + correction * 0.02 : offset
}

function settle(offset: number, velocity: number, goal: number): [number, number] {
  velocity *= 0.92
  offset += velocity
  const correction = goal - offset
  if (correction) {
    const far = Math.abs(correction) > 118
    velocity = velocity * 0.1 + correction * (far ? 0.22 : 0.04)
    offset += correction * (far ? 0.165 : 0.04)
    if (Math.abs(correction) < 0.6 && Math.abs(velocity) < 0.35) return [goal, 0]
  }
  return [offset, Math.abs(velocity) < 0.05 ? 0 : velocity]
}

function compact(value: number, core: number) {
  const excess = Math.max(0, Math.abs(value) - core)
  return value - Math.sign(value) * excess * 0.55 * Math.min(1, excess / 120)
}

function visual(x: number, y: number) {
  const dx = Math.abs(x),
    dy = Math.abs(y)
  let edge = 0
  if (dx > 120 || dy > 150) {
    edge = dx > 70 && dy > 100 ? Math.hypot(dx - 70, dy - 100) - 50 : Math.max(dx - 120, dy - 150)
  }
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

  let goalX = 0,
    goalY = 0
  let x = 0,
    y = 0,
    vx = 0,
    vy = 0,
    accumulated = 0
  let down = false,
    pressed = -1,
    progress = 0,
    target = 0
  let travelX = 0,
    travelY = 0
  function positions() {
    const points = grid.map((node) => visual(node.x + x, node.row * 80 - halfHeight + y))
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
  function draw() {
    ctx.fillStyle = '#000'
    ctx.fillRect(-207, -252.5, 414, 505)
    const points = positions()
    points.forEach(({ x, y, radius: layoutRadius }, i) => {
      const radius = Math.floor(layoutRadius)
      if (radius < 2 || (radius === 2 && (Math.abs(x) > 120 || Math.abs(y) > 150))) return
      ctx.beginPath()
      ctx.ellipse(Math.round(x), Math.round(y), radius * 0.95, radius, 0, 0, 2 * Math.PI)
      ctx.fillStyle = grid[i].color
      ctx.fill()
      if (i === pressed && progress > 0) {
        ctx.fillStyle = `rgb(0 0 0 / ${0.3 * progress})`
        ctx.fill()
      }
    })
    texture.needsUpdate = true
  }

  function tick() {
    progress += (target - progress) * (target > progress ? 0.22 : 0.18)
    if (Math.abs(target - progress) < 1 / 256) progress = target
    if (!down && progress === 0) pressed = -1
    if (down) return
    ;[x, vx] = settle(x, vx, goalX)
    ;[y, vy] = settle(y, vy, goalY)
  }

  draw()
  return {
    texture,
    press(uv: T.Vector2) {
      down = true
      vx = vy = travelX = travelY = 0
      const px = (uv.x - 0.5) * texture.repeat.x * canvas.width
      const py = (uv.y - 0.5) * texture.repeat.y * canvas.height
      let best = 0
      pressed = -1
      positions().forEach(({ x, y, radius }, i) => {
        if (radius >= 2 && radius > best && Math.hypot((px - x) / 0.95, py - y) <= radius) {
          pressed = i
          best = radius
        }
      })
      target = Number(pressed >= 0)
    },
    pan(du: number, dv: number) {
      const dx = du * texture.repeat.x * canvas.width
      const dy = dv * texture.repeat.y * canvas.height
      travelX += dx
      travelY += dy
      if (Math.max(Math.abs(travelX), Math.abs(travelY)) > 12) target = 0
      vx = dx
      vy = dy
      x = drag(x + dx, horizontal)
      y = drag(y + dy, vertical)
      draw()
    },
    release(allowTap: boolean) {
      if (!down) return
      const tapped = allowTap && target > 0 && pressed >= 0
      // Choose both axes from one occupied honeycomb slot, including partial rows.
      const distance = (node: (typeof grid)[number]) =>
        Math.hypot(node.x + x, node.row * 80 - halfHeight + y)
      const node = tapped
        ? grid[pressed]
        : grid.reduce((a, b) => (distance(a) <= distance(b) ? a : b))
      goalX = -node.x
      goalY = halfHeight - node.row * 80
      if (tapped) vx = vy = 0
      down = false
      target = 0
    },
    update(seconds: number, reducedMotion: boolean) {
      const moving = !down && (x !== goalX || y !== goalY || vx !== 0 || vy !== 0)
      if (!moving && progress === target) return false
      if (reducedMotion) {
        progress = target
        if (!down) {
          vx = vy = 0
          x = goalX
          y = goalY
        }
      } else {
        accumulated += seconds
        if (accumulated < 0.016) return false
        while (accumulated >= 0.016) {
          tick()
          accumulated -= 0.016
        }
      }
      draw()
      return true
    },
    reset() {
      x = goalX = vx = vy = progress = target = accumulated = 0
      y = goalY = 0
      down = false
      pressed = -1
      draw()
    },
  }
}
