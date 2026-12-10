import { shapeTransitionSeconds } from './round-grid'
import { readPreference, savePreference } from '../preferences'

import { htmlDial, WatchHTML } from './watch-html'

interface FaceOption {
  id: string
  name: string
  style: string
  background?: string
  dialStyle: number
}

const simpleFaces: FaceOption[] = ['Minimal', 'Hour marks', 'Minute track'].map((style, index) => ({
  id: ['simple-minimal', 'simple-hour', 'simple-minute'][index],
  name: 'Simple',
  style,
  dialStyle: index,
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
  dialStyle: 0,
}

function drawButton(ctx: WatchHTML, label: string, y: number, width: number, height: number, color = '#303033') {
  ctx.button(label, 0, y, width, height, color)
}

function paintFace(ctx: WatchHTML, face: FaceOption, radius: number, now: Date,
  width: number, height: number, round: boolean, borderOpacity = 0) {
  if (round) width = height = Math.min(width, height)
  const el = ctx.place('article', 'watch-face', -width/2, -height/2, width, height)
  el.setAttribute('aria-label', face.name)
  el.style.background = face.background ?? 'transparent'
  el.style.borderRadius = round ? '50%' : Math.min(width, height) * 0.23 + 'px'
  el.style.outline = borderOpacity ? '2px solid rgb(84 84 88 / ' + borderOpacity + ')' : ''
  htmlDial(el, radius, face.dialStyle, now, face.background ? '#ff870a' : '#f76a48')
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
  const colorFace = { ...colorTemplate, background: colors.find(([name]) => name === savedColor)?.[1] ?? colors[0][1] }
  const faces: FaceOption[] = [...simpleFaces, colorFace]
  const gallery = [simpleFaces[2], colorTemplate]
  const savedId = readPreference('clock-face')
  const savedStyle = readPreference('simple-style') ?? 'Minute track'
  let selected = faces.findIndex(face => face.id === savedId)
  if (selected < 0) selected = faces.findIndex(face => face.name === 'Simple' && face.style === savedStyle)
  if (selected < 0) selected = faces.findIndex(face => face.id === 'simple-minute')
  try {
    const saved = JSON.parse(readPreference('clock-collection') ?? 'null')
    if (Array.isArray(saved?.faces)) {
      const restored: FaceOption[] = []
      for (const entry of saved.faces) {
        const template = [...simpleFaces, colorTemplate].find(face => face.id === entry?.id)
        if (template) restored.push(template.background
          ? { ...template, background: colors.find(([, hex]) => hex === entry.background)?.[1] ?? colors[0][1] }
          : template)
      }
      faces.splice(0, faces.length, ...restored)
      selected = Number.isInteger(saved.selected) ? Math.max(0, Math.min(saved.selected, faces.length - 1)) : 0
    }
  } catch { /* Use the original collection for older or unreadable preferences. */ }
  let preview = selected
  let mode: 'closed' | 'face' | 'picker' | 'edit' | 'gallery' | 'remove' = 'closed'
  let galleryIndex = 0
  let pressX = 0, pressY = 0, unit = 400
  let editButtonY = 0, editButtonRadius = 0, pressedEdit = false
  let dx = 0, dy = 0, held = false
  const page = animatedValue(selected)
  const picker = animatedValue(0)
  const editor = animatedValue(0)
  const size = animatedValue(0)
  let pageAtPress = selected, pagePitch = 1
  let lastSecond = -1

  function persist() {
    savePreference('clock-collection', JSON.stringify({
      selected, faces: faces.map(({ id, background }) => ({ id, background })),
    }))
  }

  function enterGallery() {
    galleryIndex = 0
    mode = 'gallery'
    lastSecond = -1
  }

  function selectPreview() {
    if (!faces[preview]) return enterGallery()
    selected = preview
    savePreference('clock-face', faces[selected].id)
    if (faces[selected].name === 'Simple') savePreference('simple-style', faces[selected].style)
    mode = 'face'
    persist()
    lastSecond = -1
  }

  return {
    get active() { return mode !== 'closed' },
    get editingFace() { return mode === 'edit' },
    turnOption(steps: number) {
      const face = faces[preview]
      if (face.background) {
        const index = colors.findIndex(([, hex]) => hex === face.background)
        face.background = colors[Math.max(0, Math.min(colors.length - 1, index + steps))][1]
      } else {
        const index = simpleFaces.findIndex(option => option.id === face.id)
        faces[preview] = simpleFaces[Math.max(0, Math.min(simpleFaces.length - 1, index + steps))]
      }
      lastSecond = -1
    },
    handlePickerCrown() {
      if (mode === 'edit' || mode === 'gallery' || mode === 'remove') {
        persist()
        mode = 'picker'
        lastSecond = -1
      } else if (mode === 'picker') {
        selectPreview()
      } else return false
      return true
    },
    toggle() {
      if (mode === 'closed') mode = faces.length ? 'face' : 'picker'
      else mode = 'closed'
      picker.snap(0)
      editor.snap(0)
      page.snap(selected)
      size.snap(0)
      preview = selected
      lastSecond = -1
    },
    press(x: number, y: number) {
      pressX = x
      pressY = y
      pressedEdit = mode === 'picker' && !!faces[preview] &&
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
      if (mode === 'picker' || mode === 'edit') {
        const end = mode === 'picker' ? faces.length : faces.length - 1
        if (Math.abs(dx) > Math.abs(dy)) page.snap(Math.max(0, Math.min(end, pageAtPress - dx / pagePitch)))
        lastSecond = -1
      }
    },
    release(commit: boolean) {
      const swipe = Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy)
      const tap = !held && Math.hypot(dx, dy) < 12
      if (commit && (mode === 'picker' || mode === 'edit')) {
        if (swipe) {
          if (mode === 'edit') persist()
          const end = mode === 'picker' ? faces.length : faces.length - 1
          preview = Math.max(0, Math.min(end, preview - Math.sign(dx)))
        } else if (mode === 'picker' && dy < -32 && Math.abs(dy) > Math.abs(dx) && faces[preview]) {
          mode = 'remove'
        } else if (!held && Math.hypot(dx, dy) < 12 && pressedEdit) {
          mode = 'edit'
        } else if (mode === 'picker' && tap) {
          selectPreview()
        }
      } else if (commit && mode === 'gallery') {
        if (swipe) galleryIndex = Math.max(0, Math.min(gallery.length - 1, galleryIndex - Math.sign(dx)))
        if (tap && Math.abs(pressX) < unit * 0.21 && Math.abs(pressY - unit * 0.33) < unit * 0.075) {
          faces.push({ ...gallery[galleryIndex] })
          preview = faces.length - 1
          page.snap(preview)
          mode = 'edit'
          persist()
        }
      } else if (commit && mode === 'remove' && tap && Math.abs(pressX) < unit * 0.26) {
        if (Math.abs(pressY) < unit * 0.075) {
          faces.splice(preview, 1)
          if (selected > preview) selected--
          selected = Math.max(0, Math.min(selected, faces.length - 1))
          preview = Math.max(0, Math.min(preview, faces.length - 1))
          page.snap(preview)
          persist()
          mode = 'picker'
        } else if (Math.abs(pressY - unit * 0.19) < unit * 0.075) mode = 'picker'
      }
      dx = dy = 0
      lastSecond = -1
    },
    draw(ctx: WatchHTML, width: number, height: number, diameterRatio: number, seconds: number, reducedMotion: boolean, round: boolean) {
      const now = new Date()
      const targetRadius = Math.min(width, height) * diameterRatio / 2
      if (!size.value) size.snap(targetRadius)
      const resized = size.update(targetRadius, seconds, reducedMotion)
      const browsing = mode === 'picker' || mode === 'gallery' || mode === 'remove'
      const zoomed = picker.update(browsing ? 1 : 0, seconds, reducedMotion)
      const edited = editor.update(mode === 'edit' ? 1 : 0, seconds, reducedMotion)
      const scrolled = dx === 0 && page.update(preview, seconds, reducedMotion)
      if (!resized && !zoomed && !edited && !scrolled && lastSecond === now.getSeconds()) return false
      lastSecond = now.getSeconds()
      ctx.begin()
      const mix = picker.value
      const edit = editor.value
      unit = Math.min(width, height)
      if (mode === 'gallery' || mode === 'remove') {
        ctx.save()
        ctx.textAlign = 'center'
        ctx.fillStyle = '#fff'
        ctx.font = '600 20px system-ui'
        if (mode === 'gallery') {
          const face = gallery[galleryIndex]
          ctx.text(face.name, 0, -unit * 0.34)
          const scale = unit * 0.49 / Math.max(width, height)
          paintFace(ctx, face, size.value * scale, now, width * scale, height * scale, round, 1)
          drawButton(ctx, 'Add', unit * 0.33, unit * 0.42, unit * 0.15)
          ctx.fillStyle = '#bdbdc2'
          ctx.text(galleryIndex > 0 ? '‹' : '', -unit * 0.37, 0)
          ctx.text(galleryIndex < gallery.length - 1 ? '›' : '', unit * 0.37, 0)
        } else {
          ctx.text(faces[preview].name, 0, -unit * 0.24)
          drawButton(ctx, 'Remove', 0, unit * 0.52, unit * 0.15, '#af2533')
          drawButton(ctx, 'Cancel', unit * 0.19, unit * 0.52, unit * 0.15)
        }
        ctx.restore()
        return true
      }
      if (mix === 0 && edit === 0 && mode === 'face') {
        paintFace(ctx, faces[selected], size.value, now, width, height, round)
      } else {
        const radius = size.value * 0.81 / diameterRatio
        const pitch = size.value * 2.3 * (1 - mix) + width * 0.66 * mix
        pagePitch = pitch
        // Blend three poses of the same dial: full screen, picker, and color editor.
        const scale = 1 + mix * (0.60 - 1)
          + edit * (unit * 0.61 / Math.max(width, height) - 1)
        for (let i = 0; i < faces.length; i++) {
          ctx.save()
          const lift = mode === 'picker' && i === preview && -dy > Math.abs(dx) ? Math.max(-unit * 0.24, dy) : 0
          ctx.translate((i - page.value) * pitch - edit * unit * 0.055, lift)
          ctx.globalAlpha = i === preview ? 1 : Math.min(1, mix + edit)
          paintFace(ctx, faces[i], size.value * scale, now, width * scale, height * scale, round, mix)
          ctx.restore()
        }
        ctx.save()
        ctx.globalAlpha = mix
        ctx.textAlign = 'center'
        ctx.save()
        ctx.translate((faces.length - page.value) * pitch, 0)
        const cardWidth = (round ? unit : width) * 0.60
        const cardHeight = (round ? unit : height) * 0.60
        ctx.box(0, 0, cardWidth, cardHeight, 'transparent', round ? unit : unit * 0.14, '2px solid #545458')
        drawButton(ctx, '+', 0, radius * 0.58, radius * 0.58)
        ctx.restore()
        ctx.fillStyle = '#fff'
        ctx.font = '600 20px system-ui'
        ctx.text(faces[preview]?.name ?? 'New', 0, -height * 0.35)
        ctx.font = '17px system-ui'
        if (faces[preview]) {
          editButtonY = height * 0.39
          editButtonRadius = unit * 0.06
          drawButton(ctx, 'Edit', editButtonY, editButtonRadius * 4.4, editButtonRadius * 2)
        }
        ctx.restore()
      }
      if (edit > 0 && faces[preview]) {
        ctx.save()
        ctx.globalAlpha = edit
        const face = faces[preview]
        const isColor = !!face.background
        const count = isColor ? colors.length : simpleFaces.length
        const index = isColor ? colors.findIndex(([, hex]) => hex === face.background) : simpleFaces.findIndex(option => option.id === face.id)
        const visible = Math.min(5, count)
        const first = Math.min(Math.max(index - 2, 0), count - visible)
        for (let i = first; i < first + visible; i++) {
          ctx.box(unit * 0.34, (i - first - (visible - 1) / 2) * unit * 0.076,
            unit * 0.048, unit * 0.048, isColor ? colors[i][1] : '#737379', unit,
            i === index ? '2px solid white' : '')

        }
        ctx.fillStyle = '#fff'
        ctx.textAlign = 'center'
        ctx.font = '600 19px system-ui'
        ctx.text(isColor ? 'Color' : 'Style', 0, -unit * 0.35)
        ctx.font = '18px system-ui'
        ctx.text(isColor ? colors[index][0] : face.style, 0, unit * 0.39)
        ctx.restore()
      }
      return true
    },
    invalidate() { lastSecond = -1 },
  }
}
