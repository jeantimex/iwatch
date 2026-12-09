import fragmentShader from './wave.frag.glsl?raw'
import vertexShader from './wave.vert.glsl?raw'
import * as T from 'three'

// Material Design 2014 palette, shades 700 and 300 for light and dark backgrounds.
// https://m2.material.io/design/color/the-color-system.html
const palette = [
  [0x1976d2, 0x64b5f6], // Blue
  [0x0288d1, 0x4fc3f7], // Light blue
  [0x0097a7, 0x4dd0e1], // Cyan
  [0x00796b, 0x4db6ac], // Teal
  [0x388e3c, 0x81c784], // Green
  [0x689f38, 0xaed581], // Light green
  [0xafb42b, 0xdce775], // Lime
  [0xfbc02d, 0xfff176], // Yellow
  [0xffa000, 0xffd54f], // Amber
  [0xf57c00, 0xffb74d], // Orange
  [0xe64a19, 0xff8a65], // Deep orange
  [0xd32f2f, 0xe57373], // Red
  [0xc2185b, 0xf06292], // Pink
  [0x7b1fa2, 0xba68c8], // Purple
  [0x512da8, 0x9575cd], // Deep purple
  [0x303f9f, 0x7986cb], // Indigo
].map((pair) => pair.map((hex) => new T.Color(hex)))

