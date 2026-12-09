import * as T from 'three'

// Offsets from the display center, followed by radius and color.
const icons = [
  [-96, -173, 33, '#35c759'], [0, -176, 36, '#149bff'], [96, -173, 33, '#35c759'],
  [-146, -87, 36, '#48c9d2'], [-51, -96, 42, '#ff375f'], [51, -96, 42, '#a4e520'], [146, -87, 36, '#8094a9'],
  [-108, 0, 42, '#ff9500'], [0, 0, 48, '#f2f5fa'], [108, 0, 42, '#ff9500'],
  [-146, 87, 36, '#ff9500'], [-51, 96, 42, '#40abea'], [51, 96, 42, '#ff9500'], [146, 87, 36, '#32b8fc'],
  [-96, 174, 33, '#1398ff'], [0, 177, 36, '#e8edf1'], [96, 174, 33, '#ff375f'],
  [-57.5, 212, 10, '#ff453a'], [57.5, 212, 10, '#487aff'],
] as const

export function makeWatchDisplay() {
  const canvas = document.createElement('canvas')
  canvas.width = 414
  canvas.height = 505
  const ctx = canvas.getContext('2d')!
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.translate(canvas.width / 2, canvas.height / 2)
  for (const [x, y, radius, color] of icons) {
    ctx.fillStyle = color
    ctx.beginPath()
    // Compensate for horizontal stretch when the texture maps onto the display.
    ctx.ellipse(x, y, radius * 0.95, radius, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  // glTF obj_42 UVs have V=0 at top, V=1 at bottom.
  texture.flipY = false
  // Scale around the display midpoint to preserve the centered layout.
  texture.center.set(0.5, 0.5)
  texture.repeat.set(0.95, 1.005)
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}
