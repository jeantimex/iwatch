import * as T from 'three'

// tools/bake-occlusion.py stores ambient visibility at each vertex for both
// ends of the shape morph. Reuse Three's AO lighting and UV transform so
// direct light, screen emission and the moving shadows stay independent.
export async function loadOcclusion(url: string, model: Promise<{ scene: T.Object3D }>) {
  try {
    const [response, { scene }] = await Promise.all([fetch(url), model])
    if (!response.ok) throw new Error(response.statusText)
    return attachOcclusion(scene, new Uint8Array(await response.arrayBuffer()))
  } catch (error) {
    // Older model exports can still render without baked lighting.
    console.warn('Occlusion unavailable', error)
    return null
  }
}

function attachOcclusion(root: T.Object3D, data: Uint8Array) {
  const header = data.indexOf(10)
  const counts: Record<string, number> = JSON.parse(
    new TextDecoder().decode(data.subarray(0, header)),
  )
  let offset = header + 1
  for (const [name, count] of Object.entries(counts)) {
    const mesh = root.getObjectByName(name) as T.Mesh
    const values = data.subarray(offset, offset + count * 2)
    if (mesh.geometry.attributes.position.count !== count || values.length !== count * 2)
      throw new Error(`Invalid occlusion data for ${name}`)
    mesh.geometry.setAttribute('uv1', new T.BufferAttribute(values, 2, true))
    offset += values.length
  }

  // Sample a black-to-white ramp between its two texel centers.
  const ramp = new T.DataTexture(new Uint8Array([0, 255]), 2, 1, T.RedFormat)
  ramp.channel = 1
  ramp.minFilter = ramp.magFilter = T.LinearFilter
  ramp.matrixAutoUpdate = false
  ramp.needsUpdate = true
  return ramp
}

export function blendOcclusion(ramp: T.Texture, weight: number) {
  ramp.matrix.set(0.5 * (1 - weight), 0.5 * weight, 0.25, 0, 0, 0.5, 0, 0, 1)
}
