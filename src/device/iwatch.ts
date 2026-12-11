import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { shapeTransitionSeconds } from './round-grid'
import { makeDigitalCrown } from './digital-crown'
import { makeWatchDisplay } from './watch-display'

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
  natural: { color: 0xd0c6ba, roughness: 0.46, envMapIntensity: 1.05, screw: 0x767d87 },
  black: { color: 0x827f7e, roughness: 0.44, envMapIntensity: 0.95, screw: 0x2e3238 },
} as const

export const series8Finishes = {
  'aluminum-silver': { group: 'Aluminum', name: 'Silver', color: 0xcaccce },
  'aluminum-midnight': { group: 'Aluminum', name: 'Midnight', color: 0x313842 },
  'aluminum-starlight': { group: 'Aluminum', name: 'Starlight', color: 0xd1c6bc },
  'aluminum-red': { group: 'Aluminum', name: '(PRODUCT)RED', color: 0xb92844 },
  'steel-graphite': { group: 'Stainless steel', name: 'Graphite', color: 0x686765 },
  'steel-silver': { group: 'Stainless steel', name: 'Silver', color: 0xe2e3e5 },
  'steel-gold': { group: 'Stainless steel', name: 'Gold', color: 0xceba99 },
  'hermes-silver': { group: 'Hermès stainless steel', name: 'Silver', color: 0xe2e3e5 },
  'hermes-space-black': { group: 'Hermès stainless steel', name: 'Space Black', color: 0x373839 },
} as const

export type Series8Finish = keyof typeof series8Finishes

export const bandColors = {
  orange: { color: 0xe86230, sheen: 0xf59a62 },
  green: { color: 0xa9dfa3, sheen: 0xd6f5d0 },
  blue: { color: 0x5a6672, sheen: 0x9aa6b2 },
  black: { color: 0x2a2a29, sheen: 0x575757 },
} as const

export type CaseFinish = keyof typeof caseFinishes
export type WatchModel = 'ultra' | 'series8'
export type WatchShape = 'rectangle' | 'round'
export type BandColor = keyof typeof bandColors

function makeMicroGrainTexture(size = 256, repeat = 10) {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(size, size)
  const data = image.data
  let seed = 1337
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 16807) % 2147483647
    const value = 112 + ((seed & 0xff) % 32)
    data[i] = value
    data[i + 1] = value
    data[i + 2] = value
    data[i + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
  const texture = new T.CanvasTexture(canvas)
  texture.wrapS = T.RepeatWrapping
  texture.wrapT = T.RepeatWrapping
  texture.repeat.set(repeat, repeat)
  return texture
}

