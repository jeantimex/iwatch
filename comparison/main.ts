import { watchBubble, calibrationBubble, rectPitch } from '../src/device/rect-grid'
import frames from './frames.json'
import slots from './slots.json'

const images = import.meta.glob('./references/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})
const reference = document.querySelector('img')!
const circles = document.querySelector<HTMLCanvasElement>('#circles')!
const overlay = document.querySelector<HTMLCanvasElement>('#overlay')!
const difference = document.querySelector<HTMLCanvasElement>('#difference')!.getContext('2d')!
const dots = circles.getContext('2d', { willReadFrequently: true })!
const { width, height } = circles
const mask = new Uint8Array(width * height)
const pixels = difference.createImageData(width, height)
const opacity = document.querySelector('input')!
const nav = document.querySelector('nav')!
const colors = [
  '#56db9c',
  '#9faabf',
  '#6abcf6',
  '#79ddff',
  '#40bcbc',
  '#fc6b88',
  '#fa8059',
  '#c3cad4',
  '#ffce55',
  '#68748c',
  '#a181f1',
  '#ef79ad',
  '#409cfa',
]
let index = 0
let pan = [0, 0]
let dragOrigin: { x: number; y: number; pan: number[] } | undefined

// A reference frame can start between snap positions. Carry its initial
// correction into the drag and fade it over the first half slot.
function projected(column: number, row: number) {
  const [x, y] = frames[index].pan
  const travel = Math.hypot(pan[0] - x, pan[1] - y)
  if (!travel) return calibrationBubble(column + x, row + y)
  const point = watchBubble(column + pan[0], row + pan[1])
  if (travel < 0.5) {
    const start = calibrationBubble(column + x, row + y)
    const anchor = watchBubble(column + x, row + y)
    const t = travel * 2
    const weight = 1 - t * t * (3 - 2 * t)
    for (const key of ['x', 'y', 'radius'] as const)
      point[key] += (start[key] - anchor[key]) * weight
    point.radius = Math.max(0, point.radius)
  }
  return point
}

// Use the measurements to locate each edge, then sample the actual screenshot.
// A local half-brightness threshold keeps dark icons and bright icons comparable.
function readSilhouettes() {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(reference, 0, 0)
  const { data } = ctx.getImageData(0, 0, width, height)
  function brightness(x: number, y: number) {
    const i = 4 * (Math.floor(y) * width + Math.floor(x))
    return Math.max(data[i], data[i + 1], data[i + 2])
  }
  mask.fill(0)
  for (const circle of frames[index].circles) {
    if (!circle) continue
    const [cx, cy, r] = circle
    for (let y = Math.max(0, Math.floor(cy - r - 2)); y < Math.min(height, cy + r + 2); y++) {
      for (let x = Math.max(0, Math.floor(cx - r - 2)); x < Math.min(width, cx + r + 2); x++) {
        const dx = x + 0.5 - cx,
          dy = y + 0.5 - cy
        const d = Math.hypot(dx, dy)
        if (d > r + 2) continue
        // Fill the interior so details in the artwork cannot create holes.
        if (d >= r - 2) {
          const scale = (r - 2) / d
          const inside = brightness(cx + dx * scale, cy + dy * scale)
          if (brightness(x, y) < Math.max(5, inside / 2)) continue
        }
        mask[y * width + x] = 1
      }
    }
  }
}

function drawDifference() {
  const actual = dots.getImageData(0, 0, width, height).data
  let missing = 0,
    extra = 0
  const out = pixels.data
  out.fill(0)
  for (let i = 0; i < mask.length; i++) {
    const offset = 4 * i
    if (actual[offset + 3] >= 128 === Boolean(mask[i])) continue
    if (mask[i]) {
      missing++
      out[offset] = 255
      out[offset + 1] = 100
      out[offset + 2] = 143
    } else {
      extra++
      out[offset] = 67
      out[offset + 1] = 234
      out[offset + 2] = 255
    }
    out[offset + 3] = 255
  }
  difference.putImageData(pixels, 0, 0)
  document.querySelector('#missing')!.textContent = missing.toLocaleString()
  document.querySelector('#extra')!.textContent = extra.toLocaleString()
  document.querySelector('#total')!.textContent = (missing + extra).toLocaleString() + ' px'
}

function draw() {
  const over = overlay.getContext('2d')!
  dots.clearRect(0, 0, 422, 514)
  if (reference.naturalWidth) over.drawImage(reference, 0, 0)
  let count = 0,
    missing = 0,
    extra = 0,
    distance = 0,
    size = 0,
    worst = 0
  slots.forEach(([column, row], i) => {
    const point = projected(column, row)
    const x = point.x + 211,
      y = point.y + 257,
      r = point.radius
    const measured = frames[index].circles[i]
    if (i === 8)
      document.querySelector('#contact')!.textContent =
        'Contacts   (' + x.toFixed(1) + ', ' + y.toFixed(1) + ')   ·   r ' + r.toFixed(1) + ' px'
    if (measured && r > 0) {
      const delta = Math.hypot(x - measured[0], y - measured[1])
      distance += delta
      worst = Math.max(worst, delta)
      size += Math.abs(r - measured[2])
      count++
    } else if (measured) missing++
    else if (r > 0) extra++
    if (!r) return
    for (const ctx of [dots, over]) {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fillStyle = colors[i]
      ctx.globalAlpha = ctx === over ? opacity.valueAsNumber / 100 : 1
      ctx.fill()
      ctx.globalAlpha = 1
    }
    over.strokeStyle = i === 8 ? '#ffce55' : '#00ffff'
    over.stroke()
  })
  drawDifference()
  circles.dataset.frame = frames[index].name
  document.querySelector('#stats')!.textContent = [
    count + ' matches',
    missing + ' missing',
    extra + ' extra',
    'Center mean ' + (distance / (count || 1)).toFixed(2) + ' px',
    'Max ' + worst.toFixed(2) + ' px',
    'Radius mean ' + (size / (count || 1)).toFixed(2) + ' px',
  ].join('  ·  ')
}
function select(next: number) {
  dragOrigin = undefined
  index = (next + frames.length) % frames.length
  const frame = frames[index]
  pan = frame.pan.slice()
  const src = images['./references/' + frame.name + '.png'] as string
  if (reference.getAttribute('src') !== src) reference.src = src
  else draw()
  document.querySelector('#frame')!.textContent = frame.name
  Array.from(nav.children).forEach((button, i) =>
    button.setAttribute('aria-pressed', String(i === index)),
  )
}
frames.forEach(({ name }, i) => {
  const button = document.createElement('button')
  button.textContent = name
  button.onclick = () => select(i)
  nav.append(button)
})
reference.onload = () => {
  readSilhouettes()
  draw()
}
const zoom = document.querySelector<HTMLButtonElement>('#zoom')!
zoom.onclick = (e) => {
  const box = zoom.getBoundingClientRect()
  difference.canvas.style.transformOrigin = e.detail
    ? `${(100 * (e.clientX - box.left)) / box.width}% ${(100 * (e.clientY - box.top)) / box.height}%`
    : 'center'
  zoom.setAttribute('aria-pressed', String(zoom.getAttribute('aria-pressed') !== 'true'))
}
opacity.oninput = draw
document.querySelector<HTMLButtonElement>('#reset')!.onclick = () => select(index)
window.onkeydown = (e) => {
  if (e.target === opacity) return
  if (e.key === 'ArrowRight') select(index + 1)
  if (e.key === 'ArrowLeft') select(index - 1)
}
circles.onpointerdown = (e) => {
  if (!e.isPrimary) return
  circles.setPointerCapture(e.pointerId)
  dragOrigin = { x: e.clientX, y: e.clientY, pan }
}
circles.onpointermove = (e) => {
  if (!dragOrigin || !circles.hasPointerCapture(e.pointerId)) return
  pan = [
    dragOrigin.pan[0] + ((e.clientX - dragOrigin.x) * 422) / circles.clientWidth / rectPitch.x,
    dragOrigin.pan[1] + ((e.clientY - dragOrigin.y) * 514) / circles.clientHeight / rectPitch.y,
  ]
  draw()
}
select(0)
