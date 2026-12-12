import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { shapeTransitionSeconds } from './round-grid'
import { makeDigitalCrown } from './digital-crown'
import { makeWatchDisplay } from './watch-display'
import { blendOcclusion, loadOcclusion } from './occlusion'

// Shared studio coordinates keep the display plane fixed when swapping cases.
export const displayDepth = 4.42
// Physical OLED dimensions in studio units, calibrated against the Ultra display.
const displaySize = {
  rectangle: { width: 4.34422, height: 5.29616 },
  round: { width: 4.24982, height: 4.24982 },
}

const BEZEL_GASKET = new Set(['obj_15'])
const SCREEN_BEZEL = new Set(['obj_12', 'obj_43'])
const OLED_SCREEN = new Set(['obj_42'])
const BACK_GLASS = new Set(['obj_52', 'obj_54', 'obj_63'])
const BACK_CERAMIC = new Set([
  'obj_10',
  'obj_13',
  'obj_22',
  'obj_23',
  'obj_24',
  'obj_45',
  'obj_46',
  'obj_48',
  'obj_58',
  'obj_65',
])
const BACK_SENSOR_RINGS = new Set(['obj_53', 'obj_55', 'obj_56', 'obj_57', 'obj_59'])
const BACK_ENGRAVING = new Set(['obj_47'])
const BACK_SCREWS = new Set(['obj_61'])
const BAND_ACCENTS = new Set(['obj_26', 'obj_34'])
const BAND_SILICONE = new Set(['obj_94', 'obj_95'])

export const caseFinishes = {
  // Grade 5 bead-blasted Natural Titanium vs satin DLC PVD Black Titanium.
  natural: {
    color: 0xc2bbb1,
    metalness: 0.98,
    roughness: 0.45,
    clearcoat: 0,
    clearcoatRoughness: 0.35,
    envMapIntensity: 1.02,
    screw: 0x7c818a,
  },
  black: {
    color: 0x414247,
    metalness: 0.94,
    roughness: 0.35,
    clearcoat: 0.08,
    clearcoatRoughness: 0.28,
    envMapIntensity: 1.3,
    screw: 0x222529,
  },
} as const

export const series8Finishes = {
  'aluminum-silver': { group: 'Aluminum', name: 'Silver', color: 0xd6d8dc },
  'aluminum-midnight': { group: 'Aluminum', name: 'Midnight', color: 0x252c36 },
  'aluminum-starlight': { group: 'Aluminum', name: 'Starlight', color: 0xd8cfc4 },
  'aluminum-red': { group: 'Aluminum', name: '(PRODUCT)RED', color: 0xc22238 },
  'steel-graphite': { group: 'Stainless steel', name: 'Graphite', color: 0x4c4e52 },
  'steel-silver': { group: 'Stainless steel', name: 'Silver', color: 0xeaecef },
  'steel-gold': { group: 'Stainless steel', name: 'Gold', color: 0xd8c19a },
  'hermes-silver': { group: 'Hermès stainless steel', name: 'Silver', color: 0xeaecef },
  'hermes-space-black': { group: 'Hermès stainless steel', name: 'Space Black', color: 0x1e2024 },
} as const

export type Series8Finish = keyof typeof series8Finishes

export const bandColors = {
  orange: { color: 0xe8612e, sheen: 0xffb387 },
  green: { color: 0x9ce359, sheen: 0xcff4a4 },
  blue: { color: 0x35495c, sheen: 0x6f859a },
  black: { color: 0x202124, sheen: 0x4b4d52 },
} as const

const sportLoopSheen: Record<string, number> = {
  Midnight: 0x4c525e,
  Starlight: 0xe8dfd3,
  Red: 0xd8747c,
}

export type CaseFinish = keyof typeof caseFinishes
export type WatchModel = 'ultra' | 'series8'
export type WatchShape = 'rectangle' | 'round'
export type BandColor = keyof typeof bandColors