export function makeIwatch(initialCase: CaseFinish, initialBand: BandColor, environment: T.Texture) {
  const model = new T.Group()
  const base = import.meta.env.BASE_URL
  const loader = new GLTFLoader()

  const titaniumGrain = makeMicroGrainTexture(256, 14)
  const elastomerGrain = makeMicroGrainTexture(256, 8)

  const initCase = caseFinishes[initialCase]
  const initBand = bandColors[initialBand]

  const titanium = new T.MeshPhysicalMaterial({
    envMap: environment,
    color: initCase.color,
    metalness: 0.98,
    roughness: initCase.roughness,
    bumpMap: titaniumGrain,
    bumpScale: 0.0022,
    envMapIntensity: initCase.envMapIntensity,
  })
  const bezelGasket = new T.MeshStandardMaterial({
    color: 0x14161a,
    metalness: 0.08,
    roughness: 0.58,
    envMapIntensity: 0.5,
  })
  const sapphireGlass = new T.MeshPhysicalMaterial({
    envMap: environment,
    color: 0xffffff,
    transparent: true,
    opacity: 0.1,
    metalness: 0,
    roughness: 0.03,
    ior: 1.77,
    envMapIntensity: 1.35,
    depthWrite: false,
  })
  const frontCrystal = {
    envMap: environment,
    metalness: 0,
    roughness: 0.02,
    ior: 1.77,
    // Sapphire over a black panel: the room stays faint and only softboxes read.
    envMapIntensity: 0.2,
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
    color: 0x0e1014,
    metalness: 0.08,
    roughness: 0.1,
    clearcoat: 0.95,
    clearcoatRoughness: 0.06,
    envMapIntensity: 0.9,
  })
  const sensorRings = new T.MeshStandardMaterial({
    color: 0x48505c,
    metalness: 0.88,
    roughness: 0.18,
    envMapIntensity: 1.0,
  })
  const engraving = new T.MeshStandardMaterial({
    color: 0x9aa2ae,
    metalness: 0.65,
    roughness: 0.32,
  })
  const screwMetal = new T.MeshStandardMaterial({
    color: initCase.screw,
    metalness: 0.94,
    roughness: 0.2,
    envMapIntensity: 1.0,
  })
  const buttonAccent = new T.MeshPhysicalMaterial({
    color: initBand.color,
    metalness: 0.18,
    roughness: 0.28,
    clearcoat: 0.25,
    clearcoatRoughness: 0.3,
    envMapIntensity: 0.8,
  })
  const bandSilicone = new T.MeshPhysicalMaterial({
    color: initBand.color,
    metalness: 0,
    // Fluoroelastomer has a dry, soft-touch surface: a broad dim highlight and
    // a pale bloom toward grazing angles instead of a plastic glint.
    roughness: 0.82,
    bumpMap: elastomerGrain,
    bumpScale: 0.0025,
    ior: 1.43,
    specularIntensity: 0.32,
    sheen: 0.55,
    sheenRoughness: 0.5,
    sheenColor: new T.Color(initBand.sheen),
    envMapIntensity: 0.55,
  })

  const caseFrom = {
    color: titanium.color.clone(),
    screw: screwMetal.color.clone(),
    roughness: titanium.roughness,
    envMapIntensity: titanium.envMapIntensity,
  }
  const caseTo = {
    color: titanium.color.clone(),
    screw: screwMetal.color.clone(),
    roughness: titanium.roughness,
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
    caseFrom.roughness = titanium.roughness
    caseFrom.envMapIntensity = titanium.envMapIntensity
    caseTo.color.setHex(spec.color)
    caseTo.screw.setHex(spec.screw)
    caseTo.roughness = spec.roughness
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
      titanium.roughness = T.MathUtils.lerp(caseFrom.roughness, caseTo.roughness, t)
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
    const file = series8 ? 'apple-watch-series-8.glb' : 'apple-watch-round.glb'
    const gltf = await loader.loadAsync(`${base}models/${file}`)
    const root = gltf.scene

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
    const seriesCase = series8 ? new T.MeshStandardMaterial({ envMap: environment }) : undefined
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
      glass.material = new T.MeshPhysicalMaterial({
        ...frontCrystal, color: 0, roughness: 0.065, envMapIntensity: 0.95,
        // Screen-blend the reflection so bright icon details retain their contrast.
        transparent: true, opacity: 0.42, premultipliedAlpha: true, depthWrite: false,
        blending: T.CustomBlending, blendSrc: T.OneMinusDstColorFactor, blendDst: T.OneFactor,
        blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
      })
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
      const fabrics = await gltf.parser.getDependencies('material') as T.MeshStandardMaterial[]
      const loops = ['SportLoop0', 'SportLoop1'].map(meshNamed)
      return {
        ...asset,
        setSeriesCase(id: Series8Finish) {
          const { group, color } = series8Finishes[id]
          const aluminum = group === 'Aluminum'
          seriesCase!.color.setHex(color)
          // The anodized surface scatters the studio lights into a broad satin highlight.
          seriesCase!.metalness = aluminum ? 0.9 : 1
          seriesCase!.roughness = aluminum ? 0.48 : 0.12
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
