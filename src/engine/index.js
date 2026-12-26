// The living background. It reads two kinds of marker from the page:
//   data-stop  a section the camera reacts to. Its data-view, data-shape and
//              data-side say what to show while that section is on screen.
//   data-deep  a section that sits below the waterline (blue instead of white).
import * as THREE from 'three';
import { SHAPES, sample } from './shapes.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const VIEWS = {
  hero: { cam: [0, 1.75, 6.0], look: [0, -0.1, -1.5], surf: 1, shift: 0 },
  tank: { cam: [3.6, 2.5, 7.4], look: [0, -0.75, 0], surf: 1, shift: 1 },
  object: { cam: [0, 0.15, 8.6], look: [0, 0, 0], surf: 0, shift: 1 },
  calm: { cam: [0, 2.6, 6.2], look: [0, -0.6, -2], surf: 1, shift: 0 }
};

const COMMON = /* glsl */ `
uniform float uTime,uDpr; uniform vec2 uRes; uniform vec2 uBand[2];
uniform vec3 cSurf,cDeep,cInk,cHot,cBody,cPale;
float deepAt(vec2 frag){
  float y=(uRes.y-frag.y)/uDpr, x=frag.x/uDpr;
  float w=9.*sin(x*.009+uTime*1.1)+5.*sin(x*.021-uTime*1.7);
  float d=0.; for(int i=0;i<2;i++) d=max(d,smoothstep(-.7,.7,y-uBand[i].x-w)*(1.-smoothstep(-.7,.7,y-uBand[i].y-w)));
  return d;
}`;

// Shape of the water surface above the vortex pair. The troughs come from
// Bernoulli's equation for an ideal pair and its mirror image: eta ~ -u*u/2g.
const WATER = /* glsl */ `
uniform float uH,uStr; uniform sampler2D uRip; uniform vec4 uPlane;
float ripAt(vec2 p){
  vec2 uv=(p-uPlane.xy)/uPlane.zw; if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.) return 0.;
  vec2 s=vec2(textureSize(uRip,0)); vec2 q=uv*s-.5; vec2 f=fract(q); ivec2 i=ivec2(floor(q)); ivec2 m=ivec2(s)-1;
  #define T(a,b) texelFetch(uRip,clamp(i+ivec2(a,b),ivec2(0),m),0).r
  return mix(mix(T(0,0),T(1,0),f.x),mix(T(0,1),T(1,1),f.x),f.y);
}
float drift(float z,float s){ return s*(1.+.16*sin(z*.9-uTime*.55)+.07*sin(z*2.3-uTime*.9+s)); }
float speed(vec2 p){
  float a=p.x-drift(p.y,1.), b=p.x-drift(p.y,-1.);
  return uStr*(uH/(a*a+uH*uH)-uH/(b*b+uH*uH));
}
float water(vec2 p){
  float u=speed(p);
  return -.34*u*u+ripAt(p)+.022*sin(p.x*1.7+p.y*1.1+uTime*.9)+.016*sin(p.x*-2.6+p.y*2.1-uTime*1.2);
}`;

