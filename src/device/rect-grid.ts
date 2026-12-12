import { anchors, still } from './rect-surface.json'

// Screen pixels of drag per logical slot.
export const rectPitch = { x: 114, y: 106 }

function smoothstep(t: number) {
  return t * t * (3 - 2 * t)
}

// A mirrored size or cross-axis offset has zero slope at the origin.
// An offset along its own axis passes straight through it.
type Slope = (i: number, left: number, right: number) => number
const even: Slope = (i, left, right) => (i === 0 ? 0 : (left + right) / 2)
const odd: Slope = (i, left, right) => (i === 0 ? right : (left + right) / 2)

// Keep the first half column straight and flatten cross-axis turns.
const straightCenter: Slope = (i, left, right) => (i === 1 ? left : odd(i, left, right))
const monotone: Slope = (_, left, right) =>
  left * right <= 0 ? 0 : (2 * left * right) / (left + right)

function interpolate(position: number, slope: Slope, read: (i: number) => number) {
  const i = Math.floor(position)
  const t = position - i
  const a = read(i)
  if (t === 0) return a
  const b = read(i + 1)
  const d = b - a
  const start = slope(i, i ? a - read(i - 1) : 0, d)
  const end = slope(i + 1, d, read(i + 2) - b)
  return a + d * smoothstep(t) + t * (1 - t) * ((1 - t) * start - t * end)
}

// Rows 0, 1, 2 and 3 need three midpoints. The rim at 3.5 is already in place.
function halfRows(rows: number[][], midpoint: (j: number, i: number) => number) {
  return rows.flatMap((row, j) =>
    j < rows.length - 2 ? [row, row.map((_, i) => midpoint(j, i))] : [row],
  )
}

const x = anchors.x.map((row) => [0, ...row])
const y = [anchors.y[0].map(() => 0), ...anchors.y]
const motion = {
  x: halfRows(x, (j, i) => Math.min(x[j][i], (x[j][i] + x[j + 1][i]) / 2)),
  y: halfRows(y, (j, i) => interpolate(j + 0.5, odd, (k) => y[Math.min(k, y.length - 2)][i])),
  radius: anchors.radius.map((row) => [...row, 0]),
}

function project(
  grid: typeof motion,
  column: number,
  row: number,
  horizontalX = odd,
  across = even,
) {
  const lastX = grid.x[0].length - 1
  const lastY = grid.x.length - 1
  const u = Math.min(Math.abs(column) * (lastX / 2.5), lastX)
  const v = Math.min(Math.abs(row) * (lastY / 3.5), lastY)

  function sample(field: number[][], horizontal: Slope, vertical: Slope) {
    return interpolate(v, vertical, (j) => {
      const values = field[Math.min(j, lastY)]
      return interpolate(u, horizontal, (i) => values[Math.min(i, lastX)])
    })
  }

  const r = Math.max(0, sample(grid.radius, even, even))
  return {
    x: Math.sign(column) * sample(grid.x, horizontalX, across),
    y: Math.sign(row) * sample(grid.y, across, odd),
    radius: r * smoothstep(Math.max(0, Math.min(1, r - 2.55))),
  }
}

export function watchBubble(column: number, row: number) {
  return project(motion, column, row, straightCenter, monotone)
}

export function calibrationBubble(column: number, row: number) {
  return project(still, column, row)
}