function makeMicroGrainMaps(
  size = 256,
  repeat = 10,
  normalStrength = 0.65,
  roughnessMin = 0.88,
  seedInit = 1337,
) {
  const height = new Float32Array(size * size)
  let seed = seedInit
  for (let i = 0; i < height.length; i++) {
    seed = (seed * 16807) % 2147483647
    height[i] = (seed & 0xffff) / 65535
  }
  // One-pass box blur with wraparound creates organic bead-blasted micro-pits.
  const smooth = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    const ym = ((y - 1 + size) % size) * size
    const y0 = y * size
    const yp = ((y + 1) % size) * size
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size
      const xp = (x + 1) % size
      smooth[y0 + x] =
        (height[y0 + x] * 4 +
          height[y0 + xm] +
          height[y0 + xp] +
          height[ym + x] +
          height[yp + x]) /
        8
    }
  }

  const normalCanvas = document.createElement('canvas')
  normalCanvas.width = normalCanvas.height = size
  const normalCtx = normalCanvas.getContext('2d')!
  const normalImg = normalCtx.createImageData(size, size)

  const roughCanvas = document.createElement('canvas')
  roughCanvas.width = roughCanvas.height = size
  const roughCtx = roughCanvas.getContext('2d')!
  const roughImg = roughCtx.createImageData(size, size)

  for (let y = 0; y < size; y++) {
    const ym = ((y - 1 + size) % size) * size
    const y0 = y * size
    const yp = ((y + 1) % size) * size
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size
      const xp = (x + 1) % size
      const dx = (smooth[y0 + xp] - smooth[y0 + xm]) * normalStrength
      const dy = (smooth[yp + x] - smooth[ym + x]) * normalStrength
      const len = Math.hypot(dx, dy, 1)
      const idx = (y0 + x) * 4
      normalImg.data[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255)
      normalImg.data[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255)
      normalImg.data[idx + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255)
      normalImg.data[idx + 3] = 255

      const roughVal = Math.round(
        (roughnessMin + smooth[y0 + x] * (1 - roughnessMin)) * 255,
      )
      roughImg.data[idx] = roughVal
      roughImg.data[idx + 1] = roughVal
      roughImg.data[idx + 2] = roughVal
      roughImg.data[idx + 3] = 255
    }
  }
  normalCtx.putImageData(normalImg, 0, 0)
  roughCtx.putImageData(roughImg, 0, 0)

  const configure = (canvas: HTMLCanvasElement) => {
    const texture = new T.CanvasTexture(canvas)
    texture.colorSpace = T.NoColorSpace
    texture.wrapS = T.RepeatWrapping
    texture.wrapT = T.RepeatWrapping
    texture.repeat.set(repeat, repeat)
    texture.anisotropy = 4
    return texture
  }
  return { normalMap: configure(normalCanvas), roughnessMap: configure(roughCanvas) }
}

