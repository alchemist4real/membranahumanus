// Elastic membrane on the GPU: a multigrid obstacle problem plus damped springs. It can never be pierced.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
const VS = `out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const pass = (fs, u) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])),
  vertexShader: 'precision highp float; in vec3 position; in vec2 uv;\n' + VS, fragmentShader: 'precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o;\n' + fs });
const BIL = `vec4 bil(sampler2D t,vec2 uv){ vec2 s=vec2(textureSize(t,0)),p=uv*s-.5,f=fract(p); ivec2 i=ivec2(floor(p)),m=ivec2(s)-1;
#define TF(a) texelFetch(t,clamp(i+a,ivec2(0),m),0)
return mix(mix(TF(ivec2(0)),TF(ivec2(1,0)),f.x),mix(TF(ivec2(0,1)),TF(ivec2(1)),f.x),f.y);}
`;
const NOISE = `float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y)*2.-1.;}
`;
export class Membrane {
  constructor(renderer) {
    this.r = renderer; this.q = new FullScreenQuad(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 200); this.cam.position.z = 60;
    this.mDown = pass(`uniform sampler2D t; uniform int f; void main(){ ivec2 b=ivec2(gl_FragCoord.xy)*f; float m=0.; int s=max(1,f/4); for(int y=0;y<f;y+=s)for(int x=0;x<f;x+=s) m=max(m,texelFetch(t,b+ivec2(x,y),0).a); o=vec4(m-50.); }`, { t: null, f: 1 });
    this.mCopy = pass(`uniform sampler2D t; void main(){ o=vec4(texelFetch(t,ivec2(gl_FragCoord.xy),0).r,0.,0.,0.); }`, { t: null });
    this.mJac = pass(BIL + `uniform sampler2D u,ob; uniform float K,thick; uniform bool up; void main(){ ivec2 p=ivec2(gl_FragCoord.xy),m=textureSize(ob,0)-1; if(p.x==0||p.y==0||p==m||p.x==m.x||p.y==m.y){o=vec4(0.);return;}
      float a; if(up)a=bil(u,vUv).r; else {a=.25*(texelFetch(u,p+ivec2(1,0),0).r+texelFetch(u,p-ivec2(1,0),0).r+texelFetch(u,p+ivec2(0,1),0).r+texelFetch(u,p-ivec2(0,1),0).r)/(1.+K);} o=vec4(max(a,texelFetch(ob,p,0).r+thick)); }`, { u: null, ob: null, K: .001, thick: .1, up: false });
    this.mSpring = pass(NOISE + `uniform sampler2D st,sol,ob; uniform float k,d,w,dt,thick,kick,ripple,time; uniform vec2 size; void main(){ ivec2 p=ivec2(gl_FragCoord.xy),m=textureSize(ob,0)-1; vec2 s=texelFetch(st,p,0).rg; float tg=texelFetch(sol,p,0).r;
      #define S(a) texelFetch(st,clamp(p+a,ivec2(0),m),0).r
      float lap=(S(ivec2(2,0))+S(ivec2(-2,0))+S(ivec2(0,2))+S(ivec2(0,-2)))*.25-s.r; vec2 x=(vUv-.5)*size; float e=smoothstep(0.,.08,min(min(vUv.x,1.-vUv.x),min(vUv.y,1.-vUv.y)));
      tg+=e*ripple*(sin(length(x)*2.2-time*5.)*.5+vn(x*.7+time*.6))*.5; float a=k*(tg-s.r)-d*s.g+w*lap+e*kick*(.6+vn(x*.55+time*3.));
      s.g+=a*dt; s.r+=s.g*dt; float lo=texelFetch(ob,p,0).r+thick; if(s.r<lo){s.r=lo;s.g=max(s.g,0.);} if(any(isnan(s)))s=vec2(0.); s=clamp(s,-20.,40.); o=vec4(s*step(.0001,e),0.,0.); }`, { st: null, sol: null, ob: null, k: 90, d: 9, w: 0, dt: .016, thick: .1, kick: 0, ripple: 0, time: 0, size: new THREE.Vector2() });
    this.mBlur = pass(`uniform sampler2D t; uniform vec2 dir; uniform float sg; void main(){ ivec2 m=textureSize(t,0)-1,p=ivec2(vUv*vec2(m+1)); vec4 a=vec4(0.); float w=0.; float st=max(1.,sg/3.); for(int i=-8;i<=8;i++){ float x=float(i)*st*1.; float g=exp(-.5*x*x/(sg*sg)); a+=g*texelFetch(t,clamp(p+ivec2(dir*x),ivec2(0),m),0); w+=g; } o=a/w; }`, { t: null, dir: new THREE.Vector2(), sg: 2 });
    this.mTouch = pass(BIL + `uniform sampler2D u,ob; uniform float fall,thick; void main(){ ivec2 p=ivec2(vUv*vec2(textureSize(ob,0))); vec4 b=texelFetch(ob,p,0); float g=max(bil(u,vUv).r-(b.a-50.)-thick,0.); float c=b.a>0.?exp(-g/fall):0.; o=vec4(b.rgb*c,c); }`, { u: null, ob: null, fall: .2, thick: .1 });
    this.mWr = pass(NOISE + `uniform sampler2D us; uniform vec2 size; uniform float sc; uniform int N; vec2 gr(vec2 q){ ivec2 m=textureSize(us,0)-1; ivec2 p=clamp(ivec2(q*vec2(m+1)),ivec2(1),m-1); return vec2(texelFetch(us,p+ivec2(1,0),0).r-texelFetch(us,p-ivec2(1,0),0).r,texelFetch(us,p+ivec2(0,1),0).r-texelFetch(us,p-ivec2(0,1),0).r)/(2.*size/vec2(m+1)); }
      float n(vec2 q){ return vn(q*size*sc)+.5*vn(q*size*sc*1.9+7.); } void main(){ vec2 g0=gr(vUv); float a=n(vUv); for(int s=0;s<2;s++){ vec2 q=vUv; float sg=s==0?1.:-1.; for(int i=0;i<N;i++){ vec2 g=gr(q); q+=sg*g/(length(g)+.02)*(1.15/float(N))/size; a+=n(q); } } o=vec4(a/sqrt(float(2*N+1)*max(1.,float(N)/7.)),length(g0),0.,0.); }`, { us: null, size: new THREE.Vector2(), sc: 6, N: 12 });
    this.mFin = pass(BIL + `uniform sampler2D u,ob,wr,us; uniform float amp; void main(){ float b=texelFetch(ob,ivec2(gl_FragCoord.xy),0).r,h=bil(u,vUv).r,g=h-b; h=max(h,b+.02); vec4 w=bil(wr,vUv); float f=smoothstep(.12,.7,g); o=vec4(h+w.r*amp*clamp(w.g/.8,0.,1.3)*f,h,bil(us,vUv).r,0.); }`, { u: null, ob: null, wr: null, us: null, amp: .02 });
    this.mEm = pass(`uniform sampler2D t,ly; uniform float hgt; uniform vec3 col; uniform bool behind; uniform vec4 lR; vec4 lyAt(sampler2D t,vec2 u){ vec2 v=(u-.5)*lR.xy+lR.zw; return texture(t,v)*step(0.,min(min(v.x,1.-v.x),min(v.y,1.-v.y))); } void main(){ vec4 a=texelFetch(t,ivec2(gl_FragCoord.xy),0); vec4 l=lyAt(ly,vUv); float al=l.a; if(al>.02){ float z=50.+(behind?-.35:hgt*smoothstep(0.,.8,al)); if(z>a.a) a=vec4(al>.35?l.rgb/max(al,.01):a.rgb,z);} o=a; }`, { t: null, ly: null, hgt: 1, col: new THREE.Color(), behind: false, lR: new THREE.Vector4(1, 1, .5, .5) });
    this.lR = this.mEm.uniforms.lR.value; // sheet uv to visible-frame uv, so lyrics keep their place on a larger sheet
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 2, 2), this.material()); this.mesh.frustumCulled = false; this.mesh.userData.noDepth = true;
  }
  material() {
    const U = this.U = {}; for (const [k, v] of Object.entries({ F: null, c1: null, c2: null, c3: null, back: null, lyr: null, size: new THREE.Vector2(1, 1), col: new THREE.Color(), col2: new THREE.Color(), grad: .2, trans: .86, clear: 0, refr: .3, irid: 0, gloss: .5, rough: .4, glow: .1, shadow: .5, tex: 0, L0: new THREE.Vector3(0, 0, 1), L1: new THREE.Vector3(1, 0, .4), C0: new THREE.Color(), C1: new THREE.Color(), C2: new THREE.Color(), backL: 0, res: new THREE.Vector2(1, 1), SH: 8, paintL: 0, blurL: 0, time: 0, bias: 4, lR: this.lR })) U[k] = { value: v };
    return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, side: THREE.DoubleSide,
      vertexShader: 'precision highp sampler2D; uniform sampler2D F; uniform float bias; out vec2 q; out vec3 wp;\n' + BIL + `void main(){ q=uv; vec3 p=position; p.z=bil(F,uv).r; vec4 w=modelMatrix*vec4(p,1.); wp=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; vec4 b=projectionMatrix*viewMatrix*vec4(wp+vec3(0.,0.,bias),1.); if(b.w>.1&&gl_Position.w>.1) gl_Position.z=b.z/b.w*gl_Position.w; }` /* depth is written in front of the real surface, so a fingertip can never poke through a coarse mesh */,
      fragmentShader: `precision highp float; precision highp sampler2D; in vec2 q; in vec3 wp; out vec4 o; uniform sampler2D F,c1,c2,c3,back,lyr; uniform vec2 size,res; uniform vec3 col,col2,L0,L1,C0,C1,C2; uniform float grad,trans,clear,refr,irid,gloss,rough,glow,shadow,tex,backL,paintL,blurL,time; uniform int SH;
      uniform vec4 lR; vec4 lyAt(sampler2D t,vec2 u){ vec2 v=(u-.5)*lR.xy+lR.zw; return texture(t,v)*step(0.,min(min(v.x,1.-v.x),min(v.y,1.-v.y))); }
      ` + BIL + NOISE + `
      float ggx(float nh,float a){float d=nh*nh*(a*a-1.)+1.;return a*a/(3.14159*d*d);}
      vec3 spec(vec3 N,vec3 V,vec3 L,vec3 C){ float nl=max(dot(N,L),0.); vec3 H=normalize(L+V); float nh=max(dot(N,H),0.),f=.04+.96*pow(1.-max(dot(V,H),0.),5.); float a=max(rough*rough,.012),b=max(rough*.55,.05); b*=b; return C*nl*f*(min(ggx(nh,a),24.)*.6+gloss*min(ggx(nh,b),60.)*.55)*(.5+gloss); }
      void main(){ vec2 px=1./vec2(textureSize(F,0)); vec2 e=px*1.; float hx=bil(F,q+vec2(e.x,0)).r-bil(F,q-vec2(e.x,0)).r,hy=bil(F,q+vec2(0,e.y)).r-bil(F,q-vec2(0,e.y)).r; vec3 f0=bil(F,q).rgb;
        vec2 xy=(q-.5)*size; vec3 N=normalize(vec3(-hx/(2.*e.x*size.x),-hy/(2.*e.y*size.y),1.)); if(tex>0.){ vec2 t=xy*9.; float a=vn(t)+.5*vn(t*2.3); N=normalize(N+tex*.28*vec3(vn(t+vec2(.1,0.))+.5*vn(t*2.3+vec2(.1,0.))-a,vn(t+vec2(0.,.1))+.5*vn(t*2.3+vec2(0.,.1))-a,0.)*4.); }
        vec3 V=normalize(cameraPosition-wp); if(dot(N,V)<0.&&!gl_FrontFacing)N=-N;
        vec4 a1=texture(c1,q),a2=texture(c2,q),a3=texture(c3,q); vec4 A=.40*a1+.32*a2+.28*a3; float k=clamp(A.a,0.,1.); vec3 inner=A.rgb/max(A.a,1e-4);
        float slope=1.-N.z; vec3 base=mix(col,col2,clamp(slope*1.6,0.,1.)*grad); vec3 dif=mix(base,inner,k*trans);
        vec4 ly=lyAt(lyr,q); if(paintL>0.) dif=mix(dif,ly.rgb/max(ly.a,.001),ly.a*paintL);
        float sh=0.; if(SH>0&&shadow>0.){ vec2 d=L0.xy/size; float st=.22; for(int i=1;i<=SH;i++){ float t=st*float(i); float hh=bil(F,q+d*t).g; sh=max(sh,smoothstep(0.,.55*t+.15,hh-(f0.g+L0.z*t+.03))); } } sh*=shadow;
        float ao=1.-shadow*.55*clamp((f0.b-f0.g)*1.4,0.,1.);
        float w0=max((dot(N,L0)+.25)/1.25,0.)*(1.-.75*sh),w1=max(dot(N,L1),0.);
        vec3 li=C0*w0*.95+C1*w1*.45+C2*(.62+.38*N.y*.5)*ao; vec3 cl=dif*li+dif*glow+backL*mix(base,inner*1.2,k*.7*min(1.,trans*1.3))*(.35+.65*(1.-k));
        vec3 sp=spec(N,V,L0,C0)*(1.-.6*sh)+spec(N,V,L1,C1)*.8+spec(N,V,normalize(vec3(-L1.x,-.35,.45)),C1)*.45; vec3 R=reflect(-V,N); float env=smoothstep(.15,.9,R.y)*.5+smoothstep(.93,.99,abs(R.x))*.6; float fr=.03+.97*pow(1.-max(dot(N,V),0.),5.); sp+=C2*env*fr*gloss*1.6;
        if(irid>0.){ float th=dot(N,V)*3.+f0.r*.7+vn(xy*.5+time*.1)*.6; vec3 ir=.5+.5*cos(6.283*(th+vec3(0.,.33,.67))); sp+=ir*irid*(.10+fr*1.5); cl=mix(cl,cl*(ir*1.4+.2),irid*.35); }
        if(clear>0.){ vec2 s=gl_FragCoord.xy/res; vec2 of=N.xy*refr*.07*(1.-.9*smoothstep(.0,.6,a2.a)); float lod=blurL*5.; vec3 b=vec3(textureLod(back,s-of,lod).r,textureLod(back,s-of*1.04,lod).g,textureLod(back,s-of*1.08,lod).b); vec3 tint=mix(vec3(1.),base,.35+.4*slope); cl=mix(cl,b*tint+base*li*.06,clear*(1.-paintL*ly.a)); }
        o=vec4(cl+sp,1.); }` });
  }
  rt(w, h, type = THREE.FloatType, filter = THREE.NearestFilter, depth = false) { return new THREE.WebGLRenderTarget(w, h, { type, format: THREE.RGBAFormat, minFilter: filter, magFilter: filter, depthBuffer: depth, generateMipmaps: false }); }
  resize(W, H, rows, Q) {
    const k = [W.toFixed(2), H.toFixed(2), rows, Q.wr].join(); this.W = W; this.H = H; if (k === this.key) return; this.key = k; this.dispose();
    const u8 = n => Math.max(8, Math.round(n / 8) * 8), h = u8(rows), w = u8(Math.min(rows * 2.4, rows * W / H)); this.w = w; this.h = h; this.Q = Q;
    this.obs = this.rt(w, h, THREE.FloatType, THREE.NearestFilter, true); this.obs2 = this.rt(w, h);
    this.lv = [8, 4, 2, 1].map((f, i) => ({ f, w: w / f, h: h / f, ob: this.rt(w / f, h / f), a: this.rt(w / f, h / f), b: this.rt(w / f, h / f), n: Q.it[i] }));
    this.sa = this.rt(w, h); this.sb = this.rt(w, h); this.d1 = this.rt(w, h); this.d2 = this.rt(w, h); this.us = this.rt(w / 2, h / 2); this.us2 = this.rt(w / 2, h / 2); this.wr = this.rt(w / 2, h / 2); this.fin = this.rt(w, h);
    const L = THREE.LinearFilter, HF = THREE.HalfFloatType; this.c = [1, 2, 4].map(f => [this.rt(w / f, h / f, HF, L), this.rt(w / f, h / f, HF, L)]);
    this.mesh.geometry.dispose(); const gx = Math.min(w, Q.mesh), gy = Math.round(gx * h / w); this.mesh.geometry = new THREE.PlaneGeometry(W, H, gx, Math.min(gy, Q.mesh * 1.8 | 0)); this.fresh = true;
  }
  dispose() { for (const t of [this.obs, this.obs2, this.sa, this.sb, this.d1, this.d2, this.us, this.us2, this.wr, this.fin, ...(this.lv ?? []).flatMap(l => [l.ob, l.a, l.b]), ...(this.c ?? []).flat()]) t?.dispose(); }
  run(m, target, u) { for (const k in u) m.uniforms[k].value = u[k]; this.q.material = m; this.r.setRenderTarget(target); this.q.render(this.r); }
  blur(t, tmp, sg, src = t) { this.run(this.mBlur, tmp, { t: src.texture, dir: X, sg }); this.run(this.mBlur, t, { t: tmp.texture, dir: Y, sg }); }
  update(scene, E, dt, time, lyr) {
    const r = this.r, cy = E['mem.y'], z0 = E['mem.z'], { W, H, w, h } = this, thick = .06 + E['mem.thickness'] * .22;
    this.mesh.position.set(0, cy, 0);
    // 1. height and color of whatever is behind the membrane
    const c = this.cam; c.left = -W / 2; c.right = W / 2; c.top = H / 2; c.bottom = -H / 2; c.position.set(0, cy, 60); c.updateProjectionMatrix(); c.updateMatrixWorld();
    const sw = [], hid = []; scene.traverseVisible(o => { if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return; if (o.userData.depth && !o.userData.noDepth) sw.push(o, o.material); else hid.push(o); });
    for (const o of hid) o.visible = false; for (let i = 0; i < sw.length; i += 2) sw[i].material = sw[i].userData.depth;
    const bg = scene.background, env = scene.environment, sm = r.shadowMap.enabled; scene.background = null; r.shadowMap.enabled = false; r.setRenderTarget(this.obs); r.setClearColor(0, 0); r.clear(); r.render(scene, c); r.shadowMap.enabled = sm; scene.background = bg;
    for (const o of hid) o.visible = true; for (let i = 0; i < sw.length; i += 2) sw[i].material = sw[i + 1];
    let ob = this.obs; const place = E['lyr.on'] ? E['lyr.place'] : ''; if (lyr && (place === 'emboss' || place === 'behind')) { this.run(this.mEm, this.obs2, { t: ob.texture, ly: lyr, hgt: E['lyr.emboss'], behind: place === 'behind' }); ob = this.obs2; }
    // 2. quasi-static solution, coarse to fine
    const len = .25 * Math.pow(18, E['mem.elasticity']); let prev = null;
    for (const l of this.lv) { this.run(this.mDown, l.ob, { t: ob.texture, f: l.f }); const dx = H / l.h, K = dx * dx / (4 * len * len);
      const it = (u, up) => { this.run(this.mJac, l.b, { u: u.texture, ob: l.ob.texture, K, thick, up }); [l.a, l.b] = [l.b, l.a]; };
      if (prev) it(prev, true); else if (this.fresh) { r.setRenderTarget(l.a); r.setClearColor(0, 0); r.clear(); } const n = prev ? l.n : (this.fresh ? 400 : l.n); for (let i = 0; i < n; i++) it(l.a, false); prev = l.a; }
    const top = this.lv[3];
    // 3. damped springs
    if (this.fresh) { this.run(this.mCopy, this.sa, { t: prev.texture }); this.fresh = false; }
    const pk = E['mem.bounce'], k = 700 - 560 * pk, d = 2 * Math.sqrt(k) * (1.05 - pk * .95) * (.35 + 1.3 * E['mem.damping']), sub = Math.min(4, Math.max(1, Math.ceil(dt / .009)));
    for (let i = 0; i < sub; i++) { this.run(this.mSpring, this.sb, { st: this.sa.texture, sol: prev.texture, ob: top.ob.texture, k, d, w: E['mem.wave'] * 900, dt: Math.min(dt / sub, .011), thick, kick: E['mem.shake'] * 260, ripple: E['mem.ripple'], time, size: new THREE.Vector2(W, H) }); [this.sa, this.sb] = [this.sb, this.sa]; }
    // 4. thickness smooths, contact gives layered blur, wrinkles follow the tension lines (LIC)
    const px = h / 960; const bl = E['mem.blur'] * 2; this.blur(this.d1, this.d2, Math.max(.35, (1.2 + E['mem.thickness'] * 7) * px), this.sa);
    const dep = .3 + E['mem.depth'] * 1.4; [[.22 * dep, 4.5], [.9 * dep, 10], [2.6 * dep, 20]].forEach(([fall, sg], i) => { const [a, b] = this.c[i]; this.run(this.mTouch, a, { u: this.d1.texture, ob: ob.texture, fall, thick }); this.blur(a, b, Math.max(.3, sg * px * bl / [1, 2, 4][i])); });
    this.run(this.mBlur, this.us2, { t: this.d1.texture, dir: X, sg: 7 * px + .5 }); this.run(this.mBlur, this.us, { t: this.us2.texture, dir: Y, sg: 3.5 * px + .4 });
    const sc = 7 - 4.5 * E['mem.wrinkleScale']; if (this.Q.wr && E['mem.wrinkle'] > 0) this.run(this.mWr, this.wr, { us: this.us.texture, size: new THREE.Vector2(W, H), sc, N: this.Q.wr }); else { r.setRenderTarget(this.wr); r.setClearColor(0, 0); r.clear(); }
    this.run(this.mFin, this.fin, { u: this.d1.texture, ob: top.ob.texture, wr: this.wr.texture, us: this.us.texture, amp: E['mem.wrinkle'] * .032 });
    r.setRenderTarget(null);
    const U = this.U; U.F.value = this.fin.texture; U.c1.value = this.c[0][0].texture; U.c2.value = this.c[1][0].texture; U.c3.value = this.c[2][0].texture; U.size.value.set(W, H); U.lyr.value = lyr; U.paintL.value = place === 'paint' ? 1 : place === 'emboss' ? .6 : 0; U.col.value.set(E['mem.color']); U.col2.value.set(E['mem.color2']);
    const md = E['mem.mode']; U.grad.value = E['mem.grad']; U.trans.value = md === 'latex' ? 0 : E['mem.translucency']; U.clear.value = md === 'clear' ? E['mem.clear'] : 0; U.refr.value = E['mem.refraction']; U.irid.value = E['mem.irid']; U.gloss.value = E['mem.gloss']; U.rough.value = E['mem.roughness']; U.glow.value = E['mem.glow']; U.shadow.value = E['mem.shadow']; U.tex.value = E['mem.texture']; U.backL.value = E['light.back']; U.blurL.value = md === 'clear' ? E['mem.blur'] * .5 : 0; U.SH.value = this.Q.sh; U.time.value = time;
  }
}
const X = new THREE.Vector2(1, 0), Y = new THREE.Vector2(0, 1);
