import { roundBubble, roundDiameter } from './round-grid'
import { readPreference, savePreference } from '../preferences'

type Point = { x: number; y: number }
type Bubble = Point & { radius: number }
type Slot = { x: number; row: number; name: string }

export function makeMenuEditor(
  slots: Slot[],
  drawApp: (
    ctx: CanvasRenderingContext2D,
    id: number,
    x: number,
    y: number,
    rx: number,
    ry: number,
  ) => void,
) {
  const original = slots.map((_, i) => i)
  let order = original.slice()
  try {
    const saved = JSON.parse(readPreference('menu-order') ?? 'null')
    if (
      Array.isArray(saved) &&
      new Set(saved).size === saved.length &&
      saved.every((i) => Number.isInteger(i) && i >= 0 && i < slots.length)
    )
      order = saved
  } catch {
    /* Use the original menu if a saved layout is unreadable. */
  }
  // Older saved arrangements can have a clock app in Calendar's home slot.
  // Apply the swap once so subsequent manual rearrangements still persist.
  if (!readPreference('calendar-center-applied')) {
    const center = slots.findIndex(slot => slot.name === 'Calendar')
    const calendar = order.indexOf(center)
    const occupant = slots[order[center]]?.name
    if (calendar >= 0 && ['World Clock', 'Stopwatch', 'Timers', 'Alarms'].includes(occupant)) {
      ;[order[calendar], order[center]] = [order[center], order[calendar]]
      savePreference('menu-order', JSON.stringify(order))
    }
    savePreference('calendar-center-applied', '1')
  }
  let active = false,
    offset = 0,
    phase = 0
  let held = -1,
    moving = false,
    pendingDelete = -1
  let origin = -1
  const shifts = new Map<number, Point>()
  function previewOrder() {
    if (!moving || held < 0) return
    let nearest = held
    let best = Infinity
    for (let i = 0; i < order.length; i++) {
      const slot = point(i)
      const center = round ? roundBubble(slot.x, slot.y, 0) : slot
      const distance = Math.hypot(pointer.x - center.x, pointer.y - center.y)
      if (distance < best) {
        best = distance
        nearest = i
      }
    }
    if (nearest === held) return
    const direction = Math.sign(nearest - held)
    for (let i = held + direction; i !== nearest + direction; i += direction) {
      const from = point(i),
        to = point(i - direction)
      const shift = shifts.get(order[i]) ?? { x: 0, y: 0 }
      shifts.set(order[i], { x: from.x - to.x + shift.x, y: from.y - to.y + shift.y })
    }
    const [id] = order.splice(held, 1)
    order.splice(nearest, 0, id)
    held = nearest
  }
  let action: 'badge' | 'confirm' | 'cancel' | undefined
  let pointer: Point = { x: 0, y: 0 }
  const persist = () => savePreference('menu-order', JSON.stringify(order))
  function scroll(amount: number) {
    const lastRow = slots[Math.max(0, order.length - 1)].row
    offset = Math.max(0, Math.min(Math.max(0, lastRow * 80 - (round ? 220 : 390)), offset + amount))
  }
  function point(index: number): Point {
    const slot = slots[index]
    return { x: slot.x * (round ? 0.75 : 0.89), y: slot.row * 80 - offset - (round ? 110 : 185) }
  }
  let round = false
  const buttons = [
    { label: 'Delete App', action: 'confirm', top: 20 },
    { label: 'Cancel', action: 'cancel', get top() { return round ? 88 : 120 } },
  ] as const
  let buttonWidth = 348,
    buttonHeight = 88
  const clock = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: false,
  })
  let backdrop: HTMLCanvasElement | undefined
  function buttonAt(p: Point) {
    return buttons.find(({ top }) => {
      const dx = Math.max(0, Math.abs(p.x) - (buttonWidth - buttonHeight) / 2)
      return Math.hypot(dx, p.y - top - buttonHeight / 2) <= buttonHeight / 2
    })?.action
  }
  function clearGesture() {
    if (origin >= 0 && held !== origin) {
      const [id] = order.splice(held, 1)
      order.splice(origin, 0, id)
      shifts.clear()
    }
    origin = -1
    held = -1
    moving = false
    action = undefined
  }
  function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.fill()
  }
  const painted: Bubble[] = []
  const lift = slots.map(() => 0)
  function drawIcon(
    ctx: CanvasRenderingContext2D,
    index: number,
    reduced: boolean,
    mix: number,
    normal: Bubble,
  ) {
    const p = moving && held === index ? pointer : point(index)
    const floating = moving && held === index
    const shift = shifts.get(order[index])
    if (shift && !floating && !reduced) {
      p.x += shift.x
      p.y += shift.y
    }
    const angle = phase + order[index] * 2
    const jiggle = reduced || floating ? 0 : mix * 0.25
    const editRadius = 35 * (1 + 0.5 * lift[order[index]])
    const target = round ? roundBubble(p.x, p.y, editRadius) : { ...p, radius: editRadius }
    const x = normal.x + (target.x - normal.x) * mix + 2.1 * jiggle * Math.sin(angle)
    const y = normal.y + (target.y - normal.y) * mix + 1.5 * jiggle * Math.cos(angle)
    let radius = normal.radius + (target.radius - normal.radius) * mix
    if (round) {
      // The delete badge extends beyond the icon during the edit transition.
      const clearance = Math.max(0, roundDiameter / 2 - 2 - Math.hypot(x, y))
      radius = Math.min(radius, clearance / (1 + 0.4 * mix))
    }
    painted[index] = { x, y, radius }
    if (radius < 0.1) return
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(round ? 1 : 0.95, 1)
    ctx.rotate(0.055 * jiggle * Math.sin(angle))
    drawApp(ctx, order[index], 0, 0, radius, radius)
    ctx.globalAlpha = mix
    ctx.scale(radius / 35, radius / 35)
    circle(ctx, -26, -26, 11, '#fafafa')
    ctx.strokeStyle = '#171717'
    ctx.lineWidth = 2.4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(-30, -30)
    ctx.lineTo(-22, -22)
    ctx.moveTo(-22, -30)
    ctx.lineTo(-30, -22)
    ctx.stroke()
    ctx.restore()
  }
  return {
    order,
    setRound(value: boolean) {
      round = value
      buttonWidth = round ? 244 : 348
      buttonHeight = round ? 58 : 88
      backdrop = undefined
    },
    get active() {
      return active
    },
    enter(index: number, p: Point) {
      active = true
      pendingDelete = -1
      clearGesture()
      offset = 0
      scroll(slots[index].row * 80 - (round ? 110 : 185) - p.y)
      held = index
      pointer = { ...p }
    },
    finish() {
      active = false
      pendingDelete = -1
      clearGesture()
    },
    scroll,
    press(p: Point) {
      clearGesture()
      pointer = p
      if (pendingDelete >= 0) {
        action = buttonAt(p)
        return
      }
      for (let i = 0; i < order.length; i++) {
        const slot = painted[i] ?? { ...point(i), radius: 35 }
        if (slot.radius < 1) continue
        const dx = (p.x - slot.x) / (round ? 1 : 0.95),
          dy = p.y - slot.y
        if (Math.hypot(dx + (26 * slot.radius) / 35, dy + (26 * slot.radius) / 35) <= (round ? 14 * slot.radius / 35 : 14)) {
          held = i
          action = 'badge'
          return
        }
        if (Math.hypot(dx, dy) <= slot.radius) {
          held = i
          return
        }
      }
    },
    move(dx: number, dy: number) {
      pointer.x += dx
      pointer.y += dy
      action = undefined
      if (pendingDelete >= 0) return
      if (held < 0) scroll(-dy)
      else {
        if (!moving) origin = held
        moving = true
        previewOrder()
      }
    },
    release(commit: boolean) {
      if (commit && action === 'confirm' && pendingDelete >= 0) {
        order.splice(pendingDelete, 1)
        pendingDelete = -1
        scroll(0)
        persist()
      } else if (commit && action === 'cancel') pendingDelete = -1
      else if (commit && action === 'badge') {
        pendingDelete = held
        backdrop = undefined
      } else if (commit && moving && held >= 0) {
        previewOrder()
        origin = -1
        persist()
      }
      clearGesture()
    },
    draw(
      ctx: CanvasRenderingContext2D,
      elapsed: number,
      reduced: boolean,
      mix: number,
      normal: Bubble[],
    ) {
      phase += elapsed * 24
      if (moving && Math.abs(pointer.y) > (round ? 135 : 188)) scroll(Math.sign(pointer.y) * elapsed * 160)
      previewOrder()
      const decay = reduced ? 0 : Math.exp(-elapsed / 0.07)
      // Track lift by icon ID so it follows the icon through slot changes and release.
      for (const id of order) {
        const target = Number(held >= 0 && action !== 'badge' && id === order[held])
        lift[id] = target + (lift[id] - target) * decay
        if (Math.abs(lift[id] - target) < 0.001) lift[id] = target
      }
      for (const [id, shift] of shifts) {
        shift.x *= decay
        shift.y *= decay
        if (Math.hypot(shift.x, shift.y) < 0.05) shifts.delete(id)
      }
      if (pendingDelete >= 0 && !backdrop) {
        backdrop = document.createElement('canvas')
        backdrop.width = ctx.canvas.width
        backdrop.height = ctx.canvas.height
        const blur = backdrop.getContext('2d')!
        blur.filter = 'blur(23px)'
        blur.drawImage(ctx.canvas, 0, 0)
      }
      ctx.fillStyle = '#000'
      ctx.fillRect(-207, -252.5, 414, 505)
      if (pendingDelete < 0) {
        order.forEach((_, i) => {
          if (!moving || i !== held) drawIcon(ctx, i, reduced, mix, normal[i])
        })
        if (moving && held >= 0) drawIcon(ctx, held, reduced, mix, normal[held])
        return
      }
      ctx.save()
      ctx.globalAlpha = 0.12
      ctx.drawImage(backdrop!, -207, -252.5)
      ctx.globalAlpha = 1
      ctx.fillStyle = '#fff'
      ctx.textAlign = 'right'
      ctx.font = '650 27px system-ui'
      ctx.fillText(clock.format(new Date()), round ? 78 : 153, round ? -151 : -193)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = '700 29px system-ui'
      ctx.fillText('Are you sure you', 0, -105)
      ctx.fillText('want to delete', 0, -70)
      ctx.fillText(`\u201c${slots[order[pendingDelete]].name}\u201d?`, 0, -35, 350)
      for (const { label, top, action: choice } of buttons) {
        ctx.save()
        ctx.beginPath()
        ctx.roundRect(-buttonWidth / 2, top, buttonWidth, buttonHeight, buttonHeight / 2)
        ctx.clip()
        ctx.fillStyle = '#353539'
        ctx.fillRect(-buttonWidth / 2, top, buttonWidth, buttonHeight)
        ctx.globalAlpha = action === choice ? 0.52 : 0.34
        ctx.drawImage(backdrop!, -207, -252.5)
        ctx.globalAlpha = 1
        ctx.font = '650 30px system-ui'
        ctx.fillStyle = '#fff'
        ctx.fillText(label, 0, top + buttonHeight / 2)
        ctx.restore()
      }
      ctx.restore()
    },
  }
}
