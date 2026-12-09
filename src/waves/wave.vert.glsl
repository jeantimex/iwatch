uniform float time,aspect,pixelRatio,layer,variants;
uniform vec4 bend;
uniform float clock;
uniform vec3 impacts[4];
uniform mat4 rotation;
#ifdef NOTE_QUAD
  attribute float glyph;
  attribute vec2 corner;
  uniform float viewportHeight;
  varying vec2 noteUv;
  varying float entryFade;
#endif
varying float energy,seed,note,tilt;
varying float glint;
#ifdef WATER_SURFACE
  varying vec2 surfaceCoord;
#endif
// Sum directional swells and their height gradients for coherent lighting.
void swell(vec2 p, vec2 direction, float frequency, float amplitude, float offset,
           inout vec3 displacement, inout vec2 slope) {
  float angle=dot(p,direction)*frequency-time*sqrt(1.8*frequency)+offset;
  displacement.xz+=direction*(.55*amplitude*cos(angle));
  displacement.y+=amplitude*sin(angle);
  slope+=direction*(amplitude*frequency*cos(angle));
}
void main(){
  seed=position.z;
  note=0.;
  // Travel along the strand independently of its slow shape changes.
  float t=.65*sin(time*.13);
  float flowRate=mix(.062,.047,layer);
  float travel=time*flowRate;
  float progress=position.x+travel*(.92+.16*seed);
  #ifdef NOTE_QUAD
    note=1.+mod(glyph-1.+floor(progress),variants);
    entryFade=smoothstep(0.,.045,min(fract(progress),1.-fract(progress)));
  #endif
  float x=(fract(progress)-.5)*2.8;
  #ifdef WATER_SURFACE
    // The continuous mesh stays in place while the particles drift over it.
    x=(position.x-.5)*2.8;
    surfaceCoord=position.xy;
  #endif
  float u=x*clamp(aspect,.8,2.2);
  float v=position.y*2.-1.;
  float phase=u*bend.z+t+bend.x+.32*sin(u*.79+time*.087+bend.y);
  vec2 patchCoord=vec2(x*aspect,v*.55);
  vec3 displacement=vec3(0.);
  vec2 slope=vec2(0.);
  swell(patchCoord,vec2(.94,.342),3.3,.082,bend.x,displacement,slope);
  swell(patchCoord,vec2(-.6,.8),6.4,.044,bend.y,displacement,slope);
  swell(patchCoord,vec2(.42,-.908),14.,.015,bend.x+bend.y,displacement,slope);
  swell(patchCoord,vec2(.8,.6),28.,.005,bend.y,displacement,slope);
  x+=displacement.x/aspect;
  float y=.14*sin(phase)+.06*sin(bend.w*u-.6*t+bend.y)-.12+layer*.09
    -patchCoord.y*.23+displacement.y;
  float z=patchCoord.y+displacement.z+layer*.12;
  vec3 normal=normalize(mat3(rotation)*vec3(-slope.x,1.,.23-slope.y));
  glint=pow(max(dot(normal,normalize(vec3(-.24,.88,.41))),0.),24.);
  tilt=.35*atan(slope.x);
  if(note>.5){
    float bob=time*mix(1.55,2.35,seed)+6.283*position.x;
    float sway=time*mix(.85,1.4,seed)+6.283*seed;
    y+=(.025+.014*seed)*sin(bob);
    x+=.014*sin(sway)/max(aspect,.6);
    tilt+=.16*cos(bob)+.07*sin(sway);
  }
  vec3 rotated=mat3(rotation)*vec3(x*aspect,y,z);
  float w=1.-.18*tanh(rotated.z);
  gl_Position=vec4(rotated.x/aspect,rotated.y,w*.99999,w);
  vec2 screenCenter=gl_Position.xy/w;
  float response=0.;
  for(int i=0;i<4;i++){
    float age=(clock-impacts[i].z)*.5;
    if(age>=0. && age<1.8){
      vec2 delta=(screenCenter-impacts[i].xy)*vec2(aspect,1.);
      float radius=length(delta);
      float front=(radius-age*.43)/.09;
      float envelope=exp(-front*front)*smoothstep(0.,.07,age)*(1.-smoothstep(.15,1.8,age));
      float crest=envelope*cos(front*2.4);
      gl_Position.xy+=w*.058*crest*delta/(.025+radius)/vec2(aspect,1.);
      response+=envelope;
    }
  }
  float pulse=pow(.5+.5*cos((x-2.8*travel)*4.5+v*.8),7.);
  energy=.26+.32*seed+.42*pulse+.35*min(response,1.);
  float beacon=smoothstep(.974,1.,seed);
  gl_PointSize=pixelRatio*(2.8+seed*2.8+beacon*(6.+5.*pulse))/w;
  #ifdef NOTE_QUAD
    vec2 offset=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*corner;
    gl_Position.xy+=offset*(32.+6.*seed)*w/viewportHeight/vec2(aspect,1.);
    noteUv=vec2(corner.x,-corner.y)*.5+.5;
  #endif

}