export function makeIwatch(initialCase: CaseFinish, initialBand: BandColor, environment: T.Texture) {
  const model = new T.Group()
  const base = import.meta.env.BASE_URL
  const loader = new GLTFLoader()

  // The Ultra case UVs already span many tiles. Its band and the Series 8
  // case each use a single UV atlas.
  const titaniumGrain = makeMicroGrainMaps(256, 0.55, 0.48, 0.8, 1337)
  const aluminumGrain = makeMicroGrainMaps(256, 12, 0.42, 0.87, 2719)
  const elastomerGrain = makeMicroGrainMaps(256, 8, 0.76, 0.85, 4211)

  const initCase = caseFinishes[initialCase]
  const initBand = bandColors[initialBand]

  const titanium = new T.MeshPhysicalMaterial({
    envMap: environment,
    color: initCase.color,
    metalness: initCase.metalness,
    roughness: initCase.roughness,
    normalMap: titaniumGrain.normalMap,
    normalScale: new T.Vector2(0.095, 0.095),
    roughnessMap: titaniumGrain.roughnessMap,
    clearcoat: initCase.clearcoat,
    clearcoatRoughness: initCase.clearcoatRoughness,
    envMapIntensity: initCase.envMapIntensity,
  })
  const bezelGasket = new T.MeshStandardMaterial({
    envMap: environment,
    color: 0x101215,
    metalness: 0.04,
    roughness: 0.78,
    envMapIntensity: 0.4,
  })
  const sapphireGlass = new T.MeshPhysicalMaterial({
    envMap: environment,
    color: 0xffffff,
    transparent: true,
    opacity: 0.14,
    metalness: 0,
    roughness: 0.02,
    ior: 1.77,
    reflectivity: 1.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 1.45,
    depthWrite: false,
  })
  const frontCrystal = {
    envMap: environment,
    metalness: 0,
    roughness: 0.02,
    ior: 1.77,
    // Sapphire over a black panel: the room stays faint and only softboxes read.
    envMapIntensity: 0.22,
    toneMapped: false,
  }
  const oledBezel = new T.MeshPhysicalMaterial({
    ...frontCrystal,
    color: 0x020305,
  })
  const oledScreen = new T.MeshPhysicalMaterial({
    ...frontCrystal,
    color: 0x000000,
    emissive: 0xffffff,
    emissiveIntensity: 1.0,
  })
  const ceramicBack = new T.MeshPhysicalMaterial({
    envMap: environment,
    color: 0x0c0e12,
    metalness: 0.05,
    roughness: 0.08,
    ior: 1.77,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.1,
  })
  const sensorRings = new T.MeshPhysicalMaterial({
    envMap: environment,
    color: 0x444b56,
    metalness: 0.92,
    roughness: 0.16,
    clearcoat: 0.15,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.15,
  })
  const engraving = new T.MeshStandardMaterial({
    envMap: environment,
    color: 0x8d95a1,
    metalness: 0.58,
    roughness: 0.36,
    envMapIntensity: 0.7,
  })
  const screwMetal = new T.MeshStandardMaterial({
    envMap: environment,
    color: initCase.screw,
    metalness: 0.95,
    roughness: 0.18,
    envMapIntensity: 1.1,
  })
  const buttonAccent = new T.MeshPhysicalMaterial({
    envMap: environment,
    color: initBand.color,
    // Satin anodized aluminum/enamel feel on the Action Button and Crown ring.
    metalness: 0.52,
    roughness: 0.34,
    clearcoat: 0.18,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.95,
  })
  const bandSilicone = new T.MeshPhysicalMaterial({
    envMap: environment,
    color: initBand.color,
    metalness: 0,
    // Fluoroelastomer has a dry, soft-touch surface: a broad dim highlight and
    // a pale bloom toward grazing angles instead of a plastic glint.
    roughness: 0.55,
    normalMap: elastomerGrain.normalMap,
    normalScale: new T.Vector2(0.35, 0.35),
    roughnessMap: elastomerGrain.roughnessMap,
    ior: 1.43,
    specularIntensity: 1,
    sheen: 0.42,
    sheenRoughness: 0.54,
    sheenColor: new T.Color(initBand.sheen),
    envMapIntensity: 0.72,
  })

  const caseFrom = {
    color: titanium.color.clone(),
    screw: screwMetal.color.clone(),
    metalness: titanium.metalness,
    roughness: titanium.roughness,
    clearcoat: titanium.clearcoat,
    clearcoatRoughness: titanium.clearcoatRoughness,
    envMapIntensity: titanium.envMapIntensity,
  }
  const caseTo = {
    color: titanium.color.clone(),
    screw: screwMetal.color.clone(),
    metalness: titanium.metalness,
    roughness: titanium.roughness,
    clearcoat: titanium.clearcoat,
    clearcoatRoughness: titanium.clearcoatRoughness,
    envMapIntensity: titanium.envMapIntensity,
  }
  let caseProgress = 1

  const bandFrom = {
    color: bandSilicone.color.clone(),
    sheen: bandSilicone.sheenColor.clone(),
  }
  const bandTo = {
    color: bandSilicone.color.clone(),
    sheen: bandSilicone.sheenColor.clone(),
  }
  let bandProgress = 1

  function setCaseFinish(finish: CaseFinish) {
    const spec = caseFinishes[finish]
    caseFrom.color.copy(titanium.color)
    caseFrom.screw.copy(screwMetal.color)
    caseFrom.metalness = titanium.metalness
    caseFrom.roughness = titanium.roughness
    caseFrom.clearcoat = titanium.clearcoat
    caseFrom.clearcoatRoughness = titanium.clearcoatRoughness
    caseFrom.envMapIntensity = titanium.envMapIntensity
    caseTo.color.setHex(spec.color)
    caseTo.screw.setHex(spec.screw)
    caseTo.metalness = spec.metalness
    caseTo.roughness = spec.roughness
    caseTo.clearcoat = spec.clearcoat
    caseTo.clearcoatRoughness = spec.clearcoatRoughness
    caseTo.envMapIntensity = spec.envMapIntensity
    caseProgress = 0
  }

  function setBandColor(band: BandColor) {
    const spec = bandColors[band]
    bandFrom.color.copy(bandSilicone.color)
    bandFrom.sheen.copy(bandSilicone.sheenColor)
    bandTo.color.setHex(spec.color)
    bandTo.sheen.setHex(spec.sheen)
    bandProgress = 0
  }

  function updateAppearance(seconds: number, reducedMotion: boolean) {
    let changed = false
    if (caseProgress < 1) {
      caseProgress = reducedMotion ? 1 : Math.min(1, caseProgress + seconds / 0.45)
      const t = T.MathUtils.smootherstep(caseProgress, 0, 1)
      titanium.color.lerpColors(caseFrom.color, caseTo.color, t)
      screwMetal.color.lerpColors(caseFrom.screw, caseTo.screw, t)
      titanium.metalness = T.MathUtils.lerp(caseFrom.metalness, caseTo.metalness, t)
      titanium.roughness = T.MathUtils.lerp(caseFrom.roughness, caseTo.roughness, t)
      titanium.clearcoat = T.MathUtils.lerp(caseFrom.clearcoat, caseTo.clearcoat, t)
      titanium.clearcoatRoughness = T.MathUtils.lerp(
        caseFrom.clearcoatRoughness,
        caseTo.clearcoatRoughness,
        t,
      )
      titanium.envMapIntensity = T.MathUtils.lerp(
        caseFrom.envMapIntensity,
        caseTo.envMapIntensity,
        t,
      )
      changed = true
    }
    if (bandProgress < 1) {
      bandProgress = reducedMotion ? 1 : Math.min(1, bandProgress + seconds / 0.45)
      const t = T.MathUtils.smootherstep(bandProgress, 0, 1)
      bandSilicone.color.lerpColors(bandFrom.color, bandTo.color, t)
      buttonAccent.color.copy(bandSilicone.color)
      bandSilicone.sheenColor.lerpColors(bandFrom.sheen, bandTo.sheen, t)
      changed = true
    }
    return changed
  }

  const display = makeWatchDisplay()
  oledScreen.map = display.texture
  oledScreen.emissiveMap = display.texture

  async function loadModel(modelId: WatchModel) {
    const series8 = modelId === 'series8'
    const file = base + 'models/' + (series8 ? 'apple-watch-series-8' : 'apple-watch-round')
    const model = loader.loadAsync(file + '.glb')
    const [gltf, aoMap] = await Promise.all([model, loadOcclusion(file + '.ao', model)])
    const root = gltf.scene
    if (!series8) {
      titanium.aoMap = bandSilicone.aoMap = buttonAccent.aoMap = aoMap
      titanium.aoMapIntensity = 0.88
    }

    // Remove embedded camera nodes from the exported scene.
    for (const child of [...root.children]) {
      if (child instanceof T.Camera) root.remove(child)
    }

    // The exported watch root (`obj_1`) is tilted 55° around X from its original
    // flat (+Y up) orientation. Rotate +90° around X so the front face points
    // straight toward the camera (+Z) with the Digital Crown on the right (+X).
    const watchRoot = root.getObjectByName('obj_1')
    if (watchRoot) {
      watchRoot.rotation.set(Math.PI / 2, 0, 0)
    }

    const screen = root.getObjectByName(series8 ? 'Display' : 'obj_42') as T.Mesh
    const meshNamed = (name: string) => root.getObjectByName(name) as T.Mesh
    const crown = makeDigitalCrown(
      root.getObjectByName(series8 ? 'CrownAssembly' : 'obj_33')!,
      meshNamed(series8 ? 'CrownCap' : 'obj_34'),
      meshNamed(series8 ? 'CrownWheel' : 'obj_40'),
    )
    const seriesMaterials: Record<string, T.Material> = {
      Bezel: oledBezel, Display: oledScreen, CeramicBack: ceramicBack, SensorHousing: sensorRings,
      SensorLenses: ceramicBack, Speaker: bezelGasket, Engraving: engraving, LoopTrim: bezelGasket,
    }
    const seriesCase = series8
      ? new T.MeshPhysicalMaterial({
          envMap: environment,
          normalScale: new T.Vector2(0.28, 0.28),
          aoMap,
          aoMapIntensity: 0.88,
        })
      : undefined
    let seriesGlass: T.MeshPhysicalMaterial | undefined
    root.traverse((part) => {
      if (!(part instanceof T.Mesh)) return
      if (series8) {
        if (!part.name.startsWith('SportLoop')) {
          part.material = seriesMaterials[part.name] ?? seriesCase!
        }
        return
      }
      if (BACK_GLASS.has(part.name)) {
        part.material = sapphireGlass
      } else if (BEZEL_GASKET.has(part.name)) {
        part.material = bezelGasket
      } else if (OLED_SCREEN.has(part.name)) {
        part.material = oledScreen
      } else if (SCREEN_BEZEL.has(part.name)) {
        part.material = oledBezel
      } else if (BACK_CERAMIC.has(part.name)) {
        part.material = ceramicBack
      } else if (BACK_SENSOR_RINGS.has(part.name)) {
        part.material = sensorRings
      } else if (BACK_ENGRAVING.has(part.name)) {
        part.material = engraving
      } else if (BACK_SCREWS.has(part.name)) {
        part.material = screwMetal
      } else if (BAND_ACCENTS.has(part.name)) {
        part.material = buttonAccent
      } else if (BAND_SILICONE.has(part.name)) {
        part.material = bandSilicone
      } else {
        part.material = titanium
      }
    })

    if (series8) {
      // The display mesh includes a hidden back cap. Seat the OLED under the
      // visible glass/bezel seam instead of at the bottom of that solid.
      const rim = meshNamed('Bezel').geometry
      rim.computeBoundingBox()
      const seam = rim.boundingBox!.max.z
      const glass = screen.clone(false)
      glass.name = 'DisplayCrystal'
      // Shallow the front profile about its seated edge in both morph poses.
      glass.scale.z = 0.7
      glass.position.z += seam * (1 - glass.scale.z)
      seriesGlass = new T.MeshPhysicalMaterial({
        ...frontCrystal, color: 0, roughness: 0.055, envMapIntensity: 1.05,
        // Screen-blend the reflection so bright icon details retain their contrast.
        transparent: true, opacity: 0.44, premultipliedAlpha: true, depthWrite: false,
        blending: T.CustomBlending, blendSrc: T.OneMinusDstColorFactor, blendDst: T.OneFactor,
        blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
      })
      glass.material = seriesGlass
      glass.raycast = () => {}
      screen.parent!.add(glass)
      const geometry = screen.geometry.clone()
      const position = geometry.attributes.position
      const depth = seam - 0.008
      for (let i = 0; i < position.count; i++) position.setZ(i, depth)
      for (const target of geometry.morphAttributes.position ?? [])
        for (let i = 0; i < target.count; i++) target.setZ(i, geometry.morphTargetsRelative ? 0 : depth)
      geometry.computeBoundingBox()
      geometry.computeBoundingSphere()
      screen.geometry = geometry
      const panel = oledScreen.clone()
      panel.specularIntensity = 0
      screen.material = panel
    }

    // Move the model around the shared OLED center; its band length is irrelevant.
    root.updateMatrixWorld(true)
    const bounds = new T.Box3().setFromObject(root, true)
    const screenBounds = new T.Box3().setFromObject(screen, true)
    const center = screenBounds.getCenter(new T.Vector3())
    center.z = screenBounds.max.z
    const asset = { root, screen, crown, bounds: new T.Box3() }
    const morphMeshes: T.Mesh[] = []
    root.traverse((part) => {
      if (part instanceof T.Mesh && part.morphTargetDictionary?.[series8 ? 'Round' : 'Rectangle'] === 0) morphMeshes.push(part)
    })
    const vertex = new T.Vector3()
    function screenSize(weight: number) {
      screen.morphTargetInfluences![0] = weight
      const box = new T.Box3()
      for (let i = 0; i < screen.geometry.attributes.position.count; i++)
        box.expandByPoint(screen.getVertexPosition(i, vertex))
      return box.getSize(new T.Vector3())
    }
    const roundWeight = series8 ? 1 : 0
    const sizes = { round: screenSize(roundWeight), rectangle: screenSize(1 - roundWeight) }
    let shape: WatchShape = 'round'
    let weight = 0, start = 0, target = 0, elapsed = 0
    function pose(value: number) {
      weight = value
      if (aoMap) blendOcclusion(aoMap, value)
      for (const mesh of morphMeshes) mesh.morphTargetInfluences![0] = value
      const t = series8 ? value : 1 - value
      const sourceWidth = T.MathUtils.lerp(sizes.rectangle.x, sizes.round.x, t)
      const sourceHeight = series8
        ? T.MathUtils.lerp(sizes.rectangle.y, sizes.round.y, t)
        : T.MathUtils.lerp(sizes.rectangle.z, sizes.round.z, t)
      const sx = T.MathUtils.lerp(displaySize.rectangle.width, displaySize.round.width, t) / sourceWidth
      const sy = T.MathUtils.lerp(displaySize.rectangle.height, displaySize.round.height, t) / sourceHeight
      root.scale.set(sx, sy, sx)
      root.position.copy(center).multiply(root.scale).negate()
      root.position.z += displayDepth
      root.updateMatrix()
      asset.bounds.copy(bounds).applyMatrix4(root.matrix)
      // Project the display in its plane as the rim moves. Drawing and pointer
      // hit testing both use these UVs, so the moving triangles never stretch icons.
      const uv = screen.geometry.attributes.uv
      const size = displaySize[shape]
      for (let i = 0; i < uv.count; i++) {
        screen.getVertexPosition(i, vertex)
        uv.setXY(i, 0.5 + vertex.x * sx / size.width,
          0.5 + (series8 ? -vertex.y : vertex.z) * sy / size.height)
      }
      uv.needsUpdate = true
    }
    function setShape(next: WatchShape, animate: boolean) {
      shape = next
      start = weight
      target = shape === 'round' ? roundWeight : 1 - roundWeight
      elapsed = 0
      const size = displaySize[shape]
      display.setRound(shape === 'round', size.width, size.height, animate)
      pose(animate ? start : target)
    }
    function updateShape(seconds: number, reducedMotion: boolean) {
      if (weight === target) return false
      elapsed += seconds
      const mix = reducedMotion ? 1 : T.MathUtils.smoothstep(elapsed, 0, shapeTransitionSeconds)
      pose(T.MathUtils.lerp(start, target, mix))
      return true
    }
    if (series8) {
      const rawFabrics = await gltf.parser.getDependencies('material') as T.MeshStandardMaterial[]
      // Upgrade the woven nylon Sport Loop to physical fabric with grazing sheen.
      const fabrics = rawFabrics.map((source) => {
        if (source.map) source.map.anisotropy = 4
        if (source.normalMap) source.normalMap.anisotropy = 4
        return new T.MeshPhysicalMaterial({
          name: source.name,
          envMap: environment,
          map: source.map,
          normalMap: source.normalMap,
          normalScale: source.normalScale.clone().multiplyScalar(1.35),
          aoMap,
          side: T.DoubleSide,
          metalness: 0,
          roughness: 0.87,
          sheen: 0.88,
          sheenRoughness: 0.54,
          sheenColor: new T.Color(sportLoopSheen[source.name] ?? 0x999999),
          envMapIntensity: 0.55,
        })
      })
      const loops = ['SportLoop0', 'SportLoop1'].map(meshNamed)
      return {
        ...asset,
        setSeriesCase(id: Series8Finish) {
          const { group, color } = series8Finishes[id]
          const aluminum = group === 'Aluminum'
          const coatedSteel = !aluminum && id !== 'steel-silver' && id !== 'hermes-silver'
          seriesCase!.color.setHex(color)
          // Bead-blasted anodized aluminum scatters studio lights softly;
          // 316L stainless steel is mirror-polished, with PVD/DLC adding optical depth.
          seriesCase!.metalness = aluminum ? 0.93 : coatedSteel ? 0.98 : 1
          seriesCase!.roughness = aluminum ? 0.42 : coatedSteel ? 0.145 : 0.115
          seriesCase!.normalMap = aluminum ? aluminumGrain.normalMap : null
          seriesCase!.roughnessMap = aluminum ? aluminumGrain.roughnessMap : null
          seriesCase!.clearcoat = aluminum ? 0.045 : coatedSteel ? 0.16 : 0
          seriesCase!.clearcoatRoughness = aluminum ? 0.36 : 0.1
          seriesCase!.envMapIntensity = aluminum ? 0.95 : coatedSteel ? 1.12 : 1.05
          seriesCase!.needsUpdate = true
          if (seriesGlass) {
            // Aluminum Series 8 uses Ion-X glass (IOR 1.52); Steel/Hermès uses Sapphire (IOR 1.77).
            seriesGlass.ior = aluminum ? 1.52 : 1.77
          }
        },
        setSportLoop(name: string) {
          const fabric = fabrics.find(material => material.name === name)
          if (fabric) for (const loop of loops) loop.material = fabric
        },
        setShape,
        updateShape,
      }
    }
    return { ...asset, setShape, updateShape }
  }

  const models = new Map<WatchModel, ReturnType<typeof loadModel>>()
  function getModel(id: WatchModel) {
    let pending = models.get(id)
    if (!pending) {
      pending = loadModel(id).catch(error => {
        models.delete(id)
        throw error
      })
      models.set(id, pending)
    }
    return pending
  }

  return {
    model,
    display,
    getModel,
    setCaseFinish,
    setBandColor,
    updateAppearance,
  }
}
