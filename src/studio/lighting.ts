import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
export function lightStudio(renderer: T.WebGLRenderer, scene: T.Scene) {
  const pmrem = new T.PMREMGenerator(renderer),
    room = new RoomEnvironment()
  // A black flag and a strip softbox give polished steel a legible reflection.
  const flag = new T.Mesh(new T.PlaneGeometry(9, 13), new T.MeshBasicMaterial({ color: 0x222629 }))
  flag.position.set(0.8, -0.9, -7)
  flag.rotation.z = -0.17
  room.add(flag)
  const strip = new T.Mesh(
    new T.PlaneGeometry(0.8, 13),
    new T.MeshBasicMaterial({ color: new T.Color(3.4, 3.4, 3.4) }),
  )
  strip.position.set(-4.15, 0, -6.7)
  strip.rotation.z = -0.17
  room.add(strip)
  const rimLight = new T.Mesh(new T.PlaneGeometry(3.5, 16), strip.material)
  rimLight.position.set(5.8, 1, -2.4)
  rimLight.lookAt(0, 0, 0)
  room.add(rimLight)
  scene.environment = pmrem.fromScene(room, 0.01).texture
  room.dispose()
  pmrem.dispose()
  scene.environmentIntensity = 0.84
  scene.add(new T.HemisphereLight(0xffffff, 0xb2c0cf, 1.25))
  const key = new T.DirectionalLight(0xfffcf6, 2.1)
  key.position.set(-7, 12, 8)
  scene.add(key)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6.5, bottom: -6.5, near: 7, far: 24 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.000045
  key.shadow.normalBias = 0.001
  key.shadow.intensity = 0.48
}
