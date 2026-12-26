// The body rig: layered anatomy, skinning without collapse, and contact.
//  Skin     Optimized centers of rotation (Le and Hodgins, 2016). Joints keep their volume and never look wrung out.
//  Layers   Radius = bone + muscle + fat, each a positive multiplier. A positive radius cannot turn inside out at any size.
//  Contact  Limbs are first moved apart until the flesh only touches, then the skin of both sides meets on one flat surface,
//           in the spirit of implicit skinning (Vaillant et al., 2013). Every part carries a radius map of its real surface.
import * as THREE from 'three';
export const NH = 16, NT = 24, H0 = -.08, H1 = 1.08; const NS = 17, PAR = [1, 2, 3, 4, -1, 2, 2, 5, 6, 7, 8, 4, 4, 11, 12, 13, 14];
const LAYERS = ['bone', 'muscle', 'fat', 'length'];
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- small quaternion helpers on flat arrays ----
const qmul = (o, i, a, b) => { const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3]; o[i] = aw * bx + ax * bw + ay * bz - az * by; o[i + 1] = aw * by - ax * bz + ay * bw + az * bx; o[i + 2] = aw * bz + ax * by - ay * bx + az * bw; o[i + 3] = aw * bw - ax * bx - ay * by - az * bz; };
const rot = (q, i, x, y, z, o) => { const a = q[i], b = q[i + 1], c = q[i + 2], w = q[i + 3], u = 2 * (b * z - c * y), v = 2 * (c * x - a * z), t = 2 * (a * y - b * x); o[0] = x + w * u + b * t - c * v; o[1] = y + w * v + c * u - a * t; o[2] = z + w * t + a * v - b * u; return o; };
const irot = (q, i, x, y, z, o) => { const a = -q[i], b = -q[i + 1], c = -q[i + 2], w = q[i + 3], u = 2 * (b * z - c * y), v = 2 * (c * x - a * z), t = 2 * (a * y - b * x); o[0] = x + w * u + b * t - c * v; o[1] = y + w * v + c * u - a * t; o[2] = z + w * t + a * v - b * u; return o; };
const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0];

// ---- vertex shader ----
const GL = `
attribute vec4 aBI,aBW; attribute vec3 aCor,aSeg; uniform highp sampler2D uBone,uRad,uRad2; uniform vec4 uOq[34],uOt[34],uOc[34],uOa[34],uOe[34]; uniform int uM1[17],uM2[17]; uniform float uFlex[17];
const int PAR[17]=int[17](1,2,3,4,-1,2,2,5,6,7,8,4,4,11,12,13,14);
vec3 qr(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
vec4 mhQ(){ vec4 q0=texelFetch(uBone,ivec2(0,int(aBI.x)),0),q=q0*aBW.x; for(int i=1;i<4;i++){ if(aBW[i]<=0.)continue; vec4 b=texelFetch(uBone,ivec2(0,int(aBI[i])),0); q+=b*(dot(q0,b)<0.?-aBW[i]:aBW[i]); } return normalize(q); }
float radAt(int o,float h,float th){ float x=fract(th/6.2831853)*${NT}.-.5,y=clamp((h-(${H0}))/${(H1 - H0).toFixed(3)}*${NH}.-.5,0.,${NH - 1}.); int x0=int(floor(x)),y0=int(y); vec2 f=vec2(x-float(x0),y-float(y0)); int b=(o%17)*${NH},x1=(x0+1)%${NT}; x0=(x0+${NT})%${NT}; int y1=min(y0+1,${NH - 1});
 #define RR(X,Y) (o<17?texelFetch(uRad,ivec2(X,b+Y),0).r:texelFetch(uRad2,ivec2(X,b+Y),0).r)
 return mix(mix(RR(x0,y0),RR(x1,y0),f.x),mix(RR(x0,y1),RR(x1,y1),f.x),f.y); }
vec3 touch(vec3 p){ int s=int(aSeg.x+.5); float st=aSeg.y; int m1=uM1[s],m2=uM2[s]; if(m1==0&&m2==0)return p; vec3 push=vec3(0.);
 for(int o=0;o<34;o++){ if(((o<17?(m1>>o):(m2>>(o-17)))&1)==0)continue; vec3 d=qr(uOq[o],p)*uOt[o].w+uOt[o].xyz-uOc[o].xyz; float L=uOc[o].w,h=dot(d,uOa[o].xyz)/L; if(h<${H0}||h>${H1})continue;
  vec3 r=d-uOa[o].xyz*h*L; float l=length(r); if(l>uOa[o].w)continue; float R=radAt(o,h,atan(dot(r,cross(uOa[o].xyz,uOe[o].xyz)),dot(r,uOe[o].xyz))),pen=R-l; if(pen<=0.)continue;
  float k=smoothstep(${H0},.02,h)*smoothstep(${H1},.98,h);
  if(o<17){ if(PAR[o]==s)k*=smoothstep(.25,.6,h)*(s>4?smoothstep(.25,.6,1.-st):1.); else if(PAR[s]==o)k*=smoothstep(.25,.6,st)*(o>4?smoothstep(.25,.6,1.-h):1.); else k*=(s==5||s==6?smoothstep(.08,.32,st):s==11||s==12?smoothstep(.15,.45,st):1.)*(o==5||o==6?smoothstep(.08,.32,h):o==11||o==12?smoothstep(.15,.45,h):1.); }
  push+=qr(vec4(-uOq[o].xyz,uOq[o].w),r/max(l,1e-4))*pen*.5*k/uOt[o].w; }
 return p+push; }
vec3 mhN(vec3 n){ return qr(mhQ(),n); }
vec3 mhP(vec3 p){ vec4 q=mhQ(); p+=normal*aSeg.z*uFlex[int(aSeg.x+.5)]; vec3 c=vec3(0.); for(int i=0;i<4;i++){ if(aBW[i]<=0.)continue; int b=int(aBI[i]); c+=aBW[i]*(qr(texelFetch(uBone,ivec2(0,b),0),aCor)+texelFetch(uBone,ivec2(1,b),0).xyz); } return touch(qr(q,p-aCor)+c); }
`;
export const skinned = (m, U, key) => { const prev = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { prev?.call(m, s, r); Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + GL).replace('#include <skinnormal_vertex>', 'objectNormal=mhN(objectNormal);').replace('#include <skinning_vertex>', 'transformed=mhP(transformed);'); }; m.customProgramCacheKey = () => key; return m; };

