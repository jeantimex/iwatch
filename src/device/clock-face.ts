import { shapeTransitionSeconds } from './round-grid'
import { readPreference, savePreference } from '../preferences'

import dialUrl from '../assets/simple-dial.png'

const dialPlate = new Image()
dialPlate.src = dialUrl
interface FaceOption {
  id: string
  name: string
  style: string
  background?: string
  draw(ctx: CanvasRenderingContext2D, radius: number, now: Date): void
}

const simpleFaces: FaceOption[] = ['Minimal', 'Hour marks', 'Minute track'].map((style, index) => ({
  id: ['simple-minimal', 'simple-hour', 'simple-minute'][index],
  name: 'Simple',
  style,
  draw: (ctx, radius, now) => drawDial(ctx, radius, index, now),
}))

const colors = [
  ['Blue', '#2293f9'], ['Indigo', '#5856d6'], ['Purple', '#af52de'], ['Pink', '#ff375f'],
  ['Red', '#ed3536'], ['Orange', '#ff9500'], ['Yellow', '#eeb800'], ['Green', '#34b759'],
  ['Teal', '#30b0ad'],
] as const

const colorTemplate: FaceOption = {
  id: 'color-blue',
  name: 'Color',
  style: 'Blue',
  background: '#2293f9',
  draw(ctx, radius, now) {
    ctx.save()
    // In the reference the second hand spans 157 px on a 350 px wide field.
    ctx.scale(radius / 157, radius / 157)
    ctx.shadowColor = 'rgba(0,0,0,0.32)'
    ctx.shadowBlur = radius * 0.018
    ctx.shadowOffsetY = radius * 0.006
    drawHands(ctx, now, '#ff870a')
    ctx.restore()
  },
}

function paintFace(ctx: CanvasRenderingContext2D, face: FaceOption, radius: number, now: Date,
  width: number, height: number, round: boolean, borderOpacity = 0) {
  const outline = new Path2D()
  if (round) outline.arc(0, 0, Math.min(width, height) / 2, 0, 2 * Math.PI)
  else outline.roundRect(-width / 2, -height / 2, width, height, Math.min(width, height) * 0.23)
  if (face.background) {
    ctx.fillStyle = face.background
    ctx.fill(outline)
  }
  face.draw(ctx, radius, now)
  if (borderOpacity > 0) {
    ctx.strokeStyle = `rgb(84 84 88 / ${borderOpacity})`
    ctx.lineWidth = 2
    ctx.stroke(outline)
  }
}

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

  drawHands(ctx, now, '#f76a48')
  ctx.restore()
}

