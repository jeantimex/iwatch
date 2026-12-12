import { motion, still } from './rect-surface.json'

// Screen pixels of drag per logical slot.
export const rectPitch = { x: 114, y: 106 }

type Curve = 'smooth' | 'monotone' | 'straightCenter'

function smoothstep(t: number) {
  return t * t * (3 - 2 * t)
}

function slope(curve: Curve, knot: number, a: number, b: number) {
  // Match the center's slope at the first half column to keep that segment straight.
  if (curve === 'straightCenter' && knot === 1) return a
  if (curve !== 'monotone') return (a + b) / 2
  return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
}

// Interpolate one line. Only offsets along this axis change sign at the origin.
function interpolate(position: number, curve: Curve, odd: boolean, read: (i: number) => number) {
  const i = Math.floor(position)
  const t = position - i
  const a = read(i)
  if (t === 0) return a
  const b = read(i + 1)
  const d = b - a
  const prev = i ? read(i - 1) : odd ? -b : b
  const start = slope(curve, i, a - prev, d)
  const end = slope(curve, i + 1, d, read(i + 2) - b)
  return a + d * smoothstep(t) + t * (1 - t) * ((1 - t) * start - t * end)
}

function project(
  grid: typeof motion,
  column: number,
  row: number,
  horizontalX: Curve = 'smooth',
  across: Curve = 'smooth',
) {
  // Both grids span the same quadrant, with different sample spacing.
  const lastX = grid.x[0].length - 1
  const lastY = grid.x.length - 1
  const u = Math.min(Math.abs(column) * (lastX / 2.5), lastX)
  const v = Math.min(Math.abs(row) * (lastY / 3.5), lastY)

  function sample(key: keyof typeof grid, horizontal: Curve, vertical: Curve) {
    return interpolate(v, vertical, key === 'y', (j) => {
      const values = grid[key][Math.min(j, lastY)]
      return interpolate(u, horizontal, key === 'x', (i) => values[Math.min(i, lastX)])
    })
  }

  const r = Math.max(0, sample('radius', 'smooth', 'smooth'))
  return {
    x: Math.sign(column) * sample('x', horizontalX, across),
    y: Math.sign(row) * sample('y', across, 'smooth'),
    radius: r * smoothstep(Math.max(0, Math.min(1, r - 2.55))),
  }
}

// Every snap and crown destination lies on a motion-grid anchor.
export function watchBubble(column: number, row: number) {
  return project(motion, column, row, 'straightCenter', 'monotone')
}

// The comparison page can also inspect off-anchor simulator measurements.
export function calibrationBubble(column: number, row: number) {
  return project(still, column, row)
}