const STROKE_V = /* glsl */ `
${COMMON}${WATER}
in vec3 position; in float aSeed;
#ifdef FIELD
in vec2 aAt;
#else
in vec4 aP0,aD0,aU0,aM0,aP1,aD1,aU1,aM1;
uniform mat4 uM0,uM1; uniform vec3 uAx0,uAx1; uniform int uMode0,uMode1; uniform float uMix,uCalm;
#endif
uniform mat4 uView,uProj; uniform float uAlpha,uW,uGrow; uniform vec4 uPtr;
out float vTone,vA,vX;
vec3 spin(vec3 v,vec3 k,float a){ float c=cos(a),s=sin(a); return v*c+cross(k,v)*s+k*dot(k,v)*(1.-c); }
#ifndef FIELD
void place(vec4 P,vec4 D,vec4 U,vec4 M,mat4 W,vec3 ax,int mode,out vec3 p,out vec3 d,out vec3 n){
  p=P.xyz; d=D.xyz; n=U.xyz;
  if(mode==2){ if(M.w>0.){
      float L=2.2; p.x=mod(p.x+uTime*M.w+L,2.*L)-L;
      float th=.42*exp(-pow((p.x+.1)/.95,2.)), up=p.y>=0.?1.:-1.;
      float g=.42*exp(-pow((p.x+.02)/.95,2.));
      float y0=p.y; float lift=-.16*smoothstep(-.6,1.6,p.x)*exp(-y0*y0);
      p.y=up*sqrt(y0*y0+th*th*1.0)+lift; float y1=up*sqrt(y0*y0+g*g)-.16*smoothstep(-.6,1.6,p.x+.08)*exp(-y0*y0);
      d=normalize(vec3(.08,y1-p.y,0.)); } }
  else if(mode==3){
      float a=uTime*M.w*uStr; p=spin(p,vec3(0,0,1),a); d=spin(d,vec3(0,0,1),a);
      p.z=mod(p.z+uTime*.35+6.5+5.,13.)-6.5-3.; p.x+=drift(p.z,M.x); p.y+=.1*sin(p.z*1.1-uTime*.7); }
  else if(M.w!=0.){ float a=uTime*M.w; p=M.xyz+spin(p-M.xyz,ax,a); d=spin(d,ax,a); n=spin(n,ax,a); }
  p=(W*vec4(p,1.)).xyz; d=mat3(W)*d; n=mat3(W)*n;
}
#endif
void main(){
  vec3 p,d,n; float len,w,tone,fade=1.;
#ifdef FIELD
  vec2 at=aAt; at.y=mod(at.y-uPlane.y+uTime*.35,uPlane.w)+uPlane.y;
  float h=water(at), u=speed(at), e=.06;
  vec2 dir=normalize(vec2(u*.9,.75)); float h2=water(at+dir*e);
  p=vec3(at.x,h+.012,at.y); d=normalize(vec3(dir.x*e,h2-h,dir.y*e)); len=.1+.13*abs(u); n=vec3(0.);
  w=.34+.62*smoothstep(.1,1.1,abs(u)); tone=u<-.32?smoothstep(.32,.75,-u):0.; tone=u>.32?-smoothstep(.32,.75,u):tone; if(abs(u)>.62) tone=3.;
  fade=smoothstep(uPlane.y,uPlane.y+6.,at.y)*smoothstep(0.,1.5,uPlane.x+uPlane.z-abs(at.x)-uPlane.x*0.-0.)*(1.-smoothstep(3.4,4.8,at.y));
#else
  vec3 p0,d0,n0,p1,d1,n1;
  place(aP0,aD0,aU0,aM0,uM0,uAx0,uMode0,p0,d0,n0); place(aP1,aD1,aU1,aM1,uM1,uAx1,uMode1,p1,d1,n1);
  float t=clamp((uMix*1.55-aSeed*.55),0.,1.); t=t*t*t*(t*(t*6.-15.)+10.);
  float arc=sin(3.14159*t)*(1.-uCalm);
  p=mix(p0,p1,t); p+=arc*vec3(sin(aSeed*40.+p.y*2.),cos(aSeed*61.+p.x*1.5),sin(aSeed*23.+p.x*2.))*.55;
  float aa=arc*1.1*(aSeed>.5?1.:-1.); p=spin(p,vec3(0,1,0),aa*.5);
  d=mix(d0,d1*(dot(d0,d1)<0.?-1.:1.),t)+arc*.6*normalize(p1-p0+.001); d/=max(length(d),.001); n=mix(n0,n1,t);
  len=mix(aD0.w,aD1.w,t)*(1.+arc*1.4); w=mix(aU0.w,aU1.w,t); tone=mix(aP0.w,aP1.w,t);
  if(uMode1==3&&t>.5||uMode0==3&&t<=.5) fade=smoothstep(-8.5,-3.,p.z)*(1.-smoothstep(3.2,4.4,p.z));
#endif
  float lit=length(n)>.1?clamp(dot(normalize(n),normalize(vec3(-.45,.8,.55))),-1.,1.):.4;
  w*=.62+.6*max(lit,0.);
  vec4 a=uProj*uView*vec4(p-d*len*.5*uGrow,1.), b=uProj*uView*vec4(p+d*len*.5*uGrow,1.);
  if(a.w<.25||b.w<.25||aSeed>1.5){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vec2 asp=vec2(uRes.x/uRes.y,1.), sa=a.xy/a.w*asp, sb=b.xy/b.w*asp, dv=sb-sa; float dl=length(dv);
  vec2 dir2=dl>1e-5?dv/dl:vec2(1.,0.), nrm=vec2(-dir2.y,dir2.x);
  vec4 c=mix(a,b,position.x+.5);
  float px=w*uW*uDpr*clamp(7.5/c.w,.45,2.2)*(1.-.75*abs(position.x*2.)*step(.3,abs(position.x)));
  c.xy+=nrm/asp*position.y*(px/uRes.y)*2.*c.w*.5;
  // The pointer stirs whatever it passes through
  vec2 s=c.xy/c.w*asp-uPtr.xy*asp; float f=uPtr.z*exp(-dot(s,s)*26.);
  c.xy+=(vec2(-s.y,s.x)*1.5+s*.35)*f*uPtr.w/asp*c.w;
  gl_Position=c; vTone=tone; vA=uAlpha*fade; vX=position.y;
}`;
const STROKE_F = /* glsl */ `
${COMMON}
uniform float uSolid; in float vTone,vA,vX; out vec4 o;
void main(){
  float dp=deepAt(gl_FragCoord.xy);
  vec3 base=cInk;
  vec3 c=vTone>2.5?vec3(1.):vTone>0.?mix(base,cHot,smoothstep(.12,.75,vTone)):vTone<-1.5?mix(cPale,cBody*1.05,uSolid):mix(base,cBody,smoothstep(.12,.9,-vTone));
  float a=vA*(1.-smoothstep(.55,1.,abs(vX))); if(a<.01) discard; o=vec4(c,a);
}`;

