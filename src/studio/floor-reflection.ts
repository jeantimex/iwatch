import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'

export function makeFloorReflection(device: T.Group) {
  // The reflected camera sees the physical iPod; the waves live in screen space.
  device.traverse((part) => part.layers.enable(1))
  const mirror = new Reflector(new T.PlaneGeometry(120, 120), {
    textureWidth: 512,
    textureHeight: 512,
    multisample: 0,
    clipBias: 0.001,
    shader: {
      uniforms: {
        tDiffuse: { value: null },
        textureMatrix: { value: new T.Matrix4() },
        color: { value: new T.Color() },
      },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 projected;
        varying vec2 ground;
        void main(){
          ground=position.xy;
          projected=textureMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        varying vec4 projected;
        varying vec2 ground;
        void main(){
          vec2 uv=projected.xy/projected.w;
          float distanceFromBase=length(ground*vec2(.75,1.));
          float fade=exp(-.12*distanceFromBase);
          vec2 stepUV=vec2(.0015+.003*(1.-fade));
          vec4 sampleColor=vec4(0.);
          for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
            float weight=float((2-abs(x))*(2-abs(y)))/16.;
            sampleColor+=texture2D(tDiffuse,uv+vec2(float(x),float(y))*stepUV)*weight;
          }
          gl_FragColor=vec4(sampleColor.rgb/max(.001,sampleColor.a),sampleColor.a*.35*fade);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    },
  })
  mirror.camera.layers.set(1)
  const material = mirror.material as T.ShaderMaterial
  material.transparent = true
  material.depthWrite = false
  mirror.rotation.x = -Math.PI / 2
  mirror.renderOrder = -2
  const reflect = mirror.onBeforeRender.bind(mirror)
  const lastView = new T.Matrix4(),
    lastProjection = new T.Matrix4()
  // A stationary device needs one reflection while the UI particles keep moving.
  let dirty = true
  mirror.onBeforeRender = (...args) => {
    const camera = args[2]
    if (
      !dirty &&
      lastView.equals(camera.matrixWorld) &&
      lastProjection.equals(camera.projectionMatrix)
    )
      return
    reflect(...args)
    lastView.copy(camera.matrixWorld)
    lastProjection.copy(camera.projectionMatrix)
    dirty = false
  }
  return {
    mirror,
    invalidate() {
      dirty = true
    },
  }
}
