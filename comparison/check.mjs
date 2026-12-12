import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true },
  appType: 'custom',
})
try {
  const { watchBubble, calibrationBubble } = await server.ssrLoadModule('/src/device/rect-grid.ts')
  const { default: frames } = await server.ssrLoadModule('/comparison/frames.json')
  const { default: slots } = await server.ssrLoadModule('/comparison/slots.json')
  const center = [],
    radius = []
  for (const frame of frames) {
    slots.forEach(([x, y], i) => {
      const p = calibrationBubble(x + frame.pan[0], y + frame.pan[1])
      const ref = frame.circles[i]
      assert.equal(p.radius > 0, Boolean(ref), frame.name + ' slot ' + i)
      if (!ref) return
      center.push(Math.hypot(p.x + 211 - ref[0], p.y + 257 - ref[1]))
      radius.push(Math.abs(p.radius - ref[2]))
    })
  }
  const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length
  console.table({
    center: { n: center.length, mean: mean(center), max: Math.max(...center) },
    radius: { n: radius.length, mean: mean(radius), max: Math.max(...radius) },
  })
  assert(Math.max(...center) < 0.5 && Math.max(...radius) < 0.5)
  // Every nearest-neighbor direction follows from these three by symmetry.
  let gap = Infinity
  for (let i = -100; i <= 100; i++)
    for (let j = -140; j <= 140; j++) {
      const x = i / 40,
        y = j / 40
      const p = calibrationBubble(x, y)
      assert(Number.isFinite(p.x + p.y + p.radius))
      if (!p.radius) continue
      assert(Math.abs(p.x) + p.radius <= 211 && Math.abs(p.y) + p.radius <= 257)
      for (const [dx, dy] of [
        [1, 0],
        [0.5, 1],
        [0, 2],
      ]) {
        const q = calibrationBubble(x + dx, y + dy)
        if (q.radius) gap = Math.min(gap, Math.hypot(q.x - p.x, q.y - p.y) - p.radius - q.radius)
      }
    }
  console.log('Minimum sampled gap', gap)
  assert(gap >= 0)

  // Equal 1/40-slot steps should not produce sudden changes of speed.
  let worst = 0
  for (let i = -100; i <= 100; i++) {
    for (let j = -140; j <= 140; j++) {
      const at = (dx, dy) => watchBubble((i + dx) / 40, (j + dy) / 40)
      const p = at(0, 0)
      if (i % 20 === 0 && j % 40 === 0) assert.deepEqual(p, calibrationBubble(i / 40, j / 40))
      if (!p.radius) continue
      for (const q of [at(40, 0), at(20, 40)]) {
        if (q.radius) assert(Math.hypot(q.x - p.x, q.y - p.y) >= q.radius + p.radius)
      }
      if (p.radius < 10) continue
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
      ]) {
        const a = at(-dx, -dy),
          b = at(dx, dy)
        assert(dx ? b.x > a.x : b.y > a.y)
        worst = Math.max(worst, Math.hypot(a.x + b.x - 2 * p.x, a.y + b.y - 2 * p.y))
      }
    }
  }
  console.log('Maximum change in motion per step', worst)
  assert(worst < 0.2)

  // On either side of the center a straight drag should bend inward once,
  // never weave back out. Beyond the core the small rim icons fan out again.
  for (let i = 0; i <= 60; i++) {
    for (let j = 0; j <= 80; j++) {
      const point = watchBubble(i / 40, j / 40)
      if (i) assert(point.y <= watchBubble((i - 1) / 40, j / 40).y + 1e-8, 'Vertical bob')
      if (j) assert(point.x <= watchBubble(i / 40, (j - 1) / 40).x + 1e-8, 'Horizontal sway')
    }
  }
} finally {
  await server.close()
}
