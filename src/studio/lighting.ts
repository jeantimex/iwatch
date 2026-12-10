import * as T from 'three'

export function lightStudio(renderer: T.WebGLRenderer, scene: T.Scene) {
  // Broad window light and a narrow bounce on the opposite side describe the
  // curvature of the case. A dark card leaves a clean break in the reflections.
  const studio = new T.Scene()
  studio.background = new T.Color(0.18, 0.185, 0.19)
  const panel = new T.PlaneGeometry()
  function card(width: number, height: number, position: T.Vector3, radiance: T.Color, tilt = 0) {
    const mesh = new T.Mesh(panel, new T.MeshBasicMaterial({ color: radiance }))
    mesh.scale.set(width, height, 1)
    mesh.position.copy(position)
    mesh.lookAt(0, 0, 0)
    mesh.rotateZ(tilt)
    studio.add(mesh)
    return mesh.material
  }
  const cards = [
    card(6, 9, new T.Vector3(-3.4, 3.2, 4.8), new T.Color(4.8, 4.65, 4.45)),
    card(2.3, 10, new T.Vector3(5, 0.8, 1.8), new T.Color(1.85, 1.95, 2.1)),
    card(7, 4, new T.Vector3(0.5, 5.3, -3.8), new T.Color(2.1, 2.12, 2.16)),
    card(7, 8, new T.Vector3(2.8, -2, 5.5), new T.Color(0.035, 0.038, 0.04)),
    // A slim bounce beside the camera gives the flat crystal a reflection at rest.
    card(0.48, 5, new T.Vector3(-0.38, 0.3, 4.6), new T.Color(2.0, 2.05, 2.1), -0.55),
  ]
  const pmrem = new T.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(studio, 0.08).texture
  pmrem.dispose()
  panel.dispose()
  for (const material of cards) material.dispose()

  const key = new T.DirectionalLight(0xfff8ef, 1.25)
  key.position.set(-7, 8, 7)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -6.5, right: 6.5, top: 6.5, bottom: -6.5, near: 5, far: 26 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.00008
  key.shadow.normalBias = 0.004
  key.shadow.radius = 2.2
  key.shadow.intensity = 0.78
  scene.add(key)
  return scene.environment
}
