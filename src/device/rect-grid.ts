import { motion, still } from './rect-surface.json'

// Nominal travel near the center in screen pixels per logical slot.
export const rectPitch = { x: 114, y: 106 }

type Curve = 'smooth' | 'monotone' | 'straightCenter'

function smoothstep(t: number) {
  return t * t * (3 - 2 * t)
}

// Both curves are cubic Hermite splines. Only the slope at each knot differs.
function slope(left: number, right: number, curve: Curve) {
  if (curve !== 'monotone') return (left + right) / 2
  // At a turn, flatten the tangent to avoid overshooting either neighbor.
  return left * right <= 0 ? 0 : (2 * left * right) / (left + right)
}

function spline(position: number, curve: Curve, at: (index: number) => number) {
  const i = Math.floor(position)
  const t = position - i
  const a = at(i)
  if (t === 0) return a
  const b = at(i + 1)
  const delta = b - a

  // A straight central half column keeps vertical drags from swaying.
  if (curve === 'straightCenter' && i === 0) return t * b
  const start = curve === 'straightCenter' && i === 1 ? a : slope(a - at(i - 1), delta, curve)
  const end = slope(delta, at(i + 2) - b, curve)
  return a + delta * smoothstep(t) + t * (1 - t) * ((1 - t) * start - t * end)
}

// Both profiles cover the same quadrant: 2.5 columns by 3.5 rows.
export function rectBubble(column: number, row: number, moving = false) {
  const grid = moving ? motion : still
  const u = Math.min(Math.abs(column) / 2.5, 1) * (grid.x[0].length - 1)
  const v = Math.min(Math.abs(row) / 3.5, 1) * (grid.x.length - 1)

  // Interpolate each row horizontally, then blend those results vertically.
  // Across the origin, only the coordinate along the reflected axis changes sign.
  function sample(
    key: keyof typeof grid,
    horizontal: Curve = 'smooth',
    vertical: Curve = 'smooth',
  ) {
    const field = grid[key]
    return spline(v, moving ? vertical : 'smooth', (j) => {
      const values = field[Math.min(Math.abs(j), field.length - 1)]
      const value = spline(u, moving ? horizontal : 'smooth', (i) => {
        const n = values[Math.min(Math.abs(i), values.length - 1)]
        return i < 0 && key === 'x' ? -n : n
      })
      return j < 0 && key === 'y' ? -value : value
    })
  }

  // Fade the smallest icons over the last pixel of radius.
  const radius = Math.max(0, sample('radius'))
  const fade = smoothstep(Math.max(0, Math.min(1, radius - 2.55)))
  return {
    x: Math.sign(column) * sample('x', 'straightCenter', 'monotone'),
    y: Math.sign(row) * sample('y', 'monotone'),
    radius: radius * fade,
  }
}
