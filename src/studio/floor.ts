import * as T from 'three'
// The grid, contact shadow, and reflection share the same horizontal plane.
export function addFloor(scene: T.Scene, floor: number, theme: { value: number }) {
  const grid = new T.Mesh(
    new T.PlaneGeometry(120, 120),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { theme },
      vertexShader: `
      varying vec2 ground;
      varying float depth;
      void main(){
        ground=position.xy;
        vec4 viewPosition=modelViewMatrix*vec4(position,1.);
        depth=-viewPosition.z;
        gl_Position=projectionMatrix*viewPosition;
      }`,
      fragmentShader: `
      uniform float theme;
      varying vec2 ground;
      varying float depth;
      void main(){
        vec2 cell=ground/1.2;
        vec2 footprint=max(fwidth(cell),vec2(.0001));
        vec2 distanceToLine=abs(fract(cell+.5)-.5)/footprint;
        vec2 lines=(1.-smoothstep(vec2(0.),vec2(1.),distanceToLine))
          *(1.-smoothstep(vec2(.22),vec2(.85),footprint));
        float fog=exp(-.0011*depth*depth)*(1.-smoothstep(35.,58.,length(ground)));
        vec3 color=mix(vec3(.36,.47,.57),vec3(.51,.65,.82),theme);
        gl_FragColor=vec4(color,max(lines.x,lines.y)*fog*.18);
      }`,
    }),
  )
  grid.rotation.x = -Math.PI / 2
  grid.position.y = floor
  grid.renderOrder = -1
  scene.add(grid)
  const shade = document.createElement('canvas')
  shade.width = shade.height = 256
  const ctx = shade.getContext('2d')!,
    gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
  gradient.addColorStop(0, 'rgba(45,55,66,.51)')
  gradient.addColorStop(0.4, 'rgba(57,68,77,.29)')
  gradient.addColorStop(1, 'rgba(65,75,88,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 256, 256)
  const shadow = new T.Mesh(
    new T.PlaneGeometry(10, 4.3),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(shade),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.position.set(0.35, floor + 0.01, 0)
  scene.add(shadow)
  return shadow
}
