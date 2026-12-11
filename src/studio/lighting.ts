import * as T from 'three'

export function lightStudio(renderer: T.WebGLRenderer, scene: T.Scene) {
  // A product table: softboxes around a dim room. Metal needs the contrast
  // between lit and unlit directions, and the flat crystal stays close to black
  // except where one card grazes its corner.
  const studio = new T.Scene()
  const room = new T.Mesh(
    new T.SphereGeometry(40, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      vertexShader: `
        varying vec3 direction;
        void main(){
          direction=position;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec3 direction;
        void main(){
          vec3 d=normalize(direction);
          // Pale walls and a lighter ceiling. A black flag directly behind the
          // camera is all the flat crystal can see at rest, so the panel reads
          // as black, while the satin case still gathers the walls around it.
          float wall=mix(.3,.5,smoothstep(-.5,.75,d.y));
          float flag=smoothstep(.93,.985,d.z);
          gl_FragColor=vec4(vec3(.99,1.,1.02)*wall*(1.-.92*flag),1.);
        }`,
    }),
  )
  studio.add(room)

  // Softbox faces fall off toward their frames instead of ending at a hard edge.
  const face = document.createElement('canvas')
  face.width = face.height = 64
  const ctx = face.getContext('2d')!
  ctx.fillRect(0, 0, 64, 64)
  ctx.filter = 'blur(5px)'
  ctx.fillStyle = '#fff'
  ctx.fillRect(9, 9, 46, 46)
  const diffuser = new T.CanvasTexture(face)
  const panel = new T.PlaneGeometry()
  const cards: T.Material[] = []
  function card(width: number, height: number, position: [number, number, number], radiance: T.Color, tilt = 0) {
    const material = new T.MeshBasicMaterial({ color: radiance, map: diffuser, side: T.DoubleSide })
    const mesh = new T.Mesh(panel, material)
    mesh.scale.set(width, height, 1)
    mesh.position.set(...position)
    mesh.lookAt(0, 0, 0)
    mesh.rotateZ(tilt)
    studio.add(mesh)
    cards.push(material)
  }
  // Key softbox, matching the direction of the shadow-casting light.
  card(8, 8, [-5.2, 5, 6.6], new T.Color(6.4, 6.2, 5.9))
  // Tall strips draw a continuous highlight down each side of the case.
  card(1.5, 13, [8, 0.6, 2.4], new T.Color(7.2, 7.5, 8))
  card(1.8, 13, [-8.5, 0, -2], new T.Color(4.6, 4.7, 4.9))
  // Overhead and rear boxes keep the band and the back lit as the watch turns.
  card(9, 5, [0.5, 9, -1], new T.Color(3.4, 3.42, 3.5))
  card(9, 9, [2.5, 2.5, -9], new T.Color(2.3, 2.3, 2.36))
  // The table bounces a little light back into the underside.
  card(16, 16, [0, -9, 1], new T.Color(1.3, 1.3, 1.32))
  // One corner of this card crosses the screen at rest as a faint diagonal sheen.
  card(6, 6, [-2.2, 2.2, 10], new T.Color(0.8, 0.82, 0.85), Math.PI / 4)

  const pmrem = new T.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(studio, 0.015).texture
  pmrem.dispose()
  panel.dispose()
  diffuser.dispose()
  room.geometry.dispose()
  room.material.dispose()
  for (const material of cards) material.dispose()

  const key = new T.DirectionalLight(0xfff6ea, 1.1)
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