const floatTex = (w, h, f) => { const t = new THREE.DataTexture(new Float32Array(w * h * f), w, h, f === 4 ? THREE.RGBAFormat : THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; return t; };

const I8 = new Uint8Array(8), W8 = new Float32Array(8);
const soft = (s, top) => { const a = .55 * top; return s <= a ? s : a + (top - a) * (1 - Math.exp((a - s) / (top - a))); };
export class Rig {
  constructor(man, get) {
    const h = this.h = man.h, n = h.nv, g = man.geo; this.m = man; this.nb = h.bones.length;
    this.si = get('si'); this.sw = get('sw'); this.unfold(get);
    this.cor = new Float32Array(this.cor0); const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = this.seg[i]; a[i * 3 + 1] = this.st[i]; a[i * 3 + 2] = this.lay[i * 3 + 2]; }
    g.setAttribute('aBI', new THREE.BufferAttribute(this.si, 4)); g.setAttribute('aBW', new THREE.BufferAttribute(this.sw, 4, true)); g.setAttribute('aCor', new THREE.BufferAttribute(this.cor, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aSeg', new THREE.BufferAttribute(a, 3));
    this.par = h.bones.map(b => b.p); this.idx = Object.fromEntries(h.bones.map((b, i) => [b.n, i])); const I = this.idx, S = ['.L', '.R'], two = f => S.map(f);
    this.ref = [I.head, I.neck02, I.spine01, I.spine03, I.root, ...two(s => I['upperarm02' + s]), ...two(s => I['lowerarm01' + s]), ...two(s => I['wrist' + s]), ...two(s => I['upperleg02' + s]), ...two(s => I['lowerleg01' + s]), ...two(s => I['foot' + s])];
    this.axis0 = h.segs.map(s => h.axis[s]);
    this.eff = LAYERS.map(() => new Float32Array(19).fill(1)); this.raw = this.eff.map(a => a.slice()); this.plain = true; this.M = new Float32Array(this.nb * 12); this.wide = 1; this.hipW = 1;
    this.cur = this.maps(); this.def = this.maps(); this.q = new Float32Array(this.nb * 4); this.p = new Float32Array(this.nb * 3); this.t = new Float32Array(this.nb * 3); this.base = { q: new Float32Array(this.nb * 4), p: new Float32Array(this.nb * 3), t: new Float32Array(this.nb * 3) };
    this.bt = floatTex(2, this.nb, 4); this.rt = floatTex(NT, NH * NS, 1); const v4 = () => ({ value: new Float32Array(34 * 4) }), i17 = () => ({ value: new Int32Array(17) });
    this.U = { uBone: { value: this.bt }, uRad: { value: this.rt }, uRad2: { value: this.rt }, uOq: v4(), uOt: v4(), uOc: v4(), uOa: v4(), uOe: v4(), uM1: i17(), uM2: i17(), uFlex: { value: new Float32Array(17) } };
    this.cap = h.parts.map(p => /^(head|hand|foot|neck)/.test(p) ? 2 : /^(chest|belly|hips|shoulder)/.test(p) ? 3.4 : 4.2);
    // average muscle and fat share of every part
    this.share = Array.from({ length: 19 }, () => [0, 0, 1e-6]); for (let i = 0; i < h.nbase; i++) for (let p = 0; p < 19; p++) { const o = this.share[p], f = this.pf[i * 19 + p] ** 3; if (!f) continue; o[0] += f * this.lay[i * 3]; o[1] += f * this.lay[i * 3 + 1]; o[2] += f; }
    this.fit = 1; this.lift = 0; this.legs = 1; this.tall = 1;
  }
  // Smooth fields come on the coarse cage. Every finer vertex averages the cage corners around it.
  unfold(get) {
    const h = this.h, n = h.nv, N = h.nbase, q = get('hi'), end = n - h.next, cnt = new Uint8Array(n), Np = 19, F = Object.fromEntries(['cor', 'mid', 'lay', 'st'].map(k => [k, get(k)])), pi = get('pi'), pw = get('pw'), bi = get('bi'), bw = get('bw'), seg = get('seg'), wi = get('wi'), ww = get('ww'), B = this.nb, wf = new Float32Array(n * B);
    this.cor0 = new Float32Array(n * 3); this.mid0 = new Float32Array(n * 3); this.lay = new Float32Array(n * 3); this.st = new Float32Array(n); this.seg = new Uint8Array(n); this.pf = new Float32Array(n * Np); this.bf = new Float32Array(n * Np);
    const add = (i, a, f) => { for (let c = 0; c < 3; c++) { this.cor0[i * 3 + c] += F.cor[a * 3 + c] * f; this.mid0[i * 3 + c] += F.mid[a * 3 + c] * f; this.lay[i * 3 + c] += F.lay[a * 3 + c] / 65535 * f; this.pf[i * Np + pi[a * 3 + c]] += pw[a * 3 + c] / 65535 * f; } for (let c = 0; c < 6; c++) wf[i * B + wi[a * 6 + c]] += ww[a * 6 + c] / 65535 * f, this.bf[i * Np + bi[a * 6 + c]] += bw[a * 6 + c] / 65535 * f; this.st[i] += F.st[a] / 65535 * f; this.seg[i] = seg[a]; };
    for (let i = 0; i < N; i++) add(i, i, 1); for (let k = 0; k < q.length; k += 4) if (q[k] < N) for (const v of [q[k + 1], q[k + 2], q[k + 3]]) if (v >= N && v < end) cnt[v]++;
    for (let k = 0; k < q.length; k += 4) if (q[k] < N) for (const v of [q[k + 1], q[k + 2], q[k + 3]]) if (v >= N && v < end) add(v, q[k], 1 / cnt[v]);
    for (let i = end; i < n; i++) { this.cor0.set(h.hc, i * 3); this.mid0.set(h.hc, i * 3); this.pf[i * Np] = this.bf[i * Np] = 1; }
    // wider skin weights: thick flesh bends over a longer stretch than a thin limb does
    this.wi = new Uint8Array(n * 4); this.ww = new Float32Array(n * 4); this.si0 = this.si; this.sw0 = this.sw; this.si = new Uint8Array(this.si0); this.sw = new Uint16Array(this.sw0);
    for (let i = 0; i < n; i++) { const k = i * 4; if (i >= end) { for (let c = 0; c < 4; c++) { this.wi[k + c] = this.si0[k + c]; this.ww[k + c] = this.sw0[k + c] / 65535; } continue; } const a = wf.subarray(i * B, i * B + B); let sum = 0; for (let c = 0; c < 4; c++) { let m = 0; for (let b = 1; b < B; b++) if (a[b] > a[m]) m = b; this.wi[k + c] = m; this.ww[k + c] = a[m]; a[m] = 0; } const rest = Math.max(...a); for (let c = 0; c < 4; c++) sum += this.ww[k + c] = Math.max(0, this.ww[k + c] - rest); for (let c = 0; c < 4; c++) this.ww[k + c] /= sum; }
  }
  maps() { return { r: new Float32Array(NT * NH * NS), mean: new Float32Array(NH * NS), max: new Float32Array(NS), c: new Float32Array(NS * 3), a: new Float32Array(NS * 3), e: new Float32Array(NS * 3), f: new Float32Array(NS * 3), L: new Float32Array(NS) }; }

  // Read the sliders. Returns true when the body changed.
  read(E) {
    let ch = false; const P = this.h.parts, g = k => E['anat.all.' + k];
    LAYERS.forEach((l, j) => { const all = g(l); for (let i = 0; i < 19; i++) { const v = Math.max(1e-3, Math.min(1e4, all * E[`anat.${P[i]}.${l}`])); if (Math.abs(this.raw[j][i] - v) > 1e-4 * v) { this.raw[j][i] = v; ch = true; } } });
    if (ch) this.temper(); this.plain = this.raw.every(a => a.every(v => Math.abs(v - 1) < 1e-4)); return ch;
  }
  // Any number is allowed. Far beyond a real body, growth slows down (logarithm) instead of breaking the shape.
  girth(i, E = this.eff) { const [m, f, n] = this.share[i]; return (1 - (m + f) / n) * E[0][i] + m / n * E[1][i] + f / n * E[2][i]; }
  // Flesh around a joint can only get so round before the skin would fold through itself, so width settles at a full, smooth shape.
  temper() { for (let i = 0; i < 19; i++) { const w = this.girth(i, this.raw), small = /^(head|hand|foot|neck)/.test(this.h.parts[i]), top = small ? 1.45 : 3, t = w > top ? top * (1 + (small ? .22 : .35) * Math.log(w / top)) : w < .3 ? .3 * (w / .3) ** .35 : w; for (let j = 0; j < 3; j++) this.eff[j][i] = this.raw[j][i] * t / w; const l = this.raw[3][i]; this.eff[3][i] = l > 6 ? 6 * (1 + .5 * Math.log(l / 6)) : l < .15 ? .15 * (l / .15) ** .35 : l; } }
  // Past a point a part cannot get only wider: it also gets longer, so extreme sizes stay round instead of flat or folded.
  grown() { const Le = this.eff[3], P = this.h.parts, lim = i => /^(chest|belly|hips|neck|shoulder)/.test(P[i]) ? 1.75 : 2.3; return Le.map((l, i) => { if (/^(head|hand|foot)/.test(P[i])) return l; const w = soft(this.girth(i), this.cap[i]), k = w / l / lim(i); return k > 1 ? l * k : P[i] === 'neck' ? l * Math.max(1, .55 * soft(this.girth(P.indexOf('chest')), 3.4)) : l; }); }
  // Rest-pose joints and one affine map per bone for the current bone lengths.
  joints(H) {
    const [Bo, Mu, Fa] = this.eff, Le = this.grown(), pt = this.h.partOf, I = this.idx, M = this.M, out = H.map(v => v.clone()), P = this.h.parts, w = i => .5 * Bo[i] + .3 * Mu[i] + .2 * Fa[i], wide = w(2), hip = w(4), hc = this.h.hc, dir = (a, b) => H[I[b]].clone().sub(H[I[a]]).normalize(), ax = P.map(p => { const s = p.slice(-2); if (p.startsWith('upperarm')) return dir('upperarm01' + s, 'lowerarm01' + s); if (p.startsWith('forearm')) return dir('lowerarm01' + s, 'wrist' + s); if (p.startsWith('thigh')) return dir('upperleg01' + s, 'lowerleg01' + s); if (p.startsWith('calf')) return dir('lowerleg01' + s, 'foot' + s); return p.startsWith('shoulder') ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); }), size = P.map(p => /^(head|hand|foot)/.test(p));
    for (let b = 0; b < this.nb; b++) {
      const p = pt[b], l = Le[p], a = ax[p], k = b * 12, s = size[p];
      const m = s ? [l, 0, 0, 0, l, 0, 0, 0, l] : [1 + (l - 1) * a.x * a.x, (l - 1) * a.x * a.y, (l - 1) * a.x * a.z, (l - 1) * a.x * a.y, 1 + (l - 1) * a.y * a.y, (l - 1) * a.y * a.z, (l - 1) * a.x * a.z, (l - 1) * a.y * a.z, 1 + (l - 1) * a.z * a.z];
      for (let i = 0; i < 9; i++) M[k + i] = m[i];
      const q = this.par[b], o = out[b]; if (q >= 0) { const d = H[b].clone().sub(H[q]), n = q * 12; o.set(M[n] * d.x + M[n + 1] * d.y + M[n + 2] * d.z, M[n + 3] * d.x + M[n + 4] * d.y + M[n + 5] * d.z, M[n + 6] * d.x + M[n + 7] * d.y + M[n + 8] * d.z).add(out[q]); const nm = this.h.bones[b].n, sg = nm.endsWith('.L') ? 1 : -1; if (nm.startsWith('clavicle')) o.x += sg * Math.abs(H[I['upperarm01.L']].x) * .8 * (wide - 1); if (nm.startsWith('upperleg01')) o.x += sg * Math.abs(H[b].x) * (hip - 1); }
      const h = H[b]; M[k + 9] = o.x - (M[k] * h.x + M[k + 1] * h.y + M[k + 2] * h.z); M[k + 10] = o.y - (M[k + 3] * h.x + M[k + 4] * h.y + M[k + 5] * h.z); M[k + 11] = o.z - (M[k + 6] * h.x + M[k + 7] * h.y + M[k + 8] * h.z);
    }
    this.hcNow = this.map(I.head, hc); const hb = Bo[0]; if (hb !== 1) for (const b of ['jaw', 'eye.L', 'eye.R']) { const o = out[I[b]]; o.sub(this.hcNow).multiplyScalar(hb).add(this.hcNow); }
    this.headScale = hb * Le[0]; return out;
  }
  map(b, p) { const M = this.M, k = b * 12, [x, y, z] = p; return new THREE.Vector3(M[k] * x + M[k + 1] * y + M[k + 2] * z + M[k + 9], M[k + 3] * x + M[k + 4] * y + M[k + 5] * z + M[k + 10], M[k + 6] * x + M[k + 7] * y + M[k + 8] * z + M[k + 11]); }
  eye(c) { return this.map(this.idx.head, c).sub(this.hcNow).multiplyScalar(this.eff[0][0]).add(this.hcNow); }
  // Morphed skin (src) to shaped skin (dst). only: Uint8Array mask for face-only updates.
  shape(src, dst, only) {
    const n = this.h.nv; if (this.plain) { if (!only) { dst.set(src); this.cor.set(this.cor0); this.si.set(this.si0); this.sw.set(this.sw0); } else for (let i = 0; i < n; i++) if (only[i]) { const k = i * 3; dst[k] = src[k]; dst[k + 1] = src[k + 1]; dst[k + 2] = src[k + 2]; } return; }
    const { si0: si, sw0: sw, M, pf, bf, lay, mid0, cor0, cor } = this, [Bo, Mu, Fa] = this.eff, w = new Float32Array(12);
    // the stronger the contrast between parts, the wider their flesh blends into each other
    const [vb, vm, vf] = this.eff.slice(0, 3).map(a => 1 - 1 / (Math.max(...a) / Math.min(...a)));
    for (let i = 0; i < n; i++) {
      if (only && !only[i]) continue; const k = i * 3, j = i * 4;
      for (let c = 0; c < 12; c++) w[c] = 0; for (let c = 0; c < 4; c++) { const f = sw[j + c] / 65535; if (!f) continue; const b = si[j + c] * 12; for (let d = 0; d < 12; d++) w[d] += f * M[b + d]; }
      let x = src[k], y = src[k + 1], z = src[k + 2]; const X = w[0] * x + w[1] * y + w[2] * z + w[9], Y = w[3] * x + w[4] * y + w[5] * z + w[10], Z = w[6] * x + w[7] * y + w[8] * z + w[11];
      x = mid0[k]; y = mid0[k + 1]; z = mid0[k + 2]; const mx = w[0] * x + w[1] * y + w[2] * z + w[9], my = w[3] * x + w[4] * y + w[5] * z + w[10], mz = w[6] * x + w[7] * y + w[8] * z + w[11];
      let bo = 0, mu = 0, fa = 0, lim = 0; for (let p = 0, o = i * 19; p < 19; p++, o++) { const n1 = pf[o], b1 = bf[o]; if (n1 === 0 && b1 === 0) continue; lim += (n1 + b1) * .5 * this.cap[p]; bo += (n1 + (b1 - n1) * vb) * Bo[p]; mu += (n1 + (b1 - n1) * vm) * Mu[p]; fa += (n1 + (b1 - n1) * vf) * Fa[p]; }
      const lm = lay[k], lf = lay[k + 1], s0 = (1 - lm - lf) * bo + lm * mu + lf * fa, s = s0 > 1 ? soft(s0, lim) : s0; dst[k] = mx + (X - mx) * s; dst[k + 1] = my + (Y - my) * s; dst[k + 2] = mz + (Z - mz) * s;
      if (!only) {
        const t = Math.min(1, Math.max(0, (s - 1.05) / 1.2)); if (t === 0) for (let c = 0; c < 4; c++) { this.si[j + c] = si[j + c]; this.sw[j + c] = sw[j + c]; }
        else { let m = 0; for (let c = 0; c < 4; c++) { const a = sw[j + c] / 65535 * (1 - t); if (a > 0) { I8[m] = si[j + c]; W8[m++] = a; } } for (let c = 0; c < 4; c++) { const a = this.ww[j + c] * t, b = this.wi[j + c]; if (a <= 0) continue; let q = 0; while (q < m && I8[q] !== b) q++; if (q < m) W8[q] += a; else { I8[m] = b; W8[m++] = a; } } let sum = 0; for (let c = 0; c < Math.min(5, m); c++) { let b = c; for (let q = c + 1; q < m; q++) if (W8[q] > W8[b]) b = q; const f = W8[c], g = I8[c]; W8[c] = W8[b]; I8[c] = I8[b]; W8[b] = f; I8[b] = g; } const rest = m > 4 ? W8[4] : 0; for (let c = 0; c < 4; c++) sum += c < m ? W8[c] - rest : 0; for (let c = 0; c < 4; c++) { this.si[j + c] = c < m ? I8[c] : 0; this.sw[j + c] = c < m ? Math.round((W8[c] - rest) / sum * 65535) : 0; } }
        x = cor0[k]; y = cor0[k + 1]; z = cor0[k + 2]; cor[k] = w[0] * x + w[1] * y + w[2] * z + w[9]; cor[k + 1] = w[3] * x + w[4] * y + w[5] * z + w[10]; cor[k + 2] = w[6] * x + w[7] * y + w[8] * z + w[11]; }
    }
  }
  // Radius map: distance from the center line to the skin for every part, height and direction.
  measure(pos, H, D, mapped) {
    const { seg, h } = this, N = h.nbase, cnt = new Uint16Array(D.r.length), a = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3(); D.r.fill(0); D.max.fill(0);
    for (let s = 0; s < NS; s++) { const [p, q] = this.axis0[s], P0 = mapped ? this.map(this.ref[s], p) : new THREE.Vector3(...p), P1 = mapped ? this.map(this.ref[s], q) : new THREE.Vector3(...q); a.copy(P1).sub(P0); D.L[s] = a.length() || 1; a.normalize(); e.set(0, 0, 1); if (Math.abs(a.z) > .8) e.set(0, 1, 0); f.crossVectors(a, e).normalize(); e.crossVectors(f, a); P0.toArray(D.c, s * 3); a.toArray(D.a, s * 3); e.toArray(D.e, s * 3); f.crossVectors(a, e).toArray(D.f, s * 3); }
    for (let i = 0; i < N; i++) { const s = seg[i], k = s * 3, x = pos[i * 3] - D.c[k], y = pos[i * 3 + 1] - D.c[k + 1], z = pos[i * 3 + 2] - D.c[k + 2], t = (x * D.a[k] + y * D.a[k + 1] + z * D.a[k + 2]) / D.L[s]; if (t < H0 || t >= H1) continue; const u = x * D.e[k] + y * D.e[k + 1] + z * D.e[k + 2], v = x * D.f[k] + y * D.f[k + 1] + z * D.f[k + 2], r = Math.hypot(u, v), c = Math.min(NT - 1, Math.floor((Math.atan2(v, u) / 6.2831853 + 1) % 1 * NT)), o = (s * NH + Math.floor((t - H0) / (H1 - H0) * NH)) * NT + c; D.r[o] += r; cnt[o]++; if (r > D.max[s]) D.max[s] = r; }
    for (let y = 0; y < NH * NS; y++) { const o = y * NT; let any = 0; for (let x = 0; x < NT; x++) if (cnt[o + x]) { D.r[o + x] /= cnt[o + x]; any++; } if (any && any < NT) { const src = D.r.slice(o, o + NT); for (let x = 0; x < NT; x++) if (!cnt[o + x]) { let l = 1, r = 1; while (!cnt[o + (x - l + NT) % NT]) l++; while (!cnt[o + (x + r) % NT]) r++; D.r[o + x] = (src[(x - l + NT) % NT] * r + src[(x + r) % NT] * l) / (l + r); } } let m = 0; for (let x = 0; x < NT; x++) m += D.r[o + x]; D.mean[y] = m / NT; }
    // rows with no vertices borrow from the row next to them
    for (let s = 0; s < NS; s++) for (let y = 1; y < NH - 1; y++) { const i = s * NH + y; if (D.mean[i]) continue; const lo = D.mean[i - 1], j = (() => { let q = y + 1; while (q < NH && !D.mean[s * NH + q]) q++; return q < NH ? s * NH + q : -1; })(); if (!lo || j < 0) continue; for (let x = 0; x < NT; x++) D.r[i * NT + x] = (D.r[(i - 1) * NT + x] + D.r[j * NT + x]) / 2; D.mean[i] = (lo + D.mean[j]) / 2; }
  }
  radius(D, s, t, th) { const x = ((th / 6.2831853) % 1 + 1) % 1 * NT - .5, y = Math.max(0, Math.min(NH - 1, (t - H0) / (H1 - H0) * NH - .5)), x0 = Math.floor(x), y0 = y | 0, fx = x - x0, fy = y - y0, b = s * NH, X = (x0 + NT) % NT, X1 = (x0 + 1) % NT, Y1 = Math.min(NH - 1, y0 + 1), r = D.r, a = (b + y0) * NT, c = (b + Y1) * NT; return (r[a + X] * (1 - fx) + r[a + X1] * fx) * (1 - fy) + (r[c + X] * (1 - fx) + r[c + X1] * fx) * fy; }
  mean(D, s, t) { const y = Math.max(0, Math.min(NH - 1, (t - H0) / (H1 - H0) * NH - .5)), i = y | 0, f = y - i, b = s * NH; return D.mean[b + i] * (1 - f) + D.mean[b + Math.min(NH - 1, i + 1)] * f; }
  // Whole-body numbers used to keep any shape inside the picture and against the membrane.
  size(pos, H) {
    let lo = 1e9, hi = -1e9, arms = 0; const N = this.h.nbase; for (let i = 0; i < N; i++) { const y = pos[i * 3 + 1], x = Math.abs(pos[i * 3]); if (x > arms) arms = x; if (y < lo) lo = y; if (y > hi) hi = y; }
    const girth = D => Math.max(...[2, 3, 4].map(s => D.max[s])); return { lo, height: hi - lo, girth: girth(this.cur), arms };
  }

  // Forward kinematics into flat arrays. Rest rotations are identity, so q and t describe each bone completely.
  fk(H, o = this) {
    const { q, p, t } = o, bones = this.m.bones, l = [0, 0, 0, 1], w = [0, 0, 0, 1];
    for (let b = 0; b < this.nb; b++) { const c = bones[b].quaternion, k = b * 4, i = b * 3, h = H[b], a = this.par[b]; l[0] = c.x; l[1] = c.y; l[2] = c.z; l[3] = c.w;
      if (a < 0) { q[k] = l[0]; q[k + 1] = l[1]; q[k + 2] = l[2]; q[k + 3] = l[3]; p[i] = h.x; p[i + 1] = h.y; p[i + 2] = h.z; } else { const j = a * 4, g = H[a]; w[0] = q[j]; w[1] = q[j + 1]; w[2] = q[j + 2]; w[3] = q[j + 3]; qmul(q, k, w, l); rot(q, j, h.x - g.x, h.y - g.y, h.z - g.z, A); p[i] = p[a * 3] + A[0]; p[i + 1] = p[a * 3 + 1] + A[1]; p[i + 2] = p[a * 3 + 2] + A[2]; }
      rot(q, k, h.x, h.y, h.z, A); t[i] = p[i] - A[0]; t[i + 1] = p[i + 1] - A[1]; t[i + 2] = p[i + 2] - A[2]; }
  }
  // Center-line point of a part in the posed body.
  center(s, t, o, D = this.cur, pose = this) { const k = s * 3, b = this.ref[s], L = D.L[s] * t; rot(pose.q, b * 4, D.c[k] + D.a[k] * L, D.c[k + 1] + D.a[k + 1] * L, D.c[k + 2] + D.a[k + 2] * L, o); o[0] += pose.t[b * 3]; o[1] += pose.t[b * 3 + 1]; o[2] += pose.t[b * 3 + 2]; return o; }
  // How deep a ball sits inside a part. Writes the way out to B. Position and result are in this body's space.
  depth(s, x, y, z, r) {
    const D = this.cur, k = s * 3, b = this.ref[s], T = this.t; irot(this.q, b * 4, x - T[b * 3], y - T[b * 3 + 1], z - T[b * 3 + 2], C); const dx = C[0] - D.c[k], dy = C[1] - D.c[k + 1], dz = C[2] - D.c[k + 2], L = D.L[s], u = (dx * D.a[k] + dy * D.a[k + 1] + dz * D.a[k + 2]) / L; this.hit = u; if (u < -.05 || u > 1.05) return 0;
    let rx = dx - D.a[k] * u * L, ry = dy - D.a[k + 1] * u * L, rz = dz - D.a[k + 2] * u * L; const l = Math.hypot(rx, ry, rz); if (l > D.max[s] + r) return 0; const R = this.radius(D, s, u, Math.atan2(rx * D.f[k] + ry * D.f[k + 1] + rz * D.f[k + 2], rx * D.e[k] + ry * D.e[k + 1] + rz * D.e[k + 2])); if (l < 1e-3) { rx = D.e[k]; ry = D.e[k + 1]; rz = D.e[k + 2]; } else { rx /= l; ry /= l; rz /= l; } rot(this.q, b * 4, rx, ry, rz, B); return R + r - l;
  }
  // Move limbs out of the body, of each other and of the other character. They stop where the flesh touches.
  solve(H, other, rel) {
    const bones = this.m.bones, I = this.idx, S = ['.L', '.R'], D = this.cur, chains = [...S.map((s, i) => ({ segs: [5 + i, 7 + i, 9 + i], j: [I['upperarm01' + s], I['lowerarm01' + s]] })), ...S.map((s, i) => ({ segs: [11 + i, 13 + i, 15 + i], j: [I['upperleg01' + s], I['lowerleg01' + s]] }))], c = [0, 0, 0], q = new THREE.Quaternion(), pq = new THREE.Quaternion(), ax = new THREE.Vector3(), T = [.35, .68, 1], bent = s => s === 5 || s === 6 || s === 11 || s === 12;
    for (let it = 0; it < 10; it++) {
      let worst = 0; const turn = [];
      for (const ch of chains) { const w = [[0, 0, 0], [0, 0, 0]];
        ch.segs.forEach((s, lv) => { for (const t of T) { const rad = this.mean(D, s, Math.min(.92, t)); this.center(s, t, c); 
          const act = (pen, R, k, share, only) => { const d = (pen - .3 * Math.min(rad, R)) * k * share; if (d <= .004) return; worst = Math.max(worst, d); const n = [B[0] * d, B[1] * d, B[2] * d], js = only ? [[1, 1]] : lv === 0 ? [[0, 1]] : lv === 1 ? [[0, .65], [1, .35]] : [[0, .5], [1, .5]]; for (const [j, f] of js) { const b = ch.j[j] * 3, x = c[0] - this.p[b], y = c[1] - this.p[b + 1], z = c[2] - this.p[b + 2], l2 = x * x + y * y + z * z + .05, o = [(y * n[2] - z * n[1]) / l2 * f, (z * n[0] - x * n[2]) / l2 * f, (x * n[1] - y * n[0]) / l2 * f], g = w[j]; for (let e = 0; e < 3; e++) if (Math.abs(o[e]) > Math.abs(g[e]) || o[e] * g[e] < 0) g[e] = o[e] * g[e] < 0 ? (g[e] + o[e]) : o[e]; } };
          for (let o = 0; o < NS; o++) { if (o === s || PAR[o] === s && lv > 1) continue; if (ch.segs.includes(o) && !(PAR[s] === o && lv === 1) && !(lv === 2 && o === ch.segs[0])) continue; const pen = this.depth(o, c[0], c[1], c[2], rad); if (pen <= 0) continue; let k = 1; if (PAR[s] === o) k = ss(.25, .6, t) * (o > 4 ? ss(.25, .6, 1 - this.hit) : 1); else k = (bent(s) ? ss(.08, .32, t) : 1) * (bent(o) ? ss(.08, .32, this.hit) : 1); act(pen, this.mean(D, o, this.hit), k, o < 5 || ch.segs.includes(o) ? 1 : .5, ch.segs.includes(o)); }
          if (other) { rot(rel.q, 0, c[0], c[1], c[2], A); const x = A[0] * rel.s + rel.t[0], y = A[1] * rel.s + rel.t[1], z = A[2] * rel.s + rel.t[2]; for (let o = 0; o < NS; o++) { const pen = other.depth(o, x, y, z, rad * rel.s) / rel.s; if (pen <= 0) continue; const R = other.mean(other.cur, o, other.hit) / rel.s; irot(rel.q, 0, B[0], B[1], B[2], A); B[0] = A[0]; B[1] = A[1]; B[2] = A[2]; act(pen, R, 1, o < 5 ? 1 : .5); } } } });
        w.forEach((g, j) => { const l = Math.hypot(...g); if (l > 1e-4) turn.push([ch.j[j], g, l]); }); }
      if (worst < .01) break;
      for (const [b, g, l] of turn) { q.setFromAxisAngle(ax.set(g[0] / l, g[1] / l, g[2] / l), Math.min(.3, l * .85)); pq.fromArray(this.q, this.par[b] * 4); bones[b].quaternion.premultiply(pq).premultiply(q).premultiply(pq.invert()); }
      this.fk(H);
    }
  }
  // Nearest the skin gets to the viewer, in the group's rotated frame.
  front(D, pose, gq) { let z = -1e9; for (let s = 0; s < NS; s++) for (const t of [.1, .5, .9]) { this.center(s, t, A, D, pose); const c = gq.x * A[0], v = new THREE.Vector3(A[0], A[1], A[2]).applyQuaternion(gq), b = this.ref[s] * 4, k = s * 3, d = new THREE.Vector3(0, 0, 1).applyQuaternion(gq.clone().invert()); irot(pose.q, b, d.x, d.y, d.z, C); const th = Math.atan2(C[0] * D.f[k] + C[1] * D.f[k + 1] + C[2] * D.f[k + 2], C[0] * D.e[k] + C[1] * D.e[k + 1] + C[2] * D.e[k + 2]), al = C[0] * D.a[k] + C[1] * D.a[k + 1] + C[2] * D.a[k + 2]; z = Math.max(z, v.z + this.radius(D, s, t, th) * Math.sqrt(Math.max(0, 1 - al * al))); } return z; }
  // Send everything to the GPU: bones, obstacles and which parts are close enough to matter.
  upload(E, other, rel) {
    const U = this.U, d = this.bt.image.data; for (let b = 0; b < this.nb; b++) { const o = b * 8, k = b * 4, i = b * 3; d[o] = this.q[k]; d[o + 1] = this.q[k + 1]; d[o + 2] = this.q[k + 2]; d[o + 3] = this.q[k + 3]; d[o + 4] = this.t[i]; d[o + 5] = this.t[i + 1]; d[o + 6] = this.t[i + 2]; } this.bt.needsUpdate = true; U.uRad2.value = other ? other.rt : this.rt;
    const put = (r, off, R) => { const D = r.cur, qq = [0, 0, 0, 1]; for (let s = 0; s < NS; s++) { const o = (s + off) * 4, k = s * 3, b = r.ref[s], c = [-r.q[b * 4], -r.q[b * 4 + 1], -r.q[b * 4 + 2], r.q[b * 4 + 3]]; let S = 1, t = [-r.t[b * 3], -r.t[b * 3 + 1], -r.t[b * 3 + 2]], f = c; if (R) { S = R.s; t = [t[0] + R.t[0], t[1] + R.t[1], t[2] + R.t[2]]; qmul(qq, 0, c, R.q); f = qq; } rot(c, 0, t[0], t[1], t[2], A); U.uOq.value.set(f, o); U.uOt.value.set([A[0], A[1], A[2], S], o); U.uOc.value.set([D.c[k], D.c[k + 1], D.c[k + 2], D.L[s]], o); U.uOa.value.set([D.a[k], D.a[k + 1], D.a[k + 2], D.max[s] * 1.02], o); U.uOe.value.set([D.e[k], D.e[k + 1], D.e[k + 2], 0], o); } };
    put(this, 0); if (other) put(other, NS, rel);
    const pts = (r, R) => { const o = []; for (let s = 0; s < NS; s++) for (const t of [0, .5, 1]) { r.center(s, t, A); if (R) { irot(R.q, 0, A[0] - R.t[0], A[1] - R.t[1], A[2] - R.t[2], B); o.push([B[0] / R.s, B[1] / R.s, B[2] / R.s]); } else o.push([...A]); } return o; }, a = pts(this), b2 = other ? pts(other, rel) : null, D = this.cur;
    const near = (P, i, Q, j, r) => { for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) { const m = P[i * 3 + x], n = Q[j * 3 + y]; if (Math.hypot(m[0] - n[0], m[1] - n[1], m[2] - n[2]) < r) return true; } return false; };
    for (let s = 0; s < NS; s++) { let m = 0, n = 0; for (let o = 0; o < NS; o++) { if (o === s || s < 5 && o < 5) continue; if (s > 8 && s < 11 && PAR[s] === o || o > 8 && o < 11 && PAR[o] === s || s > 14 && PAR[s] === o || o > 14 && PAR[o] === s) continue; if (near(a, s, a, o, D.max[s] + D.max[o] + .3 * (D.L[s] + D.L[o]))) m |= 1 << o; } if (other) for (let o = 0; o < NS; o++) if (near(a, s, b2, o, D.max[s] + (other.cur.max[o] + .3 * other.cur.L[o]) / rel.s + .3 * D.L[s])) n |= 1 << o; U.uM1.value[s] = m; U.uM2.value[s] = n; }
    // muscles thicken as they shorten
    const F = U.uFlex.value, amt = E['anat.flex'], ang = b => { const q = this.m.bones[b].quaternion; return 2 * Math.acos(Math.min(1, Math.abs(q.w))); }, Mu = this.eff[1], I = this.idx; ['.L', '.R'].forEach((s, i) => { const f = (b, g) => amt * ss(.15, 2, ang(I[b + s])) * g; F[5 + i] = f('lowerarm01', .2) * Math.min(4, Mu[7 + i]); F[11 + i] = f('lowerleg01', .14) * Math.min(4, Mu[13 + i]); F[13 + i] = f('foot', .25) * Math.min(4, Mu[15 + i]); });
  }
}
