import * as T from 'three'

export function lightStudio(renderer: T.WebGLRenderer, scene: T.Scene) {
  // A product table: gradient softboxes and dark negative-fill flags around a
  // controlled dim room. High contrast between lit strips and dark space gives
  // bead-blasted titanium, anodized aluminum, and mirror steel authentic depth.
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
          // Controlled studio walls and a slightly brighter ceiling. A black flag
          // directly behind the camera keeps the flat OLED crystal deep black.
          float wall=mix(.085,.31,smoothstep(-.55,.85,d.y));
          // Broad side bounce gives flat button caps a gradient between strip lights.
          float bounce=smoothstep(.45,.98,abs(d.x)) * smoothstep(-.75,.55,d.y+.32*d.z);
          wall+=.24*bounce;
          float flag=smoothstep(.92,.985,d.z);
          gl_FragColor=vec4(vec3(.98,1.,1.03)*wall*(1.-.94*flag),1.);
        }`,
    }),
  )
  studio.add(room)

  // Softbox diffuser with a hotter core and feathered falloff toward its frame
  // so reflections wrap smoothly across curved metal bevels and crystal edges.
  const face = document.createElement('canvas')
  face.width = face.height = 128
  const ctx = face.getContext('2d')!
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, 128, 128)
  ctx.filter = 'blur(8px)'
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 58)
  grad.addColorStop(0, '#ffffff')
  grad.addColorStop(0.55, '#dcdcdc')
  grad.addColorStop(1, '#787878')
  ctx.fillStyle = grad
  ctx.fillRect(14, 14, 100, 100)
  const diffuser = new T.CanvasTexture(face)
  const panel = new T.PlaneGeometry()
  const cards: T.Material[] = []
  function card(
    width: number,
    height: number,
    position: [number, number, number],
    radiance: T.Color,
    tilt = 0,
    useDiffuser = true,
  ) {
    const material = new T.MeshBasicMaterial({
      color: radiance,
      map: useDiffuser ? diffuser : null,
      side: T.DoubleSide,
    })
    const mesh = new T.Mesh(panel, material)
    mesh.scale.set(width, height, 1)
    mesh.position.set(...position)
    mesh.lookAt(0, 0, 0)
    mesh.rotateZ(tilt)
    studio.add(mesh)
    cards.push(material)
  }
  // Warm-neutral key softbox, matching the shadow-casting key light.
  card(7.5, 10, [-5.4, 5.2, 6.5], new T.Color(6.4, 6.25, 6.0), -0.22)
  // Tall crisp strip lights draw continuous vertical highlights down case flanks.
  card(2.6, 17, [8.2, 0.8, 2.5], new T.Color(5.1, 5.3, 5.6), 0.1)
  card(2.4, 16, [-8.6, 0.2, -1.8], new T.Color(4.1, 4.25, 4.5), -0.16)
  // Overhead and rear softboxes separate the band, lugs, and ceramic back.
  card(12, 4.2, [0.4, 9.2, -0.8], new T.Color(5.2, 5.3, 5.5))
  card(9.5, 9.5, [2.6, 2.6, -9.2], new T.Color(2.8, 2.9, 3.05))
  // Table bounce lifts the underside without washing out the shadow.
  card(16, 16, [0, -9.2, 1], new T.Color(0.88, 0.9, 0.94))
  // Subtle dark negative-fill card adds crisp tonal separation on mirror steel.
  card(4.5, 11, [5.5, -1.2, 7.2], new T.Color(0.03, 0.03, 0.035), 0, false)
  // One corner of this card grazes the screen at rest as a faint diagonal sheen.
  card(6, 6, [-2.2, 2.2, 10], new T.Color(0.85, 0.88, 0.92), Math.PI / 4)

  const pmrem = new T.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(studio, 0.012).texture
  pmrem.dispose()
  panel.dispose()
  diffuser.dispose()
  room.geometry.dispose()
  room.material.dispose()
  for (const material of cards) material.dispose()

  const key = new T.DirectionalLight(0xfff7ec, 1.05)
  key.position.set(-7, 8, 7)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, {
    left: -6.5,
    right: 6.5,
    top: 6.5,
    bottom: -6.5,
    near: 5,
    far: 26,
  })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.00008
  key.shadow.normalBias = 0.004
  // The baked recess shading carries the small details. Keep the cast
  // shadow across the far side of the band soft like a large diffuser.
  key.shadow.radius = 7
  key.shadow.intensity = 0.58
  scene.add(key)

  // Cool rim light carves out the crown, lugs, and band ribs against the studio.
  const rim = new T.DirectionalLight(0xeaf2ff, 0.55)
  rim.position.set(8, 4.5, -7)
  scene.add(rim)

  // Gentle studio fill keeps matte fluoroelastomer and woven nylon shadows natural.
  const fill = new T.HemisphereLight(0xf6f8fb, 0x7c8796, 0.14)
  scene.add(fill)

  return scene.environment
}
