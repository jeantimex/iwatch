import { readPreference, savePreference } from '../preferences'

type Point = { x: number; y: number }
type Bubble = Point & { radius: number }
type Slot = { x: number; row: number; color: string }

export function makeMenuEditor(slots: Slot[]) {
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
  let active = false,
    offset = 0,
    phase = 0
  let held = -1,
    moving = false,
    pendingDelete = -1
  let action: 'badge' | 'confirm' | 'cancel' | undefined
  let pointer: Point = { x: 0, y: 0 }
  const persist = () => savePreference('menu-order', JSON.stringify(order))
  function scroll(amount: number) {
    const lastRow = slots[Math.max(0, order.length - 1)].row
    offset = Math.max(0, Math.min(Math.max(0, lastRow * 80 - 390), offset + amount))
  }
  function point(index: number): Point {
    const slot = slots[index]
    return { x: slot.x * 0.89, y: slot.row * 80 - offset - 185 }
  }
  function buttonAt(p: Point) {
    if (Math.abs(p.x) > 143) return
    if (p.y >= -5 && p.y <= 53) return 'confirm'
    if (p.y >= 67 && p.y <= 125) return 'cancel'
  }
  function clearGesture() {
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
  function drawIcon(
    ctx: CanvasRenderingContext2D,
    index: number,
    reduced: boolean,
    mix: number,
    normal: Bubble,
  ) {
    const p = moving && held === index ? pointer : point(index)
    const floating = moving && held === index
    const angle = phase + order[index] * 2
    const jiggle = reduced || floating ? 0 : mix * 0.25
    const x = normal.x + (p.x - normal.x) * mix + 2.1 * jiggle * Math.sin(angle)
    const y = normal.y + (p.y - normal.y) * mix + 1.5 * jiggle * Math.cos(angle)
    const radius = normal.radius + ((floating ? 38 : 35) - normal.radius) * mix
    painted[index] = { x, y, radius }
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(0.95, 1)
    ctx.rotate(0.055 * jiggle * Math.sin(angle))
    circle(ctx, 0, 0, radius, slots[order[index]].color)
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
    get active() {
      return active
    },
    enter(index: number, p: Point) {
      active = true
      pendingDelete = -1
      clearGesture()
      offset = 0
      scroll(slots[index].row * 80 - 185 - p.y)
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
        const dx = (p.x - slot.x) / 0.95,
          dy = p.y - slot.y
        if (Math.hypot(dx + (26 * slot.radius) / 35, dy + (26 * slot.radius) / 35) <= 14) {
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
      else moving = true
    },
    release(commit: boolean) {
      if (commit && action === 'confirm' && pendingDelete >= 0) {
        order.splice(pendingDelete, 1)
        pendingDelete = -1
        scroll(0)
        persist()
      } else if (commit && action === 'cancel') pendingDelete = -1
      else if (commit && action === 'badge') pendingDelete = held
      else if (commit && moving && held >= 0) {
        const distance = (index: number) => {
          const p = point(index)
          return Math.hypot(pointer.x - p.x, pointer.y - p.y)
        }
        let nearest = held
        for (let i = 0; i < order.length; i++) if (distance(i) < distance(nearest)) nearest = i
        const [id] = order.splice(held, 1)
        order.splice(nearest, 0, id)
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
      if (moving && Math.abs(pointer.y) > 188) scroll(Math.sign(pointer.y) * elapsed * 160)
      ctx.fillStyle = '#000'
      ctx.fillRect(-207, -252.5, 414, 505)
      if (pendingDelete < 0) {
        order.forEach((_, i) => {
          if (!moving || i !== held) drawIcon(ctx, i, reduced, mix, normal[i])
        })
        if (moving && held >= 0) drawIcon(ctx, held, reduced, mix, normal[held])
        return
      }
      ctx.textAlign = 'center'
      ctx.font = '600 27px system-ui'
      ctx.fillStyle = '#fff'
      ctx.fillText('Delete this icon?', 0, -47)
      for (const [i, label] of ['Delete', 'Cancel'].entries()) {
        const y = -5 + i * 72
        ctx.fillStyle = i === 0 ? '#9f2031' : '#333'
        ctx.beginPath()
        ctx.roundRect(-143, y, 286, 58, 29)
        ctx.fill()
        ctx.fillStyle = '#fff'
        ctx.fillText(label, 0, y + 38)
      }
    },
  }
}
