import atlasUrl from '../assets/watch-app-icons.png'
import hdAtlasUrl from '../assets/watch-app-icons-hd.webp'
import dialUrl from '../assets/simple-dial.png'
import './watch-screen.css'

// Row order of the 512px Apple Watch artwork in the four-column sprite sheet.
const hdIcons = [
  'Alarms', 'Camera Remote', 'Depth', 'Heart Rate',
  'Mindfulness', 'Noise', 'Sleep', 'Stopwatch',
  'Tides', 'Timers', 'Workout', 'World Clock',
]

export function loadIconArtwork() {
  return Promise.all([atlasUrl, hdAtlasUrl].map(url => {
    const image = new Image()
    image.src = url
    return image.decode()
  }))
}

// Each frame reuses its elements in paint order. The layout solver and pointer
// handling stay in logical watch coordinates, including during a case morph.
export class WatchHTML {
  readonly root = document.createElement('div')
  private cursor = 0
  private pending = false
  readonly width = 576
  readonly height = 576
  private matrix = new DOMMatrix().translateSelf(this.width / 2, this.height / 2)
  globalAlpha = 1
  fillStyle = '#fff'
  font = '16px system-ui'
  textAlign: CanvasTextAlign = 'center'
  textBaseline: CanvasTextBaseline = 'alphabetic'
  private stack: Array<{
    matrix: DOMMatrix
    alpha: number
    color: string
    font: string
    align: CanvasTextAlign
    baseline: CanvasTextBaseline
  }> = []
  constructor(private readonly requestPaint?: () => void) {
    this.root.className = 'watch-html'
    this.root.style.width = this.width + 'px'
    this.root.style.height = this.height + 'px'
  }
  save() {
    this.stack.push({
      matrix: DOMMatrix.fromMatrix(this.matrix),
      alpha: this.globalAlpha,
      color: this.fillStyle,
      font: this.font,
      align: this.textAlign,
      baseline: this.textBaseline,
    })
  }
  restore() {
    const state = this.stack.pop()!
    this.matrix = state.matrix
    this.globalAlpha = state.alpha
    this.fillStyle = state.color
    this.font = state.font
    this.textAlign = state.align
    this.textBaseline = state.baseline
  }
  translate(x: number, y: number) {
    this.matrix.translateSelf(x, y)
  }
  scale(x: number, y: number) {
    this.matrix.scaleSelf(x, y)
  }
  rotate(radians: number) {
    this.matrix.rotateSelf((radians * 180) / Math.PI)
  }
  begin() {
    this.cursor = 0
    if (!this.pending) {
      this.pending = true
      queueMicrotask(() => {
        this.trim()
        this.pending = false
        this.requestPaint?.()
      })
    }
  }
  private trim() {
    while (this.root.children.length > this.cursor) this.root.lastElementChild!.remove()
  }
  snapshot() {
    this.trim()
    const snapshot = this.root.cloneNode(true) as HTMLElement
    snapshot.removeAttribute('drawable')
    return snapshot
  }
  private readonly icons = new Map<string, HTMLElement>()
  place(
    tag: string,
    name: string,
    x: number,
    y: number,
    width: number,
    height: number,
    iconId?: string,
  ) {
    const slot = this.root.children[this.cursor++]
    let node = iconId ? this.icons.get(iconId) : (slot as HTMLElement | undefined)
    if (!node || node.localName !== tag || node.className !== name) {
      const next = document.createElement(tag)
      next.className = name
      if (iconId) this.icons.set(iconId, next)
      else if (slot) slot.replaceWith(next)
      node = next
    }
    if (node.parentElement !== this.root || (iconId && slot !== node)) {
      this.root.insertBefore(node, slot?.parentElement === this.root ? slot : null)
    }
    // An icon keeps a fixed layout box (one atlas tile). Move and resize the
    // whole button in one transform, including its label and inspector bounds.
    const m = this.matrix
    const sx = iconId ? width / 96 : 1, sy = iconId ? height / 96 : 1
    node.style.transform = `matrix(${m.a * sx},${m.b * sx},${m.c * sy},${m.d * sy},${m.e + m.a * x + m.c * y},${m.f + m.b * x + m.d * y})`
    if (!iconId) {
      node.style.width = width + 'px'
      node.style.height = height + 'px'
    }
    node.style.opacity = String(this.globalAlpha)
    return node
  }
  box(x: number, y: number, w: number, h: number, color: string, radius: number, border = '') {
    const e = this.place('div', 'watch-box', x - w / 2, y - h / 2, w, h)
    e.style.background = color
    e.style.borderRadius = radius + 'px'
    e.style.border = border
    return e
  }
  button(label: string, x: number, y: number, w: number, h: number, color: string) {
    const e = this.place('button', 'watch-button', x - w / 2, y - h / 2, w, h)
    if (e.textContent !== label) e.textContent = label
    e.style.font = ''
    e.style.color = ''
    e.removeAttribute('aria-label')
    e.style.background = color
    e.style.borderRadius = h / 2 + 'px'
    return e
  }
  layer(source: HTMLElement, x: number, y: number) {
    const e = this.place('div', 'watch-layer', x, y, this.width, this.height)
    if (this.layerSources.get(e) !== source) {
      e.replaceChildren(source.cloneNode(true))
      this.layerSources.set(e, source)
    }
    e.style.clipPath = ''
    e.style.filter = ''
    return e
  }
  private layerSources = new WeakMap<HTMLElement, HTMLElement>()