function drawHands(ctx: CanvasRenderingContext2D, now: Date, secondColor: string) {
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
  stroke(-26, 157, 1.6, secondColor)
  for (const [r, color] of [[6.8, '#e0d7d4'], [5.7, secondColor], [2.9, '#080808']] as const) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, 2 * Math.PI)
    ctx.fill()
  }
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
  const savedColor = readPreference('clock-color')
  let colorIndex = Math.max(0, colors.findIndex(([name]) => name === savedColor))
  const colorFace = { ...colorTemplate, background: colors[colorIndex][1] }
  const faces = [...simpleFaces, colorFace]
  const savedId = readPreference('clock-face')
  const savedStyle = readPreference('simple-style') ?? 'Minute track'
  let selected = faces.findIndex(face => face.id === savedId)
  if (selected < 0) selected = faces.findIndex(face => face.name === 'Simple' && face.style === savedStyle)
  if (selected < 0) selected = faces.findIndex(face => face.id === 'simple-minute')
  let preview = selected
  let mode: 'closed' | 'face' | 'picker' | 'color' = 'closed'
  let editButtonY = 0, editButtonRadius = 0, pressedEdit = false
  let dx = 0, dy = 0, held = false
  const page = animatedValue(selected)
  const picker = animatedValue(0)
  const size = animatedValue(0)
  let pageAtPress = selected, pagePitch = 1
  let lastSecond = -1

  return {
    get active() { return mode !== 'closed' },
    get editingColor() { return mode === 'color' },
    turnColor(steps: number) {
      colorIndex = Math.max(0, Math.min(colors.length - 1, colorIndex + steps))
      colorFace.background = colors[colorIndex][1]
      lastSecond = -1
    },
    saveColor() {
      savePreference('clock-color', colors[colorIndex][0])
      mode = 'picker'
      lastSecond = -1
    },
    toggle() {
      mode = mode === 'closed' ? 'face' : 'closed'
      picker.snap(0)
      page.snap(selected)
      size.snap(0)
      preview = selected
      lastSecond = -1
    },
    press(x: number, y: number) {
      pressedEdit = mode === 'picker' && faces[preview] === colorFace &&
        Math.abs(x) <= editButtonRadius * 2.2 && Math.abs(y - editButtonY) <= editButtonRadius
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
        page.snap(Math.max(0, Math.min(faces.length - 1, pageAtPress - dx / pagePitch)))
        lastSecond = -1
      }
    },
    release(commit: boolean) {
      if (commit && mode === 'picker') {
        if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy)) {
          preview = Math.max(0, Math.min(faces.length - 1, preview - Math.sign(dx)))
        } else if (!held && Math.hypot(dx, dy) < 12 && pressedEdit) {
          mode = 'color'
        } else if (!held && Math.hypot(dx, dy) < 12) {
          selected = preview
          savePreference('clock-face', faces[selected].id)
          if (faces[selected].name === 'Simple') savePreference('simple-style', faces[selected].style)
          mode = 'face'
        }
      }
      dx = dy = 0
      lastSecond = -1
    },
    draw(ctx: CanvasRenderingContext2D, width: number, height: number, diameterRatio: number, seconds: number, reducedMotion: boolean, round: boolean) {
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
      if (mode === 'color') {
        const unit = Math.min(width, height)
        const scale = unit * 0.61 / Math.max(width, height)
        ctx.save()
        ctx.translate(-unit * 0.055, 0)
        paintFace(ctx, colorFace, size.value * scale, now, width * scale, height * scale, round)
        ctx.restore()
        const first = Math.min(Math.max(colorIndex - 2, 0), colors.length - 5)
        for (let i = first; i < first + 5; i++) {
          ctx.beginPath()
          ctx.arc(unit * 0.34, (i - first - 2) * unit * 0.076, unit * 0.024, 0, 2 * Math.PI)
          ctx.fillStyle = colors[i][1]
          ctx.fill()
          if (i === colorIndex) {
            ctx.strokeStyle = '#fff'
            ctx.lineWidth = 2
            ctx.stroke()
          }
        }
        ctx.save()
        ctx.fillStyle = '#fff'
        ctx.textAlign = 'center'
        ctx.font = '600 19px system-ui'
        ctx.fillText('Color', 0, -unit * 0.35)
        ctx.font = '18px system-ui'
        ctx.fillText(colors[colorIndex][0], 0, unit * 0.39)
        ctx.restore()
      } else if (mix === 0 && mode === 'face') {
        paintFace(ctx, faces[selected], size.value, now, width, height, round)
      } else {
        const radius = size.value * 0.81 / diameterRatio
        pagePitch = radius * 1.65
        const pitch = size.value * 2.3 * (1 - mix) + pagePitch * mix
        const longestSide = round ? Math.min(width, height) : Math.max(width, height)
        const scale = 1 - mix + mix * radius * 1.4 / longestSide
        for (let i = 0; i < faces.length; i++) {
          ctx.save()
          ctx.translate((i - page.value) * pitch, 0)
          ctx.globalAlpha = i === preview ? 1 : mix
          paintFace(ctx, faces[i], size.value * scale, now, width * scale, height * scale, round, mix)
          ctx.restore()
        }
        ctx.save()
        ctx.globalAlpha = mix
        ctx.textAlign = 'center'
        ctx.fillStyle = '#fff'
        ctx.font = '600 20px system-ui'
        ctx.fillText(faces[preview].name, 0, -radius * 0.81)
        ctx.font = '17px system-ui'
        if (faces[preview] === colorFace) {
          editButtonY = radius * 0.91
          editButtonRadius = radius * 0.12
          ctx.beginPath()
          ctx.roundRect(-editButtonRadius * 2.2, editButtonY - editButtonRadius,
            editButtonRadius * 4.4, editButtonRadius * 2, editButtonRadius)
          ctx.fillStyle = '#353538'
          ctx.fill()
          ctx.fillStyle = '#fff'
          ctx.textBaseline = 'middle'
          ctx.fillText('Edit', 0, editButtonY)
        } else ctx.fillText(faces[preview].style, 0, radius * 0.91)
        ctx.restore()
      }
      return true
    },
    invalidate() { lastSecond = -1 },
  }
}
