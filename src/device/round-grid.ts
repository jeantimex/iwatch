export const shapeTransitionSeconds = 0.32

// Both faces use the rectangular OLED's vertical pixel pitch. The round OLED
// is 5.96 model units across versus 7.4274 units for the original face height.
export const roundDiameter = 505 * 1.005 * (5.96 / 7.4274)
const rim = roundDiameter / 2 - 2
export const roundCore = 110

export function roundBubble(x: number, y: number, radius: number) {
  const distance = Math.hypot(x, y)
  if (distance <= roundCore) return { x, y, radius }

  // Radial speed eases from one at the core to zero at the rim. Neighboring
  // rows pack closer as they approach the edge, in every direction.
  const fringe = rim - roundCore
  const t = Math.min(1, (distance - roundCore) / (2 * fringe))
  const center = roundCore + fringe * t * (2 - t)
  const scale = center / distance
  const taper = 1 - t * t * (3 - 2 * t)
  return { x: x * scale, y: y * scale, radius: Math.min(radius * taper, rim - center) }
}
