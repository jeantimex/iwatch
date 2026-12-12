import surface from './rect-surface.json'

// Nominal travel near the center in screen pixels per logical slot.
export const rectPitch = { x: 114, y: 106 }

// Uniform Catmull-Rom interpolation passes through the calibrated samples.
function cubic(a: number, b: number, c: number, d: number, t: number) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
}

// Snaps and crown steps land on half columns and whole rows. Reconstruct
// the intermediate centers from these anchors, keeping the rim and size taper.
function anchors(field: number[][]) {
  const rows = field.filter((_, j) => j % 2 === 0).map((row) => row.filter((_, i) => i % 5 === 0))
  for (let j = 1; j < rows.length - 1; j += 2) {
    const above = rows[j - 1],
      below = rows[j + 1]
    rows[j] = rows[j].map((value, i) => {
      // Limit lateral expansion to the fading edge of the display.
      if (field === surface.x) return Math.min(above[i], (above[i] + below[i]) / 2)
      if (field === surface.y) {
        const before = j === 1 ? -below[i] : rows[j - 3][i]
        return cubic(before, above[i], below[i], rows[j + 3]?.[i] ?? below[i], 0.5)
      }
      // Prevent an icon growing then shrinking between similar-sized rows.
      return Math.min(Math.max(above[i], below[i]), Math.max(Math.min(above[i], below[i]), value))
    })
  }
  return rows
}
const motion = { x: anchors(surface.x), y: anchors(surface.y), radius: anchors(surface.radius) }

// Limit the tangent across a drag so a nearly flat segment can't overshoot.
function bend(a: number, b: number, c: number, d: number, t: number) {
  const slope = (x: number, y: number) => (x * y <= 0 ? 0 : (2 * x * y) / (x + y))
  const start = slope(b - a, c - b)
  const end = slope(c - b, d - c)
  return b + (c - b) * t * t * (3 - 2 * t) + t * (1 - t) * ((1 - t) * start - t * end)
}

// Reflect the first neighbor through the axis to keep the slope continuous.
function sample(field: number[][], u: number, v: number, axis?: 'x' | 'y') {
  const i = Math.floor(u)
  const j = Math.floor(v)
  function row(index: number) {
    const values = field[Math.min(Math.abs(index), field.length - 1)]
    // Keep the central half column straight. Match its slope on the next
    // segment so the inward bend of the outer columns cannot pull it sideways.
    if (field === motion.x && i === 0) return u * values[1]
    let left = values[i - 1] ?? (axis === 'x' ? -values[1] : values[1])
    if (field === motion.x && i === 1) left = values[2] - 2 * values[1]
    const interpolate = field === motion.y ? bend : cubic
    const result = interpolate(
      left,
      values[i],
      values[i + 1] ?? values[i],
      values[i + 2] ?? values.at(-1)!,
      u - i,
    )
    return index < 0 && axis === 'y' ? -result : result
  }
  const interpolate = field === motion.x ? bend : cubic
  return interpolate(row(j - 1), row(j), row(j + 1), row(j + 2), v - j)
}

// Input is a staggered slot relative to focus. Output is in 422 × 514 screen pixels.
export function rectBubble(column: number, row: number, moving = false) {
  const grid = moving ? motion : surface
  const u = Math.min(Math.abs(column) * (moving ? 2 : 10), grid.x[0].length - 1)
  const v = Math.min(Math.abs(row) * (moving ? 2 : 4), grid.x.length - 1)
  const radius = sample(grid.radius, u, v)
  const fade = Math.max(0, Math.min(1, radius - 2.55))
  return {
    x: Math.sign(column) * sample(grid.x, u, v, 'x'),
    y: Math.sign(row) * sample(grid.y, u, v, 'y'),
    radius: Math.max(0, radius) * fade * fade * (3 - 2 * fade),
  }
}
