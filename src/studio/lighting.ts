import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

export function lightStudio(renderer: T.WebGLRenderer, scene: T.Scene) {
  const pmrem = new T.PMREMGenerator(renderer)
  const room = new RoomEnvironment()

  // Studio product-photography rig: negative-fill black flags paired with
  // bright strip softboxes create high-contrast specular rolloff on titanium
  // chamfers, the fluted Digital Crown, and sapphire glass.
  const darkFlag = new T.MeshBasicMaterial({ color: 0x101318 })
  const softboxWarm = new T.MeshBasicMaterial({ color: new T.Color(3.6, 3.5, 3.35) })
  const softboxCool = new T.MeshBasicMaterial({ color: new T.Color(2.4, 2.7, 3.2) })

  const rearFlag = new T.Mesh(new T.PlaneGeometry(10, 14), darkFlag)
  rearFlag.position.set(1.2, -0.5, -7.2)
  rearFlag.rotation.z = -0.15
  room.add(rearFlag)

  const sideFlag = new T.Mesh(new T.PlaneGeometry(8, 14), darkFlag)
  sideFlag.position.set(-6.8, 0, 2.5)
  sideFlag.lookAt(0, 0, 0)
  room.add(sideFlag)

  const keyStrip = new T.Mesh(new T.PlaneGeometry(1.4, 14), softboxWarm)
  keyStrip.position.set(-4.4, 2.2, 5.5)
  keyStrip.lookAt(0, 0, 0)
  room.add(keyStrip)

  const overheadBox = new T.Mesh(new T.PlaneGeometry(7, 4.5), softboxWarm)
  overheadBox.position.set(-0.6, 7.2, 1.5)
  overheadBox.lookAt(0, 0, 0)
  room.add(overheadBox)

  const rimStrip = new T.Mesh(new T.PlaneGeometry(2.6, 15), softboxCool)
  rimStrip.position.set(6.2, 1.2, -3.2)
  rimStrip.lookAt(0, 0, 0)
  room.add(rimStrip)

  scene.environment = pmrem.fromScene(room, 0.03).texture
  room.dispose()
  pmrem.dispose()
  scene.environmentIntensity = 0.92

  // Keep ambient fill restrained so band corrugations and crown grooves hold depth.
  scene.add(new T.HemisphereLight(0xf6f9fc, 0x5c6978, 0.58))

  const key = new T.DirectionalLight(0xfffaf2, 2.55)
  key.position.set(-6.5, 11.5, 9.5)
  scene.add(key)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, {
    left: -6.5,
    right: 6.5,
    top: 6.5,
    bottom: -6.5,
    near: 6,
    far: 26,
  })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.00008
  key.shadow.normalBias = 0.004
  key.shadow.radius = 2.2
  key.shadow.intensity = 0.62

  // Cool rim light separates titanium edges and Ocean Band loops from the backdrop.
  const rim = new T.DirectionalLight(0xdceaff, 0.95)
  rim.position.set(8.5, 5.5, -9)
  scene.add(rim)

  // Soft lower-front fill keeps dark ceramic and inner band folds legible.
  const fill = new T.DirectionalLight(0xf0f4fa, 0.42)
  fill.position.set(4.5, -5.5, 8.5)
  scene.add(fill)
}
