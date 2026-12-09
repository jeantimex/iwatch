import * as T from 'three'

export function makeDigitalCrown(root: T.Object3D) {
  const assembly = root.getObjectByName('obj_33')!
  const cap = root.getObjectByName('obj_34') as T.Mesh
  const axle = root.getObjectByName('obj_40') as T.Mesh
  const vertex = new T.Vector3()
  function centerAt(mesh: T.Mesh, weight: number) {
    const bounds = new T.Box3()
    const weights = mesh.morphTargetInfluences!
    const previous = weights[0]
    weights[0] = weight
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++)
      bounds.expandByPoint(mesh.getVertexPosition(i, vertex))
    weights[0] = previous
    return bounds.getCenter(new T.Vector3())
  }

  const caps = [centerAt(cap, 0), centerAt(cap, 1)]
  const axles = [centerAt(axle, 0), centerAt(axle, 1)]
  const pivot = new T.Vector3()
  const axis = new T.Vector3()
  let lastWeight = -1
  let angle = 0, travel = 0, pressing = false, dirty = false
  return {
    turn(pixels: number) {
      angle = (angle + pixels / 55) % (2 * Math.PI)
      dirty = true
    },
    click() {
      pressing = true
    },
    update(seconds: number, reducedMotion: boolean) {
      const target = pressing ? 1 : 0
      const next = reducedMotion ? target : T.MathUtils.damp(travel, target, 38, seconds)
      const previous = travel
      travel = Math.abs(next - target) < 0.02 ? target : next
      if (travel === 1) pressing = false
      const weight = cap.morphTargetInfluences![0]
      if (!dirty && travel === previous && weight === lastWeight) return false
      lastWeight = weight
      pivot.lerpVectors(caps[0], caps[1], weight)
      axis.lerpVectors(axles[0], axles[1], weight).sub(pivot).normalize()
      // The mesh origin is the watch origin. Rotate about the spindle and
      // translate along its inward axis, including during a case morph.
      assembly.quaternion.setFromAxisAngle(axis, -angle)
      assembly.position.copy(pivot).applyQuaternion(assembly.quaternion).negate()
        .add(pivot).addScaledVector(axis, 0.13 * travel)
      dirty = false
      return true
    },
  }
}
