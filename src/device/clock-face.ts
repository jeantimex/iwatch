import { shapeTransitionSeconds } from './round-grid'
import { readPreference, savePreference } from '../preferences'

import dialUrl from '../assets/simple-dial.png'

const dialPlate = new Image()
dialPlate.src = dialUrl
const styles = ['Minimal', 'Hour marks', 'Minute track']

export function drawDial(ctx: CanvasRenderingContext2D, radius: number, style: number, now: Date) {
  ctx.save()
  // Coordinates are in reference-image pixels, with the pivot at the origin.
  ctx.scale(radius / 157, radius / 157)
  if (style === 2 && dialPlate.complete && dialPlate.naturalWidth) {
    ctx.drawImage(dialPlate, -160, -160, 320, 320)
  } else if (style > 0) {
    ctx.strokeStyle = '#b3b3b3'
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    for (let i = 0; i < 12; i++) {
      ctx.save()
      ctx.rotate(i * Math.PI / 6)
      ctx.beginPath()
      ctx.moveTo(0, -105)
      ctx.lineTo(0, -128)
      ctx.stroke()
      ctx.restore()
    }
  }

  function stroke(from: number, to: number, width: number, color: string) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(0, -from)
    ctx.lineTo(0, -to)
    ctx.stroke()
  }
  function hand(turn: number, tip: number) {
    ctx.save()
    ctx.rotate(2 * Math.PI * turn)
    ctx.lineCap = 'round'
    stroke(0, 26, 4, '#fff')
    stroke(23, tip - 6.5, 13, '#fff')
    ctx.restore()
  }
  const seconds = now.getSeconds()
  const minutes = now.getMinutes() + seconds / 60
  hand((now.getHours() + minutes / 60) / 12, 84)
  hand(minutes / 60, 145)
  ctx.rotate(2 * Math.PI * seconds / 60)
  ctx.lineCap = 'butt'
  stroke(-26, 157, 1.6, '#f76a48')
  for (const [r, color] of [[6.8, '#e0d7d4'], [5.7, '#f76a48'], [2.9, '#080808']] as const) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, 2 * Math.PI)
    ctx.fill()
  }
  ctx.restore()
}

// Retarget from the last painted value so a second gesture can reverse mid-flight.
function animatedValue(initial: number) {
  let value = initial, from = initial, target = initial, elapsed = 0
  return {
    get value() { return value },
    snap(next: number) { value = from = target = next },
    update(next: number, seconds: number, reducedMotion: boolean) {
      if (next !== target) {
        from = value
        target = next
        elapsed = 0
      }
      const previous = value
      elapsed += seconds
      const t = reducedMotion ? 1 : Math.min(1, elapsed / shapeTransitionSeconds)
      value = t === 1 ? target : from + (target - from) * t * t * (3 - 2 * t)
      return value !== previous
    },
  }
}

export function makeClockFace() {
  const saved = styles.indexOf(readPreference('simple-style') ?? '')
  let selected = saved >= 0 ? saved : styles.indexOf('Minute track')
  let preview = selected
  let mode: 'closed' | 'face' | 'picker' = 'closed'
  let dx = 0, dy = 0, held = false
  const page = animatedValue(selected)
  const picker = animatedValue(0)
  const size = animatedValue(0)
  let pageAtPress = selected, pagePitch = 1
  let lastSecond = -1

  return {
    get active() { return mode !== 'closed' },
    toggle() {
      mode = mode === 'closed' ? 'face' : 'closed'
      picker.snap(0)
      page.snap(selected)
      size.snap(0)
      preview = selected
      lastSecond = -1
    },
    press() {
      dx = dy = 0
      held = false
      pageAtPress = page.value
    },
    hold() {
      if (mode !== 'face') return
      mode = 'picker'
      preview = selected
      held = true
      lastSecond = -1
    },
    pan(x: number, y: number) {
      dx += x
      dy += y
      if (mode === 'picker') {
        page.snap(Math.max(0, Math.min(styles.length - 1, pageAtPress - dx / pagePitch)))
        lastSecond = -1
      }
    },
    release(commit: boolean) {
      if (commit && mode === 'picker') {
        if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy)) {
          preview = Math.max(0, Math.min(styles.length - 1, preview - Math.sign(dx)))
        } else if (!held && Math.hypot(dx, dy) < 12) {
          selected = preview
          savePreference('simple-style', styles[selected])
          mode = 'face'
        }
      }
      dx = dy = 0
      lastSecond = -1
    },
    draw(ctx: CanvasRenderingContext2D, width: number, height: number, diameterRatio: number, seconds: number, reducedMotion: boolean) {
      const now = new Date()
      const targetRadius = Math.min(width, height) * diameterRatio / 2
      if (!size.value) size.snap(targetRadius)
      const resized = size.update(targetRadius, seconds, reducedMotion)
      const zoomed = picker.update(mode === 'picker' ? 1 : 0, seconds, reducedMotion)
      const scrolled = dx === 0 && page.update(preview, seconds, reducedMotion)
      if (!resized && !zoomed && !scrolled && lastSecond === now.getSeconds()) return false
      lastSecond = now.getSeconds()
      ctx.fillStyle = '#000'
      ctx.fillRect(-ctx.canvas.width / 2, -ctx.canvas.height / 2, ctx.canvas.width, ctx.canvas.height)
      const mix = picker.value
      if (mix === 0 && mode === 'face') {
        drawDial(ctx, size.value, selected, now)
      } else {
        const radius = size.value * 0.81 / diameterRatio
        pagePitch = radius * 1.65
        const pitch = size.value * 2.3 * (1 - mix) + pagePitch * mix
        for (let i = 0; i < styles.length; i++) {
          ctx.save()
          ctx.translate((i - page.value) * pitch, 0)
          ctx.globalAlpha = mix
          ctx.strokeStyle = '#545458'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.roundRect(-radius * 0.69, -radius * 0.70, radius * 1.38, radius * 1.40, radius * 0.22)
          ctx.stroke()
          ctx.globalAlpha = i === preview ? 1 : mix
          drawDial(ctx, size.value * (1 - mix) + radius * 0.64 * mix, i, now)
          ctx.restore()
        }
        ctx.save()
        ctx.globalAlpha = mix
        ctx.textAlign = 'center'
        ctx.fillStyle = '#fff'
        ctx.font = '600 20px system-ui'
        ctx.fillText('Simple', 0, -radius * 0.81)
        ctx.font = '17px system-ui'
        ctx.fillText(styles[preview], 0, radius * 0.91)
        ctx.restore()
      }
      return true
    },
    invalidate() { lastSecond = -1 },
  }
}
