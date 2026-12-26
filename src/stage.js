import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Membrane } from './membrane.js';

export const QUALITY = {
  low: { rows: 192, it: [36, 14, 8, 4], wr: 0, sh: 0, mesh: 96, dpr: .75, msaa: 0, bloom: false, shadow: 0, lod: 'lo' },
  medium: { rows: 320, it: [40, 18, 10, 6], wr: 6, sh: 5, mesh: 160, dpr: 1, msaa: 2, bloom: true, shadow: 1024, lod: 'hi' },
  hd: { rows: 512, it: [50, 24, 14, 8], wr: 10, sh: 9, mesh: 256, dpr: 1.5, msaa: 4, bloom: true, shadow: 2048, lod: 'hi' },
  ultra: { rows: 832, it: [70, 34, 20, 12], wr: 18, sh: 16, mesh: 420, dpr: 2, msaa: 4, bloom: true, shadow: 4096, lod: 'hi' },
};
const D = Math.PI / 180;
const dirOf = (yaw, pitch, v = new THREE.Vector3()) => v.set(Math.sin(yaw * D) * Math.cos(pitch * D), Math.sin(pitch * D), Math.cos(yaw * D) * Math.cos(pitch * D));
const VOIDS = ['plain', 'gradient', 'radial', 'mist', 'tunnel', 'stars'];
const N3 = `float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);} float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+3.1;a*=.5;}return s;}`;