  text(text: string, x: number, y: number, maxWidth?: number) {
    const e = this.place('span', 'watch-text', x, y, 0, 0)
    e.style.width = 'max-content'
    e.style.height = 'auto'
    e.style.maxWidth = maxWidth ? maxWidth + 'px' : ''
    e.style.font = this.font
    e.style.color = this.fillStyle
    e.style.transform +=
      ' translate(' +
      (this.textAlign === 'center' ? '-50%' : this.textAlign === 'right' ? '-100%' : '0') +
      ', ' +
      (this.textBaseline === 'middle' ? '-50%' : '-80%') +
      ')'
    if (e.textContent !== text) e.textContent = text
  }
}

export function makeHTMLTexture(onPaint: () => void) {
  const canvas = document.createElement('canvas') as HTMLCanvasElement & { requestPaint(): void }
  const frame = new WatchHTML(() => canvas.requestPaint())
  canvas.width = frame.width
  canvas.height = frame.height
  canvas.setAttribute('content', 'drawable')
  canvas.className = 'watch-texture-source'
  canvas.setAttribute('drawable', '')
  frame.root.setAttribute('drawable', '')
  canvas.append(frame.root)
  const paint = canvas.getContext('2d') as CanvasRenderingContext2D & {
    drawElementImage(node: HTMLElement, x: number, y: number, w: number, h: number): void
  }
  canvas.addEventListener('paint', () => {
    paint.drawElementImage(frame.root, 0, 0, canvas.width, canvas.height)
    onPaint()
  })

  return { frame, canvas }
}

export function htmlDial(
  host: HTMLElement,
  radius: number,
  style: number,
  now: Date,
  secondColor: string,
) {
  let dial = host.firstElementChild as HTMLElement | null
  if (dial?.className !== 'watch-dial') {
    dial = document.createElement('div')
    dial.className = 'watch-dial'
    const marks = document.createElement('div')
    marks.className = 'watch-marks'
    for (let i = 0; i < 12; i++) {
      const mark = document.createElement('i')
      mark.style.transform = 'rotate(' + i * 30 + 'deg)'
      marks.append(mark)
    }
    dial.append(marks)
    for (const part of ['hour', 'minute', 'second', 'pin']) {
      const hand = document.createElement('i')
      hand.className = 'watch-' + part
      dial.append(hand)
    }
    host.replaceChildren(dial)
  }
  dial.style.transform = 'translate(-50%, -50%) scale(' + radius / 157 + ')'
  dial.style.backgroundImage = style === 2 ? 'url("' + dialUrl + '")' : ''
  ;(dial.children[0] as HTMLElement).style.display = style === 1 ? '' : 'none'
  const sec = now.getSeconds(),
    min = now.getMinutes() + sec / 60
  const turns = [(now.getHours() + min / 60) / 12, min / 60, sec / 60]
  turns.forEach((turn, i) => {
    ;(dial!.children[i + 1] as HTMLElement).style.transform = 'rotate(' + turn + 'turn)'
  })
  dial.style.setProperty('--second', secondColor)
}

export function htmlIcon(
  frame: WatchHTML,
  id: number,
  name: string,
  x: number,
  y: number,
  rx: number,
  ry: number,
) {
  const node = frame.place('button', 'watch-icon', x - rx, y - ry, rx * 2, ry * 2, name)
  if (node.dataset.app !== name) {
    node.setAttribute('aria-label', name)
    node.replaceChildren()
    node.dataset.app = name
    node.style.background = ''
    if (name === 'Calendar') {
      node.append(document.createElement('small'), document.createElement('strong'))
    } else if (name !== 'Clock') {
      const hdIndex = hdIcons.indexOf(name)
      const [url, index, columns, rows] = hdIndex >= 0
        ? [hdAtlasUrl, hdIndex, 4, 3] as const
        : [atlasUrl, id, 8, 4] as const
      node.style.backgroundImage = `url("${url}")`
      node.style.backgroundSize = `${columns * 100}% ${rows * 100}%`
      node.style.backgroundPosition =
        ((index % columns) * 100) / (columns - 1) + '% ' + (Math.floor(index / columns) * 100) / (rows - 1) + '%'
    }
  }
  if (name === 'Clock') htmlDial(node, 48 * 0.9, 1, new Date(), '#f76a48')
  if (name === 'Calendar') {
    const now = new Date()
    const day = weekday.format(now),
      date = String(now.getDate())
    if (node.children[0].textContent !== day) node.children[0].textContent = day
    if (node.children[1].textContent !== date) node.children[1].textContent = date
  }
  return node
}
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' })