export class Engine {
  constructor(canvas, o = {}) {
    this.canvas = canvas; this.o = o;
    const R = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!o.keep }));
    R.autoClear = false;
    const small = Math.min(innerWidth, screen.width) < 760 || (navigator.hardwareConcurrency || 8) <= 4;
    this.N = Math.round((small ? 6500 : 12000) * (o.density ?? 1)); this.F = Math.round((small ? 4200 : 9000) * (o.density ?? 1));
    this.maxDpr = small ? 1.6 : 2; this.dpr = Math.min(devicePixelRatio || 1, this.maxDpr);
    this.speed = o.speed ?? 1; this.calm = !!o.calm; this.time = 20; this.places = o.places || [];
    this.cam = new THREE.PerspectiveCamera(36, 1, 0.1, 80);
    this.view = { cam: [...VIEWS.hero.cam], look: [...VIEWS.hero.look], surf: o.fixed ? 0 : 1, sx: 0, sy: 0, zoom: 1 };
    this.depth = 0.85; this.strength = 1; this.H = 0.85; this.S = 1;
    this.rot = { yaw: 0, pitch: 0, vy: 0, vx: 0 }; this.focusRot = null;
    this.ptr = { x: 0, y: 0, z: 0, px: 0, py: 0 };
    this.cache = {}; this.mix = 1; this.solid = 0; this.solids = {};
    const plane = [-7.5, -13, 15, 18];
    const c = (h) => new THREE.Vector3(...[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));
    this.hex = c; this.hues = o.hues || {}; this.baseBody = c('#1a27c9');
    this.sim = { w: 90, h: 108, a: new Float32Array(90 * 108), b: new Float32Array(90 * 108) };
    this.rip = new THREE.DataTexture(new Float32Array(90 * 108), 90, 108, THREE.RedFormat, THREE.FloatType);
    const u = (this.u = {
      uTime: { value: 0 }, uDpr: { value: 1 }, uRes: { value: new THREE.Vector2(1, 1) }, uBand: { value: [new THREE.Vector2(-1e5, -1e5), new THREE.Vector2(-1e5, -1e5)] },
      cSurf: { value: c('#ffffff') }, cDeep: { value: c('#1a27c9') }, cInk: { value: c('#0b1145') }, cHot: { value: c('#ff4a26') }, cBody: { value: c('#1a27c9') }, cPale: { value: c('#ffffff') },
      uH: { value: 0.85 }, uStr: { value: 1 }, uRip: { value: this.rip }, uPlane: { value: new THREE.Vector4(...plane) },
      uView: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() }, uPtr: { value: new THREE.Vector4(0, 0, 0, 0.55) }, uW: { value: 2.5 }, uGrow: { value: 1 }, uSolid: { value: 0 }
    });
    const mat = (v, f, extra = {}, p = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float;precision highp int;precision highp sampler2D;\n' + v, fragmentShader: 'precision highp float;precision highp int;precision highp sampler2D;\n' + f, uniforms: { ...u, ...extra }, transparent: true, depthWrite: false, ...p });
    this.mat = mat;
    this.scene = new THREE.Scene();
    const quad = new THREE.PlaneGeometry(2, 2);
    const add = (m, order) => { m.frustumCulled = false; m.renderOrder = order; this.scene.add(m); return m; };
    add(new THREE.Mesh(quad, mat('in vec3 position;void main(){gl_Position=vec4(position.xy,.9999,1.);}', `${COMMON} out vec4 o; void main(){ float d=deepAt(gl_FragCoord.xy); o=vec4(mix(cSurf,cDeep,d),1.); }`, {}, { depthTest: false, transparent: false })), 0);

    // Water
    const wg = new THREE.PlaneGeometry(1, 1, 170, 150);
    this.water = add(new THREE.Mesh(wg, mat(`${COMMON}${WATER} in vec3 position; uniform mat4 uView,uProj; out vec3 vP; out vec3 vN; out float vU;
      void main(){ vec2 q=uPlane.xy+(position.xy+.5)*uPlane.zw; float h=water(q),e=.07; vN=normalize(vec3(h-water(q+vec2(e,0.)),e,h-water(q+vec2(0.,e)))); vP=vec3(q.x,h,q.y); vU=speed(q); gl_Position=uProj*uView*vec4(vP,1.); }`,
      `${COMMON} uniform float uAlpha; uniform vec3 uEye; uniform vec4 uPlane; in vec3 vP,vN; in float vU; out vec4 o;
      void main(){ float d=deepAt(gl_FragCoord.xy); vec3 n=normalize(vN),v=normalize(uEye-vP);
        vec3 lo=cBody; float q=smoothstep(.34,1.02,abs(vU));
        vec3 base=mix(cSurf,cDeep,d); vec3 side=mix(mix(mix(cSurf,cDeep,.1),cDeep*1.28,d),base,smoothstep(.0,.55,n.x*.5+.35));
        vec3 c=mix(side,vU<0.?cHot:lo,q);
        float sh=dot(n,normalize(vec3(-.55,.62,.5))); c*=mix(1.,.72+.42*sh,q*.9);
        float iso=vU*5.5, li=1.-smoothstep(.6,1.6,abs(fract(iso)-.5)/max(fwidth(iso),1e-4)); c=mix(c,mix(c,vU<0.?vec3(.62,.06,.02):mix(cInk,cDeep,d),.55),li*q);
        float sp=pow(max(dot(reflect(-normalize(vec3(-.4,.75,-.7)),n),v),0.),70.); c=mix(c,vec3(1.),sp*.85*max(q,d*.6));
        float f=smoothstep(uPlane.y+1.,uPlane.y+8.,vP.z)*(1.-smoothstep(3.2,4.7,vP.z))*(1.-smoothstep(5.2,7.4,abs(vP.x)));
        o=vec4(c,f*uAlpha*mix(.5,.97,q)); }`, { uAlpha: (this.uSurf = { value: 1 }), uEye: { value: this.cam.position } }, { side: THREE.DoubleSide })), 3);

    const base = new THREE.PlaneGeometry(1, 2, 2, 1);
    const inst = (n) => { const g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.setAttribute('position', base.attributes.position); const s = new Float32Array(n); for (let i = 0; i < n; i++) s[i] = (i * 0.61803398875) % 1; g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 1)); g.instanceCount = n; return g; };
    const fg = inst(this.F), at = new Float32Array(this.F * 2);
    for (let i = 0; i < this.F; i++) { at[i * 2] = ((i * 0.754877666) % 1 - 0.5) * 13; at[i * 2 + 1] = plane[1] + ((i * 0.569840291) % 1) * plane[3]; }
    fg.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 2));
    this.field = add(new THREE.Mesh(fg, mat('#define FIELD\n' + STROKE_V, STROKE_F, { uAlpha: this.uSurf })), 4);

    this.geo = inst(this.N);
    this.b = { uM0: { value: new THREE.Matrix4() }, uM1: { value: new THREE.Matrix4() }, uAx0: { value: new THREE.Vector3(1, 0, 0) }, uAx1: { value: new THREE.Vector3(1, 0, 0) }, uMode0: { value: 0 }, uMode1: { value: 0 }, uMix: { value: 1 }, uCalm: { value: 0 }, uAlpha: { value: 0.95 } };
    this.key = o.shape || 'vortex'; this.prev = this.key;
    this.attach(this.key, 0); this.attach(this.key, 1);
    this.strokes = add(new THREE.Mesh(this.geo, mat(STROKE_V, STROKE_F, this.b)), 2);
    this.holder = new THREE.Group(); this.scene.add(this.holder);
    if (o.fixed) { this.stop = { view: 'object', shape: this.key, side: 0 }; Object.assign(this.view, { cam: [...VIEWS.object.cam], look: [0, 0, 0] }); this.u.uBand.value[0].set(-1e4, 1e4); this.solid = 1; }
    this.resize();
    this.loop = this.loop.bind(this);
    this.onVis = () => { if (!document.hidden && this.running) this.last = 0; };
    document.addEventListener('visibilitychange', this.onVis);
  }
  colors(p) {
    for (const k in p) if (k !== 'cBody' && this.u[k] && p[k]) this.u[k].value.copy(this.hex(p[k]));
    if (p.cBody) { this.baseBody = this.hex(p.cBody); this.u.cBody.value.copy(this.bodyFor(this.key)); }
  }
  // Each 3D object has its own main color (theme.hues in site.json)
  bodyFor(key) { return this.hues[key] ? this.hex(this.hues[key]) : this.baseBody; }
  tint(dt) { this.u.cBody.value.lerp(this.bodyFor(this.key), 1 - Math.exp(-(this.calm ? 12 : 4) * dt)); }

  data(key) {
    if (!SHAPES[key]) key = 'vortex';
    if (this.cache[key]) return this.cache[key];
    const s = SHAPES[key].build(key === 'globe' ? this.places : undefined), d = sample(s, this.N);
    // Mark strokes on white parts, so they can be drawn in blue there
    const c = { s, key }; for (const k of 'PDUM') c[k] = new THREE.InstancedBufferAttribute(d[k], 4);
    this.solidMat ??= {};
    s.group.traverse((m) => {
      if (!m.isMesh) return; const id = m.userData.heat ? 'heat' : m.userData.paint;
      m.material = this.solidMat[id] ??= this.mat(`in vec3 position,normal; uniform mat4 modelMatrix,uView,uProj; out vec3 vN,vP; out float vY; void main(){ vN=mat3(modelMatrix)*normal; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vY=position.y; gl_Position=uProj*uView*w; }`,
        `${COMMON} uniform int uPaint; uniform float uSolid,uHeat; uniform vec3 uEye; in vec3 vN,vP; in float vY; out vec4 o;
        void main(){ float h=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); if(h>uSolid) discard;
          vec3 n=normalize(vN)*(gl_FrontFacing?1.:-1.),v=normalize(uEye-vP); float l=dot(n,normalize(vec3(-.45,.8,.55)));
          vec3 W=vec3(1.),D=cBody,A=mix(min(D*1.3,W),W,.24),B=mix(D*1.12,W,.07),C=D*.62; if(uPaint==1){A=mix(cPale,W,.3);B=mix(cPale,D,.1);C=mix(cPale,D,.5);} if(uPaint==2){A=mix(cHot,W,.2);B=cHot;C=cHot*.64;} if(uHeat>0.){ float q=clamp(vY/uHeat,0.,1.); vec3 k=q<.5?mix(B,cHot,smoothstep(.05,.5,q)):mix(cHot,vec3(1.,.93,.86),smoothstep(.55,1.,q)); A=k*1.12; B=k; C=k*.62; }
          vec3 k=mix(C,B,smoothstep(-.35,.3,l)); k=mix(k,A,smoothstep(.35,.85,l)); k+=pow(1.-max(dot(n,v),0.),3.)*.16;
          k+=pow(max(dot(reflect(-normalize(vec3(-.45,.8,.55)),n),v),0.),40.)*.25; o=vec4(k,1.); }`,
        { uPaint: { value: { body: 0, pale: 1, hot: 2 }[m.userData.paint] }, uHeat: { value: m.userData.heat || 0 }, uEye: { value: this.cam.position } },
        { transparent: false, depthWrite: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 3 });
      m.frustumCulled = false; m.renderOrder = 1;
    });
    c.wrap = new THREE.Group(); c.wrap.add(s.group); c.wrap.matrixAutoUpdate = false;
    c.spins = []; s.group.traverse((q) => q.userData.spin && c.spins.push(q));
    return (this.cache[key] = c);
  }
  attach(key, slot) {
    const c = this.data(key); for (const [n, k] of [['aP', 'P'], ['aD', 'D'], ['aU', 'U'], ['aM', 'M']]) this.geo.setAttribute(n + slot, c[k]);
    this.b['uMode' + slot].value = c.s.mode || 0; this.b['uAx' + slot].value.set(...(c.s.axis || [1, 0, 0]));
  }
  show(key) {
    if (!SHAPES[key]) key = 'vortex';
    if (key === this.key) return (this.next = null);
    if (this.mix < 1) return (this.next = key);
    this.prev = this.key; this.key = key; this.next = null; this.attach(this.prev, 0); this.attach(key, 1); this.mix = 0; this.rot.yaw *= 0.2; this.rot.pitch *= 0.2;
  }
  // Turn the globe to a place
  focus(lat, lon) { if (this.at === lat + ',' + lon) return; this.at = lat + ',' + lon; this.focusRot = { yaw: (-lon * Math.PI) / 180, pitch: (lat * Math.PI) / 180 * 0.8 }; this.rot.yaw = this.rot.pitch = 0; }
  matrix(key, out) {
    const s = this.data(key).s;
    if (s.world) return out.makeTranslation(0, -this.H, 0);
    const st = this.focusS || { yaw: 0, pitch: 0.3 }, t = this.time;
    const yaw = (key === 'globe' ? st.yaw : s.yaw + (this.calm ? 0 : 0.12 * Math.sin(t * 0.25))) + this.rot.yaw;
    const pitch = (key === 'globe' ? st.pitch : s.pitch) + this.rot.pitch;
    const e = new THREE.Euler(pitch, yaw, s.bob && !this.calm ? 0.05 * Math.sin(t * 0.7) : 0), k = s.scale;
    return out.compose(new THREE.Vector3(0, s.bob && !this.calm ? 0.07 * Math.sin(t * 0.9) : 0, 0), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(k, k, k));
  }
  drop(x, z, amt = 0.12, r = 2) {
    const S = this.sim, p = this.u.uPlane.value, i = Math.round(((x - p.x) / p.z) * S.w), j = Math.round(((z - p.y) / p.w) * S.h);
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const q = i + a, k = j + b; if (q > 0 && k > 0 && q < S.w - 1 && k < S.h - 1) S.a[k * S.w + q] -= amt * Math.exp(-(a * a + b * b) / (r * 0.9)); }
    S.live = 260;
  }
  ripple() {
    const S = this.sim; if (!S.live) return; S.live--;
    const { w, h, a, b } = S;
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; b[k] = ((a[k - 1] + a[k + 1] + a[k - w] + a[k + w]) * 0.5 - b[k]) * 0.975; }
    S.a = b; S.b = a; this.rip.image.data.set(b); this.rip.needsUpdate = true;
  }
  pointer(cx, cy, down) {
    const r = this.canvas.getBoundingClientRect(), x = ((cx - r.left) / r.width) * 2 - 1, y = 1 - ((cy - r.top) / r.height) * 2, p = this.ptr;
    const v = Math.hypot(x - p.x, y - p.y); p.x = x; p.y = y; if (!this.calm) p.z = clamp(p.z + v * 1.4, 0, 1);
    if (this.view.surf > 0.4 && !this.calm) {
      const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x, y), this.cam); const d = ray.ray.direction, o = ray.ray.origin;
      if (d.y < -0.02) { const t = -o.y / d.y; this.drop(o.x + d.x * t, o.z + d.z * t, down ? 0.42 : clamp(v * 0.9, 0, 0.075), down ? 3 : 2); }
    }
  }
  turn(dx, dy) { this.rot.vy = dx * 0.006; this.rot.vx = dy * 0.004; this.rot.yaw += this.rot.vy; this.rot.pitch = clamp(this.rot.pitch + this.rot.vx, -0.9, 0.9); }

  // Find the stops and waterlines on the current page
  scan() { const t = document.querySelector('.hero .say'); this.say = t; this.stops = [...document.querySelectorAll('[data-stop]')]; this.deeps = [...document.querySelectorAll('[data-deep]')]; this.override = null; }
  read() {
    if (this.say?.isConnected) this.clear = this.say.getBoundingClientRect().bottom + scrollY; // the water starts below the introduction
    const H = this.h, mid = H * 0.55; let best = null;
    for (const el of this.stops || []) { const r = el.getBoundingClientRect(); if (r.top <= mid) best = el; }
    best ??= this.stops?.[0];
    if (best) this.stop = { el: best, view: best.dataset.view || 'object', shape: best.dataset.shape || 'vortex', side: +(best.dataset.side ?? 1), zoom: +(best.dataset.zoom ?? 1), low: best.dataset.low };
    const B = this.u.uBand.value; let i = 0;
    for (const el of this.deeps || []) { const r = el.getBoundingClientRect(); if (r.bottom < -40 || r.top > H + 40 || i > 1) continue; B[i++].set(r.top + scrollY < 4 ? -1e4 : r.top, r.bottom); }
    while (i < 2) B[i++].set(-1e5, -1e5);
  }
  resize() {
    const c = this.canvas; this.w = c.clientWidth || innerWidth; this.h = c.clientHeight || innerHeight;
    this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(this.w, this.h, false); this.cam.aspect = this.w / this.h;
    this.u.uRes.value.set(this.w * this.dpr, this.h * this.dpr); this.u.uDpr.value = this.dpr;
  }
  step(dt) {
    if (this.canvas.clientWidth !== this.w || Math.abs(this.canvas.clientHeight - this.h) > 1) this.resize();
    if (!this.o.fixed) this.read();
    const s = this.stop || { view: 'hero', side: 0 }, V = VIEWS[s.view] || VIEWS.object, v = this.view, wide = this.w / this.h > 1.05, k = this.calm ? 9 : 2.6;
    this.time += dt * this.speed * (this.calm ? 0.12 : 1);
    this.show(this.override || s.shape); this.tint(dt);
    for (let i = 0; i < 3; i++) { v.cam[i] = damp(v.cam[i], V.cam[i], k, dt); v.look[i] = damp(v.look[i], V.look[i], k, dt); }
    v.surf = damp(v.surf, this.o.fixed ? 0 : V.surf, 4, dt);
    v.sx = damp(v.sx, V.shift && wide ? s.side * (s.view === 'tank' ? 0.3 : 0.235) : 0, k, dt); v.sy = damp(v.sy, !wide && s.view !== 'hero' && s.view !== 'calm' && !this.o.fixed ? 0.23 : s.view === 'hero' ? -clamp((this.clear || this.h * 0.5) / this.h - 0.275, 0.1, 0.55) : s.view === 'calm' && !wide ? -0.2 : 0, k, dt);
    // Keep objects inside narrow screens
    const fit = s.view === 'object' ? (wide ? Math.max(1, 1.42 / (this.w / this.h)) : Math.max(1, 0.86 / (this.w / this.h))) : s.view === 'tank' && !wide ? 1.35 : 1;
    v.zoom = damp(v.zoom, fit / (s.zoom || 1), k, dt);
    this.H = damp(this.H, this.depth, 5, dt); this.S = damp(this.S, this.strength, 5, dt); this.u.uH.value = this.H; this.u.uStr.value = this.S;
    if (this.mix < 1) this.mix = Math.min(1, this.mix + dt / (this.calm ? 0.35 : this.next ? 0.75 : 1.5));
    else if (this.next) this.show(this.next);
    const R = this.rot; if (!this.dragging) { R.yaw += R.vy; R.pitch += R.vx; R.vy *= 0.94; R.vx *= 0.9; R.pitch *= 0.995; }
    const F = this.focusRot || { yaw: this.focusS?.yaw ?? 1.24, pitch: 0.5 }; this.focusS ??= { ...F };
    let dy = F.yaw - this.focusS.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.focusS.yaw += dy * (1 - Math.exp(-3 * dt)); this.focusS.pitch = damp(this.focusS.pitch, F.pitch, 3, dt);
    this.solid = this.mix > 0.72 ? damp(this.solid, 1.01, 5, dt) : damp(this.solid, 0, 14, dt);
    this.ptr.z *= Math.exp(-2.2 * dt); this.ripT = (this.ripT || 0) + dt; for (let n = 0; this.ripT > 1 / 60 && n < 3; n++) { this.ripT -= 1 / 60; this.ripple(); } if (this.ripT > 0.1) this.ripT = 0;
  }
  draw() {
    const v = this.view, c = this.cam, u = this.u;
    c.position.set(v.cam[0] * v.zoom, v.cam[1] * v.zoom, v.cam[2] * v.zoom); c.lookAt(...v.look); c.setViewOffset(this.w, this.h, -v.sx * this.w, v.sy * this.h, this.w, this.h); c.updateMatrixWorld();
    u.uView.value.copy(c.matrixWorldInverse); u.uProj.value.copy(c.projectionMatrix); u.uTime.value = this.time; u.uPtr.value.set(this.ptr.x, this.ptr.y, this.ptr.z, 0.55); u.uSolid.value = clamp(this.solid, 0, 1);
    this.matrix(this.prev, this.b.uM0.value); this.matrix(this.key, this.b.uM1.value); this.b.uMix.value = this.mix; this.b.uCalm.value = this.calm ? 1 : 0;
    this.uSurf.value = v.surf; this.water.visible = this.field.visible = v.surf > 0.01;
    // Solid bodies appear once the tracers have settled
    const show = this.solid > 0.01 ? (this.mix > 0.72 ? this.key : this.prev) : null;
    if (this.shown !== show) { this.holder.clear(); if (show) this.holder.add(this.data(show).wrap); this.shown = show; }
    if (show) { const d = this.data(show), ax = d.s.axis || [1, 0, 0]; this.matrix(show, d.wrap.matrix); d.wrap.matrixWorldNeedsUpdate = true; for (const q of d.spins) q.quaternion.setFromAxisAngle(new THREE.Vector3(...ax), this.time * q.userData.spin); }
    this.renderer.clear(); this.renderer.render(this.scene, c);
  }
  loop(now) {
    if (!this.running) return; requestAnimationFrame(this.loop); if (document.hidden) return;
    const raw = this.last ? now - this.last : 16; this.last = now; this.step(Math.min(0.05, raw / 1000)); this.draw();
    // If a device struggles, lower the resolution first, then the stroke count
    if (raw < 250) { this.slow = (this.slow || 0) * 0.96 + raw * 0.04; this.n = (this.n || 0) + 1; if (this.n > 90 && this.slow > 27) { this.n = 0; if (this.dpr > 1) { this.dpr = Math.max(1, this.dpr - 0.35); this.resize(); } else { this.geo.instanceCount = Math.max(3500, this.geo.instanceCount * 0.75) | 0; this.field.geometry.instanceCount = Math.max(2500, this.field.geometry.instanceCount * 0.75) | 0; } } }
  }
  start() { if (this.running) return; this.running = true; this.last = 0; requestAnimationFrame(this.loop); }
  stopLoop() { this.running = false; }
  destroy() { this.running = false; document.removeEventListener('visibilitychange', this.onVis); this.renderer.dispose(); this.renderer.forceContextLoss(); }
}