export class Stage {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!r.capabilities.isWebGL2 || !r.getContext().getExtension('EXT_color_buffer_float')) throw new Error('This device does not support WebGL2 with float textures.');
    r.autoClear = true; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(28, 1, .5, 400);
    const pm = new THREE.PMREMGenerator(r); this.env = pm.fromScene(new RoomEnvironment(), .04).texture; this.scene.environment = this.env;
    this.key = new THREE.DirectionalLight(0xffffff, 2); this.key.castShadow = true; Object.assign(this.key.shadow.camera, { left: -16, right: 16, top: 18, bottom: -16, near: 1, far: 90 }); this.key.shadow.bias = -.0004; this.key.shadow.normalBias = .04; this.rim = new THREE.DirectionalLight(0xffffff, 1); this.rim2 = new THREE.DirectionalLight(0xffffff, .5); this.fill = new THREE.HemisphereLight(0xffffff, 0x223355, .5);
    this.scene.add(this.key, this.key.target, this.rim, this.rim.target, this.rim2, this.rim2.target, this.fill);
    this.mem = new Membrane(r); this.scene.add(this.mem.mesh);
    // void: infinite dome
    this.vU = { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, kind: { value: 1 }, t: { value: 0 }, sc: { value: .5 }, lv: { value: 0 } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(190, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: this.vU, vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec3 d; uniform vec3 a,b; uniform int kind; uniform float t,sc,lv; ${N3}
      void main(){ vec3 n=normalize(d); float s=mix(1.,7.,sc),k=0.; float r=acos(clamp(-n.z,-1.,1.)); float an=atan(n.y,n.x);
      if(kind==0)k=0.; else if(kind==1)k=smoothstep(-.45,.45,-n.y+.1*sin(t)); else if(kind==2)k=smoothstep(0.,mix(1.4,.35,sc),r+.05*sin(t*2.)-lv*.1); else if(kind==3){ vec2 p=n.xy/(abs(n.z)+.35)*s; k=fbm(p+fbm(p+t*.3)*1.6+t*.15); k=smoothstep(.25,.75,k);} else if(kind==4){ float z=1./(r+.08); k=.5+.5*sin(z*s*1.6-t*4.+sin(an*3.)*.4); k=mix(k,1.,smoothstep(.35,0.,r)); } else { vec2 p=vec2(an*6.,r*20.)*s*.7; vec2 i=floor(p+vec2(0.,-t)),f=fract(p+vec2(0.,-t))-.5; float h=h2(i); k=1.-smoothstep(0.,.18*h,length(f))*1.; k=1.-k*step(.6,h)*1.; gl_FragColor=vec4(mix(vec3(1.),b,k)+a*.0,1.); gl_FragColor.rgb=mix(gl_FragColor.rgb,a,.25*smoothstep(.9,0.,r)); return; }
      gl_FragColor=vec4(mix(a,b,k),1.); }` })); this.dome.renderOrder = -10; this.dome.userData.noDepth = true; this.dome.frustumCulled = false; this.scene.add(this.dome);
    // floor
    this.fU = { col: { value: new THREE.Color() }, kind: { value: 0 }, t: { value: 0 }, lv: { value: 0 } };
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(150, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: .5, transparent: true })); this.floor.receiveShadow = true; this.floor.userData.noDepth = true;
    this.floor.material.onBeforeCompile = s => { Object.assign(s.uniforms, { fk: this.fU.kind, ft: this.fU.t, fl: this.fU.lv }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=position.xz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vF; uniform int fk; uniform float ft,fl;').replace('#include <color_fragment>', `float fr=length(vF); float ln=0.; if(fk==1){ vec2 g=abs(fract(vF/3.-.5)-.5)/fwidth(vF/3.); ln=1.-min(min(g.x,g.y),1.); } if(fk==2){ float g=abs(fract(fr/3.-ft*.5)-.5)/fwidth(fr/3.); ln=1.-min(g*.6,1.); } diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.),ln*(.25+.6*fl)); diffuseColor.a=1.-smoothstep(25.,110.,fr);`); };
    this.scene.add(this.floor);
    // particles
    const N = 3000, p = new Float32Array(N * 3), sd = new Float32Array(N); for (let i = 0; i < N; i++) { p[i * 3] = (Math.random() - .5) * 60; p[i * 3 + 1] = Math.random() * 40; p[i * 3 + 2] = (Math.random() - .6) * 60; sd[i] = Math.random(); }
    const pg = this.pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(p, 3)); pg.setAttribute('sd', new THREE.BufferAttribute(sd, 1)); this.pU = { col: { value: new THREE.Color() }, t: { value: 0 }, sz: { value: 1 }, h: { value: 1000 }, lv: { value: 0 } };
    this.dust = new THREE.Points(pg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.pU, vertexShader: 'attribute float sd; uniform float t,sz,h,lv; varying float a; void main(){ vec3 p=position; p.y=mod(p.y+t*(.4+sd),40.)-8.; p.x+=sin(t*.5+sd*40.)*1.5; vec4 m=modelViewMatrix*vec4(p,1.); gl_PointSize=sz*(.4+sd)*(1.+lv)*h*.09/-m.z; a=.25+.75*sd; gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform vec3 col; varying float a; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(col*a*pow(max(0.,1.-d),1.8),1.); }' })); this.dust.frustumCulled = false; this.dust.userData.noDepth = true; this.scene.add(this.dust);
    this.scene.fog = new THREE.FogExp2(0, 0);
    // final pass
    this.fsq = new FullScreenQuad(); this.post = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, ly: { value: null }, lyK: { value: 0 }, res: { value: new THREE.Vector2() }, time: { value: 0 }, exp: { value: 1 }, con: { value: 1 }, sat: { value: 1 }, gr: { value: 0 }, vig: { value: 0 }, kr: { value: 0 }, px: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `varying vec2 v; uniform sampler2D t,ly; uniform vec2 res; uniform float lyK,time,exp,con,sat,gr,vig,kr,px; float h(vec2 p){ p=fract(p*vec2(443.897,441.423)); p+=dot(p,p.yx+19.19); return fract((p.x+p.y)*p.x); }
      vec3 enc(vec3 c){ c=max(c,0.); vec3 k=max(c-.82,0.); c=min(c,.82)+k/(1.+k*2.4); return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)); }
      void main(){ vec2 u=v; if(px>0.){ float n=mix(400.,24.,px); vec2 g=vec2(n*res.x/res.y,n); u=(floor(u*g)+.5)/g; } vec2 d=(u-.5)*kr*.03; vec3 c=kr>0.?vec3(texture2D(t,u-d).r,texture2D(t,u).g,texture2D(t,u+d).b):texture2D(t,u).rgb; c=enc(c*exp); c=(c-.5)*con+.5; float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,sat);
      c*=1.-vig*smoothstep(.35,1.05,length((v-.5)*vec2(1.15,1.)*1.5))*.9; if(lyK>0.){ vec4 y=texture2D(ly,v); c=c*(1.-y.a)+y.rgb; } c+=(h(v*res*.5+fract(time)*61.)-.5)*gr; gl_FragColor=vec4(clamp(c,0.,1.),1.); }` });
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .3, .6, .85);
    this.lyTex = {}; this.w = this.h = 0;
  }
  setSize(w, h, q) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h)); if (w === this.w && h === this.h && q === this.q) return; this.w = w; this.h = h; this.q = q; const Q = this.Q = QUALITY[q];
    this.r.setPixelRatio(1); this.r.setSize(w, h, false); this.rt?.dispose(); this.back?.dispose();
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: Q.msaa }); this.back = new THREE.WebGLRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true });
    this.bloom.setSize(w / 2, h / 2); this.r.shadowMap.enabled = !!Q.shadow; if (Q.shadow && this.key.shadow.mapSize.x !== Q.shadow) { this.key.shadow.mapSize.setScalar(Q.shadow); this.key.shadow.map?.dispose(); this.key.shadow.map = null; } this.scene.traverse(o => { if (o.material?.isMeshStandardMaterial) o.material.needsUpdate = true; });
  }
  tex(cv, id) { let t = this.lyTex[id]; if (!t || t.image !== cv || t.userData.w !== cv.width || t.userData.h !== cv.height) { t?.dispose(); t = this.lyTex[id] = new THREE.CanvasTexture(cv); t.premultiplyAlpha = true; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.colorSpace = id === 'mem' ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.userData.w = cv.width; t.userData.h = cv.height; } t.needsUpdate = true; return t; }
  // portrait frames narrower than 9:16 pull back so the arms stay in view
  narrow() { return Math.min(1, this.w / this.h / .5625); }
  camera(E, t, au) {
    const k = E['cam.moveAmount'], s = E['cam.moveSpeed'] * t; let yaw = E['cam.yaw'], pit = E['cam.pitch'], roll = E['cam.roll'], d = E['cam.distance'], x = E['cam.x'], y = E['cam.y'], z = E['cam.z'], zoom = E['cam.zoom'];
    switch (E['cam.move']) { case 'breathe': d *= 1 - .05 * k * (1 + Math.sin(s)); break; case 'orbit': yaw += s * 24 * k; break; case 'swing': yaw += Math.sin(s) * 45 * k; pit += Math.sin(s * .7) * 8 * k; break; case 'dolly': d *= 1 + .45 * k * Math.sin(s * .8); break; case 'handheld': yaw += (Math.sin(s * 1.7) + Math.sin(s * 3.1 + 1)) * 2.2 * k; pit += (Math.sin(s * 1.3 + 2) + Math.sin(s * 2.7)) * 1.6 * k; roll += Math.sin(s * 1.1 + 4) * 1.6 * k; x += Math.sin(s * 2.1) * .3 * k; break; case 'crane': y += Math.sin(s * .8) * 5 * k; break; case 'spiral': yaw += s * 24 * k; pit += Math.sin(s * .5) * 30 * k; d *= 1 + .3 * k * Math.sin(s * .37); break;
      case 'auto cut': { const S = [[0, 0, 1, 0], [-26, 4, 1.7, 4], [18, -6, 1.5, -2], [0, 2, 2.6, 5], [32, 10, 1.15, 0], [-12, -14, 1.35, 1]], i = Math.floor(au.beatN / 8) % S.length, a = S[i], f = (au.beatN / 8) % 1; yaw += a[0] * k * 1.6; pit += a[1] * k * 1.6; zoom *= 1 + (a[2] - 1) * Math.min(1, k * 1.6) + f * .06; y += a[3] * Math.min(1, k * 1.6); break; } }
    const c = this.cam, v = dirOf(yaw, Math.max(-88, Math.min(88, pit))); c.position.set(x + v.x * d, y + v.y * d, z + v.z * d); c.up.set(0, 1, 0); c.lookAt(x, y, z); c.rotateZ(roll * D); c.fov = E['cam.fov']; c.zoom = zoom * this.narrow(); c.aspect = this.w / this.h; c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  render(E, dt, t, au, over, memCv, helpers) {
    const { r, Q, scene } = this, asp = this.w / this.h; this.camera(E, t, au);
    // lights
    const L0 = dirOf(E['light.yaw'], E['light.pitch']), L1 = dirOf(E['light.rimYaw'], 8), ck = this.key, foc = [0, 9, 0]; ck.target.position.set(...foc); ck.position.set(...foc).addScaledVector(L0, 45); ck.color.set(E['light.color']); ck.intensity = E['light.power'] * 2.6; this.rim.position.copy(L1).multiplyScalar(40); this.rim.color.set(E['light.rimColor']); this.rim.intensity = E['light.rim'] * 2; this.rim2.position.set(-L1.x, .2, -Math.abs(L1.z) - .6).multiplyScalar(40); this.rim2.color.copy(this.rim.color); this.rim2.intensity = E['light.rim'] * 1.6; this.fill.color.set(E['light.fillColor']); this.fill.groundColor.set(E['void.b']); this.fill.intensity = E['light.fill'] * 1.4; scene.environmentIntensity = E['light.fill'] * .9;
    // void
    const V = this.vU; V.a.value.set(E['void.a']); V.b.value.set(E['void.b']); V.kind.value = VOIDS.indexOf(E['void.kind']); V.t.value = t * E['void.motion']; V.sc.value = E['void.scale']; V.lv.value = au.bass; this.dome.position.copy(this.cam.position); scene.fog.density = E['void.fog'] ** 2 * .08; scene.fog.color.set(E['void.a']);
    this.floor.visible = E['void.floor']; this.floor.material.color.set(E['void.floorColor']); this.floor.material.roughness = 1 - .9 * E['void.floorGloss']; this.fU.kind.value = ['plain', 'grid', 'rings'].indexOf(E['void.floorKind']); this.fU.t.value = t; this.fU.lv.value = au.bass;
    this.dust.visible = E['void.dust']; this.pg.setDrawRange(0, Math.round(3000 * E['void.dustAmount'])); this.pU.col.value.set(E['void.dustColor']); this.pU.t.value = t * E['void.dustSpeed'] * 2; this.pU.sz.value = .3 + E['void.dustSize'] * 3; this.pU.h.value = this.h; this.pU.lv.value = au.treble;
    scene.updateMatrixWorld(true);
    // membrane
    const m = this.mem.mesh; m.visible = false;
    if (E['mem.on']) {
      let H = E['mem.height']; const vis = 2 * E['cam.distance'] * Math.tan(E['cam.fov'] * D / 2) / E['cam.zoom'] / this.narrow(); if (E['mem.fill']) { const need = Math.min(48, 1.15 * vis + 2 * Math.abs(E['cam.y'] - E['mem.y'])); if (!(this.memH >= need && this.memH < need + 7)) this.memH = Math.ceil(need / 3) * 3; H = Math.max(H, this.memH); } this.mem.resize(H * Math.max(Math.round(asp * 20) / 20, .5) * E['mem.width'] * 1.04, H, Q.rows * Math.min(1.5, Math.max(1, H / 21)), Q); this.mem.lR.set(this.mem.W / (vis * asp), this.mem.H / vis, .5 - E['cam.x'] / (vis * asp), .5 + (E['mem.y'] - E['cam.y']) / vis); const lt = memCv ? this.tex(memCv, 'mem') : null; this.mem.update(scene, E, dt, t, lt);
      const U = this.mem.U; U.bias.value = E['chair.on'] && !E['chair.press'] ? .8 : Math.min(12, Math.abs(this.cam.position.z) * .4); U.L0.value.copy(L0); U.L1.value.copy(L1); U.C0.value.copy(ck.color).multiplyScalar(E['light.power']); U.C1.value.copy(this.rim.color).multiplyScalar(E['light.rim']); U.C2.value.copy(this.fill.color).multiplyScalar(E['light.fill'] * 1.15); U.res.value.set(this.w, this.h);
      if (U.clear.value > 0) { r.setRenderTarget(this.back); r.render(scene, this.cam); U.back.value = this.back.texture; }
      m.visible = true;
    }
    r.setRenderTarget(this.rt); r.setClearColor(0, 1); r.render(scene, this.cam);
    if (Q.bloom && E['post.bloom'] > 0) { this.bloom.strength = E['post.bloom']; this.bloom.render(r, null, this.rt, dt, false); }
    const P = this.post.uniforms; P.t.value = this.rt.texture; P.lyK.value = over ? 1 : 0; P.ly.value = over ? this.tex(over, 'over') : null; P.res.value.set(this.w, this.h); P.time.value = t; P.exp.value = E['post.exp']; P.con.value = E['post.contrast']; P.sat.value = E['post.sat']; P.gr.value = E['post.grain']; P.vig.value = E['post.vig']; P.kr.value = E['post.chroma']; P.px.value = E['post.pixel'];
    r.setRenderTarget(null); this.fsq.material = this.post; this.fsq.render(r);
    if (helpers?.visible) { r.autoClear = false; r.render(helpers, this.cam); r.autoClear = true; }
  }
}