export function makeWaves(onAtlasSettled: () => void) {
  const pixelRatio = { value: 1 }
  const time = { value: 0 },
    aspect = { value: 1 },
    viewportHeight = { value: 1 }
  const rotation = { value: new T.Matrix4() },
    theme = { value: 0 }
  const clock = { value: 0 }
  const impacts = { value: Array.from({ length: 4 }, () => new T.Vector3(0, 0, -10)) }
  let nextImpact = 0
  let paletteShift = 0,
    fade = 1
  function ripple(x: number, y: number, reducedMotion: boolean) {
    for (const color of colors) {
      color.fromLight.copy(color.lightHue.value)
      color.fromDark.copy(color.darkHue.value)
    }
    paletteShift = (paletteShift + 5) % palette.length
    fade = reducedMotion ? 1 : 0
    if (reducedMotion) {
      advance(0)
      return
    }
    impacts.value[nextImpact].set(x, y, clock.value)
    nextImpact = (nextImpact + 1) % impacts.value.length
  }
  const colors = [0, 12].map((offset) => ({
    offset,
    lightHue: { value: new T.Color() },
    darkHue: { value: new T.Color() },
    fromLight: new T.Color(),
    fromDark: new T.Color(),
  }))
  function advance(seconds: number) {
    clock.value += seconds
    const position = clock.value / 24 + paletteShift
    fade = Math.min(1, fade + seconds / 1.6)
    const previousWeight = 1 - T.MathUtils.smoothstep(fade, 0, 1)
    const blend = T.MathUtils.smoothstep(position % 1, 0, 1)
    for (const { offset, lightHue, darkHue, fromLight, fromDark } of colors) {
      const index = (Math.floor(position) + offset) % palette.length
      const from = palette[index],
        to = palette[(index + 1) % palette.length]
      // This shader writes display RGB directly.
      lightHue.value
        .lerpColors(from[0], to[0], blend)
        .convertLinearToSRGB()
        .lerp(fromLight, previousWeight)
      darkHue.value
        .lerpColors(from[1], to[1], blend)
        .convertLinearToSRGB()
        .lerp(fromDark, previousWeight)
    }
  }
  advance(0)
  const group = new T.Group()
  const random = Math.random
  // The 10 × 8 atlas contains 74 silhouettes drawn from Bravura notation
  // glyphs and beamed groups. Padding keeps adjacent cells clear as notes tilt.
  const noteVariants = 74
  const atlas = new T.TextureLoader().load(
    new URL('../assets/music-notes.png', import.meta.url).href,
    onAtlasSettled,
    undefined,
    onAtlasSettled,
  )
  atlas.flipY = false
  const firstGlyph = Math.floor(random() * noteVariants)

  for (let layer = 0; layer < 2; layer++) {
    const count = layer === 0 ? 4800 : 3200
    const noteCount = layer === 0 ? 8 : 6
    const positions = new Float32Array((count + noteCount) * 3)
    const glyphs = new Float32Array(count + noteCount)
    for (let i = 0; i < count + noteCount; i++) {
      positions[i * 3] = i < count ? random() : (i - count + 0.35 * layer) / noteCount
      const strand = Math.floor(random() * 18)
      positions[i * 3 + 1] = (strand + 0.5 + (random() - 0.5) * 0.65) / 18
      positions[i * 3 + 2] = random()
      if (i >= count) glyphs[i] = 1 + ((firstGlyph + (i - count) * 17 + layer * 9) % noteVariants)
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.BufferAttribute(positions.subarray(0, count * 3), 3))

    const material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        time,
        aspect,
        viewportHeight,
        rotation,
        theme,
        noteAtlas: { value: atlas },
        variants: { value: noteVariants },
        pixelRatio,
        layer: { value: layer },
        clock,
        impacts,
        lightHue: colors[layer].lightHue,
        darkHue: colors[layer].darkHue,
        bend: {
          value: new T.Vector4(
            random() * 6.28,
            random() * 6.28,
            1.1 + random() * 0.8,
            1.9 + random() * 0.9,
          ),
        },
      },
      vertexShader,
      fragmentShader,
    })
    const particles = new T.Points(geometry, material)
    particles.frustumCulled = false
    particles.renderOrder = -100 + layer
    group.add(particles)
    // Sample the same wave patch as the particles, with a feathered water surface beneath them.
    const waterGeometry = new T.PlaneGeometry(1, 1, 128, 16).translate(0.5, 0.5, 0)
    const waterMaterial = new T.ShaderMaterial({
      uniforms: material.uniforms,
      defines: { WATER_SURFACE: 1 },
      vertexShader,
      fragmentShader,
      side: T.DoubleSide,
      forceSinglePass: true,
      transparent: true,
      depthWrite: false,
    })
    const water = new T.Mesh(waterGeometry, waterMaterial)
    water.frustumCulled = false
    water.renderOrder = -102 + layer
    group.add(water)
    // Screen-facing triangles retain subpixel positioning during drift and tilt.
    // Draw glyphs after both streams so bright particles cannot flash over them.
    const centers: number[] = [],
      corners: number[] = [],
      symbols: number[] = [],
      indices: number[] = []
    for (let n = 0; n < noteCount; n++) {
      const i = count + n
      for (const [cx, cy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        centers.push(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2])
        corners.push(cx, cy)
        symbols.push(glyphs[i])
      }
      const j = n * 4
      indices.push(j, j + 1, j + 2, j, j + 2, j + 3)
    }
    const quads = new T.BufferGeometry()
    quads.setAttribute('position', new T.Float32BufferAttribute(centers, 3))
    quads.setAttribute('corner', new T.Float32BufferAttribute(corners, 2))
    quads.setAttribute('glyph', new T.Float32BufferAttribute(symbols, 1))
    quads.setIndex(indices)
    const noteColors = colors[1 - layer]
    const noteMaterial = new T.ShaderMaterial({
      uniforms: {
        ...material.uniforms,
        lightHue: noteColors.lightHue,
        darkHue: noteColors.darkHue,
      },
      defines: { NOTE_QUAD: 1 },
      vertexShader: material.vertexShader,
      fragmentShader: material.fragmentShader,
      transparent: true,
      depthWrite: false,
    })
    const notes = new T.Mesh(quads, noteMaterial)
    notes.frustumCulled = false
    notes.renderOrder = -90 + layer
    group.add(notes)
  }
  const mixedHue = new T.Color()
  function displayHue(layer: number) {
    const { lightHue, darkHue } = colors[layer]
    // The wave uniforms already contain display RGB. Pack those channels without another gamma conversion.
    return (
      '#' +
      mixedHue
        .lerpColors(lightHue.value, darkHue.value, theme.value)
        .getHexString(T.LinearSRGBColorSpace)
    )
  }
  return {
    group,
    time,
    aspect,
    viewportHeight,
    pixelRatio,
    theme,
    rotation,
    advance,
    ripple,
    displayHue,
  }
}
