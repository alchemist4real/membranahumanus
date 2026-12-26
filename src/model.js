import * as THREE from 'three';
import { EXPR, BODY } from './schema.js';
import { Rig, skinned } from './rig.js';

export async function loadBin(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not load ' + url);
  let buf;
  if (res.body && onBytes) {
    const rd = res.body.getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onBytes(value.length); }
    const a = new Uint8Array(n); let o = 0; for (const p of parts) { a.set(p, o); o += p.length; } buf = a.buffer;
  } else buf = await res.arrayBuffer();
  const hl = new DataView(buf).getUint32(4, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))), T = { int16: Int16Array, uint16: Uint16Array, uint32: Uint32Array, uint8: Uint8Array, int8: Int8Array };
  const get = n => { const b = h.buf[n]; const a = new T[b.t](buf, 8 + hl + b.o, b.n); if (!b.s) return a; const f = new Float32Array(b.n); for (let i = 0; i < b.n; i++) f[i] = a[i] * b.s; return f; };
  return { h, get };
}
const tri = q => { const t = []; for (let i = 0; i < q.length; i += 4) { const [a, b, c, d] = [q[i], q[i + 1], q[i + 2], q[i + 3]]; t.push(a, b, c); if (d !== c && d !== a) t.push(a, c, d); } return new Uint32Array(t); };

// Region colors shared by the main material and the membrane depth map.
const COLOR_V = `attribute vec3 aReg; varying vec3 vReg;`;
const COLOR_F = `varying vec3 vReg; uniform vec3 uSkin,uLip,uSuit; uniform float uLipK,uSuitOn;
vec3 regionColor(){ vec3 c=mix(uSkin,uLip,smoothstep(.3,.8,vReg.x)*uLipK); float w=fwidth(vReg.y)+.01; c=mix(c,uSuit,smoothstep(-w,w,vReg.y)*uSuitOn);
 float g=floor(vReg.z+.5); if(g>1.5&&g<2.5)c=vec3(.9,.86,.78); if(g>2.5)c=uLip*.8; return c; }`;
export const depthOut = m => { // writes albedo + world z height
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = s => { prev?.(s);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWz;').replace('#include <project_vertex>', '#include <project_vertex>\n{vec4 wp=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwp=instanceMatrix*wp;\n#endif\nvWz=(modelMatrix*wp).z;}');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWz;').replace('#include <opaque_fragment>', 'gl_FragColor=vec4(diffuseColor.rgb,vWz+50.);').replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '').replace('#include <premultiplied_alpha_fragment>', '').replace('#include <dithering_fragment>', '');
  };
  m.blending = THREE.NoBlending; m.toneMapped = false; m.fog = false; m.side = THREE.DoubleSide; return m;
};
// Inverted hull outline. Depth is pushed back so only silhouettes draw, never creases in the skin.
const hull = (color, push) => { const u = { uW: { value: .03 }, uPush: { value: push } }; const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide }); m.userData.u = u;
  m.onBeforeCompile = s => { s.uniforms.uW = u.uW; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uW;').replace('#include <begin_vertex>', 'vec3 transformed=position+normal*uW;').replace('#include <project_vertex>', '#include <project_vertex>\n{vec4 b=projectionMatrix*(mvPosition-vec4(0.,0.,uPush,0.)); gl_Position.z=b.z/b.w*gl_Position.w;}').replace('uniform float uW;', 'uniform float uW,uPush;'); s.uniforms.uPush = u.uPush; }; return m; };

const q0 = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), e0 = new THREE.Euler(), v0 = new THREE.Vector3(), D = Math.PI / 180;

export class Mannequin {
  constructor(bin) {
    const { h, get } = bin; this.h = h; this.group = new THREE.Group();
    this.base = get('pos'); this.mp = new Float32Array(this.base); this.pos = new Float32Array(this.base); const n = h.nv;
    const g = this.geo = new THREE.BufferGeometry();
    this.idx = { hi: tri(get('hi')), lo: tri(get('lo')) };
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.nor = new Float32Array(n * 3); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    const reg = get('reg'), lip = get('lip'), suit = get('suit'), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = lip[i] / 255; a[i * 3 + 1] = suit[i] / 127; a[i * 3 + 2] = reg[i]; }
    g.setAttribute('aReg', new THREE.BufferAttribute(a, 3)); g.setIndex(new THREE.BufferAttribute(this.idx.hi, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 9, 0), 40);
    // bones: local rotation uses world axes of the rest pose
    this.rig = new Rig(this, get); this.bones = h.bones.map(b => { const o = new THREE.Bone(); o.name = b.n; return o; }); this.heads = h.bones.map(b => new THREE.Vector3(...b.h));
    h.bones.forEach((b, i) => { if (b.p >= 0) this.bones[b.p].add(this.bones[i]); }); this.byName = Object.fromEntries(this.bones.map((b, i) => [b.name, b]));
    const U = this.U = { uSkin: { value: new THREE.Color() }, uLip: { value: new THREE.Color() }, uSuit: { value: new THREE.Color() }, uLipK: { value: 1 }, uSuitOn: { value: 0 } };
    const paint = m => { m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + COLOR_V).replace('#include <begin_vertex>', '#include <begin_vertex>\nvReg=aReg;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + COLOR_F).replace('#include <color_fragment>', 'diffuseColor.rgb=regionColor();').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance*=diffuseColor.rgb;'); }; return m; };
    this.mat = skinned(paint(new THREE.MeshPhysicalMaterial({ emissive: 0xffffff, emissiveIntensity: 0 })), this.rig.U, 'mh');
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.customDepthMaterial = skinned(new THREE.MeshDepthMaterial(), this.rig.U, 'mhs'); this.mesh.add(this.byName.root ?? this.bones[0]);
    this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true;
    const dm = skinned(depthOut(paint(new THREE.MeshBasicMaterial())), this.rig.U, 'mhd'); this.mesh.userData.depth = dm;
    this.hull = new THREE.Mesh(g, skinned(hull('#000', .9), this.rig.U, 'mhh')); this.hull.frustumCulled = false; this.hull.userData.noDepth = true;
    this.group.add(this.mesh, this.hull);
    // sparse morphs on the CPU
    this.morphs = {}; for (const m in h.morphs) { this.morphs[m] = { i: get('mi_' + m), d: get('md_' + m), b: h.morphs[m].b, d2: h.morphs[m].d, e: h.morphs[m].e, w: 0 }; }
    // face triangles, for partial normal updates
    const face = new Uint8Array(n); for (const m of EXPR) for (const i of this.morphs[m].i) face[i] = 1;
    const ft = []; const hi = this.idx.hi; for (let t = 0; t < hi.length; t += 3) if (face[hi[t]] || face[hi[t + 1]] || face[hi[t + 2]]) ft.push(hi[t], hi[t + 1], hi[t + 2]); this.faceTri = new Uint32Array(ft); this.faceV = face;
    // eyes
    this.eyeU = { uIris: { value: new THREE.Color() }, uWhite: { value: new THREE.Color() }, uPupil: { value: .4 } };
    const eg = new THREE.SphereGeometry(1, 32, 24); this.eyes = {};
    const eyePaint = m => { m.onBeforeCompile = s => { Object.assign(s.uniforms, this.eyeU); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; uniform vec3 uIris,uWhite; uniform float uPupil;').replace('#include <color_fragment>', `float rr=acos(clamp(normalize(vO).z,-1.,1.))/.52; float ang=atan(vO.y,vO.x); vec3 ir=uIris*(.65+.35*sin(ang*34.)*sin(ang*13.+rr*9.))*mix(1.25,.35,smoothstep(.72,1.,rr)); ir=mix(vec3(.004),ir,smoothstep(uPupil-.06,uPupil+.06,rr)); diffuseColor.rgb=mix(ir,uWhite,smoothstep(.94,1.05,rr));`); }; return m; };
    for (const s of ['L', 'R']) { const e = new THREE.Mesh(eg, eyePaint(new THREE.MeshPhysicalMaterial({ roughness: .12, clearcoat: 1 }))); e.material.customProgramCacheKey = () => 'eye'; const d = depthOut(eyePaint(new THREE.MeshBasicMaterial())); d.customProgramCacheKey = () => 'eyed'; e.userData.depth = d; this.byName['eye.' + s].add(e); this.eyes[s] = e; }
    // horns
    this.hornMat = new THREE.MeshPhysicalMaterial({ roughness: .35, clearcoat: .5 }); this.horns = [];
    for (const s of [1, -1]) { const pts = []; for (let i = 0; i <= 18; i++) { const t = i / 18; pts.push(new THREE.Vector3(s * (.42 + .75 * Math.sin(t * 1.9)), 1.05 + 1.75 * t, .45 - 1.1 * t * t + .5 * t)); } const cv = new THREE.CatmullRomCurve3(pts), tg = new THREE.TubeGeometry(cv, 40, .24, 14); const p = tg.attributes.position; for (let i = 0; i <= 40; i++) { const t = i / 40, ct = cv.getPointAt(t), k = Math.max(.02, (1 - t) ** .8) * (1 + .07 * Math.sin(t * 60)); for (let j = 0; j <= 14; j++) { const id = i * 15 + j; v0.fromBufferAttribute(p, id).sub(ct).multiplyScalar(k).add(ct); p.setXYZ(id, v0.x, v0.y, v0.z); } } tg.computeVertexNormals(); const m = new THREE.Mesh(tg, this.hornMat); m.castShadow = true; m.userData.depth = depthOut(new THREE.MeshBasicMaterial()); this.byName.head.add(m); this.horns.push(m); }
    this.rig.measure(this.base, this.heads, this.rig.def); this.size0 = this.rig.size(this.base, this.heads); this.size0.girth = Math.max(...[2, 3, 4].map(i => this.rig.def.max[i])); this.rebuild(true); this.lod = 'hi'; this.pose = {}; this.rootP = new THREE.Vector3();
  }
  normals(all) {
    const p = this.pos, N = this.nor, T = all ? this.idx.hi : this.faceTri;
    if (all) N.fill(0); else for (let i = 0; i < this.faceV.length; i++) if (this.faceV[i]) N[i * 3] = N[i * 3 + 1] = N[i * 3 + 2] = 0;
    for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, x1 = p[b] - p[a], y1 = p[b + 1] - p[a + 1], z1 = p[b + 2] - p[a + 2], x2 = p[c] - p[a], y2 = p[c + 1] - p[a + 1], z2 = p[c + 2] - p[a + 2], x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2; for (const q of [a, b, c]) if (all || this.faceV[q / 3]) { N[q] += x; N[q + 1] += y; N[q + 2] += z; } }
    this.geo.attributes.normal.needsUpdate = true; 
    for (let i = 0; i < N.length; i += 3) { if (!all && !this.faceV[i / 3]) continue; const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  }
  // Morphs, then layers, then joints: everything that changes the resting body.
  rebuild(all) {
    const Hm = this.heads.map(p => p.clone()), E = { L: [new THREE.Vector3(...this.h.eyes.L[0]), this.h.eyes.L[1]], R: [new THREE.Vector3(...this.h.eyes.R[0]), this.h.eyes.R[1]] }, R = this.rig;
    for (const n in this.morphs) { const m = this.morphs[n]; if (Math.abs(m.w) < 1e-4) continue; m.b.forEach((b, j) => Hm[b].add(v0.set(...m.d2[j]).multiplyScalar(m.w))); for (const s of ['L', 'R']) { E[s][0].add(v0.set(...m.e[s][0]).multiplyScalar(m.w)); E[s][1] += m.e[s][1] * m.w; } }
    const H = this.H = R.joints(Hm); R.shape(this.mp, this.pos, all ? null : this.faceV);
    if (all) { const z = R.size(this.pos, H); R.lo = z.lo; } // soles stay on the ground when legs change length
    if (Math.abs(R.lo) > 1e-5) { const y = R.lo; for (let b = 0; b < H.length; b++) { H[b].y -= y; R.M[b * 12 + 10] -= y; } R.hcNow.y -= y; const p = this.pos, c = R.cor, f = this.faceV; for (let i = 1, v = 0; i < p.length; i += 3, v++) if (all || f[v]) { p[i] -= y; if (all) c[i] -= y; } }
    if (all) { R.measure(this.pos, H, R.cur, true); this.size = R.size(this.pos, H); R.rt.image.data.set(R.cur.r); R.rt.needsUpdate = true; this.geo.attributes.aCor.needsUpdate = this.geo.attributes.aBI.needsUpdate = this.geo.attributes.aBW.needsUpdate = true; }
    this.h.bones.forEach((b, i) => { this.bones[i].position.copy(H[i]); if (b.p >= 0) this.bones[i].position.sub(H[b.p]); });
    for (const s of ['L', 'R']) { const i = this.bones.indexOf(this.byName['eye.' + s]); this.eyes[s].position.copy(R.eye(E[s][0].toArray())).sub(H[i]); this.eyes[s].scale.setScalar(Math.max(.002, E[s][1] * .985 * R.headScale)); }
    this.geo.attributes.position.needsUpdate = true; this.normals(all);
  }
  setMorphs(get, E) {
    let ch = false, body = this.rig.read(E);
    for (const n in this.morphs) { const m = this.morphs[n], w = get(n), dw = w - m.w; if (Math.abs(dw) < .002) continue; ch = true; if (BODY.includes(n)) body = true; const { i, d } = m, p = this.mp; for (let j = 0; j < i.length; j++) { const q = i[j] * 3; p[q] += d[j * 3] * dw; p[q + 1] += d[j * 3 + 1] * dw; p[q + 2] += d[j * 3 + 2] * dw; } m.w = w; }
    if (ch || body) this.rebuild(body);
  }
  setLod(l) { if (l !== this.lod) { this.lod = l; this.geo.setIndex(new THREE.BufferAttribute(this.idx[l], 1)); } }
  look(E) {
    const U = this.U; U.uSkin.value.set(E['man.skin']); U.uLip.value.set(E['man.lips']); U.uSuit.value.set(E['man.suitColor']); U.uLipK.value = E['man.lipStrength']; U.uSuitOn.value = E['man.suit'] ? 1 : 0;
    const m = this.mat; m.roughness = E['man.roughness']; m.metalness = E['man.metal']; m.clearcoat = E['man.coat']; m.clearcoatRoughness = .2; m.emissiveIntensity = E['man.glow']; m.wireframe = E['man.wireframe'];
    this.eyeU.uIris.value.set(E['man.iris']); this.eyeU.uWhite.value.set(E['man.eyeball']); this.eyeU.uPupil.value = E['man.pupil'];
    this.hull.visible = E['man.outline']; this.hull.material.color.set(E['man.outlineColor']); this.hull.material.userData.u.uW.value = E['man.outlineWidth'] * .13;
    const t = E['man.horns']; for (const h of this.horns) { h.visible = t > .01; const hs = this.rig.headScale; h.scale.setScalar(Math.max(.001, t * hs)); h.position.set(0, .55 * (1 - t) * hs, 0); h.material.color.set(E['man.hornColor']); h.userData.depth.color.set(E['man.hornColor']); }
  }
  // pose: {q:{bone:[x,y,z,w]}, p:[x,y,z]}
  blend(A, B, t) {
    for (const b of this.bones) { const a = A.q[b.name], c = B.q[b.name]; qa.set(...(a ?? [0, 0, 0, 1])); if (t > 0) { qb.set(...(c ?? [0, 0, 0, 1])); qa.slerp(qb, t); if (t > 1) qa.normalize(); } b.quaternion.copy(qa); }
    this.rootP.set(...A.p).lerp(v0.set(...B.p), t);
  }
  scaleTo(A, k) { if (k === 1) return; this.rootP.sub(v0.set(...A.p)).multiplyScalar(k).add(v0); for (const b of this.bones) { qa.set(...(A.q[b.name] ?? [0, 0, 0, 1])); b.quaternion.copy(qa.slerp(b.quaternion, k)); } }
  toward(D, k) { for (const b of this.bones) { const q = D.q[b.name]; qb.set(...(q ?? [0, 0, 0, 1])); if (k >= 1) b.quaternion.copy(qb); else b.quaternion.slerp(qb, k); } this.rootP.lerp(v0.set(...D.p), k); }
  // Lower the hips by d while the feet stay where they are: hip, knee and ankle bend together.
  dip(d) { if (d < 1e-3) return; this.rootP.y -= d; for (const s of ['.L', '.R']) { const kn = this.byName['lowerleg01' + s], up = this.byName['upperleg01' + s], ft = this.byName['foot' + s], i = this.bones.indexOf(up), j = this.bones.indexOf(kn), l = Math.abs(this.heads[i].y - this.heads[j].y), had = 2 * Math.acos(Math.min(1, Math.abs(kn.quaternion.w))), a = Math.min(.6, Math.sqrt(had * had / 4 + d / l) - had / 2) * 180 / Math.PI; this.add('upperleg01' + s, -a, 0, 0); this.add('lowerleg01' + s, 2 * a, 0, 0); if (ft) this.add('foot' + s, -a, 0, 0); } }
  add(name, x, y, z) { const b = this.byName[name]; if (b && (x || y || z)) b.quaternion.multiply(qa.setFromEuler(e0.set(x * D, y * D, z * D))); }
  pre(name, x, y, z) { const b = this.byName[name]; if (b && (x || y || z)) b.quaternion.premultiply(qa.setFromEuler(e0.set(x * D, y * D, z * D))); }
  // Shoulder rhythm: a raised arm also lifts the collarbone and shoulder, so the skin does not cave in.
  // The upper arm keeps its direction. Skipped while editing a pose, so saved poses stay as authored.
  settle() {
    for (const [s, q] of [['.L', 1], ['.R', -1]]) {
      const c = this.byName['clavicle' + s], sh = this.byName['shoulder01' + s], up = this.byName['upperarm01' + s], i = this.bones.indexOf(up), j = this.bones.indexOf(this.byName['lowerarm01' + s]);
      const rest = v0.copy(this.H[j]).sub(this.H[i]).normalize(), R = sh.quaternion.clone().multiply(up.quaternion), dir = rest.clone().applyQuaternion(R).applyQuaternion(c.quaternion);
      const e = Math.min(1, Math.max(0, (dir.y - rest.y) / 1.6)), lift = e * e * (3 - 2 * e); if (lift < 1e-3) continue;
      const have = 2 * Math.asin(c.quaternion.z) * q, more = Math.max(0, .5 * lift - Math.max(0, have));
      qa.setFromAxisAngle(new THREE.Vector3(0, 0, 1), more * q); c.quaternion.multiply(qa); R.premultiply(qa.invert());
      const swing = new THREE.Quaternion().setFromUnitVectors(rest, rest.clone().applyQuaternion(R)); sh.quaternion.identity().slerp(swing, .42 * lift); up.quaternion.copy(sh.quaternion).invert().multiply(R);
    }
  }
  // A twist belongs to the whole length of a limb, not to one joint: hand it over along the bones.
  untwist() {
    const part = (from, to, end, k, up) => { const b = this.byName[from], c = this.byName[to], i = this.bones.indexOf(b), e = this.bones.indexOf(this.byName[end]), a = v0.copy(this.H[e]).sub(this.H[up ? this.bones.indexOf(this.byName[up]) : i]).normalize(), q = b.quaternion, d = q.x * a.x + q.y * a.y + q.z * a.z, l = Math.hypot(d, q.w); if (l < 1e-5) return; let t = 2 * Math.atan2(d, q.w); if (t > Math.PI) t -= 2 * Math.PI; if (t < -Math.PI) t += 2 * Math.PI; if (Math.abs(t) < .01) return; qa.setFromAxisAngle(a, t * k);
      if (up) { c.quaternion.multiply(qa); q.premultiply(qa.invert()); } else { c.quaternion.premultiply(qa); q.multiply(qa.invert()); } };
    for (const s of ['.L', '.R']) { part('upperarm01' + s, 'upperarm02' + s, 'lowerarm01' + s, .55); part('upperleg01' + s, 'upperleg02' + s, 'lowerleg01' + s, .5); part('wrist' + s, 'lowerarm02' + s, 'wrist' + s, .6, 'lowerarm01' + s); }
  }
  // Final body for this frame: natural joints, contact, then keep the shape inside the picture.
  finish(E, edit, other) {
    const R = this.rig; if (!edit) { this.settle(); this.untwist(); } R.fk(this.H); if (edit || !E['anat.touch']) { this.shove = null; return; }
    const J = this.limb ??= ['upperarm01', 'lowerarm01', 'upperleg01', 'lowerleg01'].flatMap(n => [this.byName[n + '.L'], this.byName[n + '.R']]), was = J.map(b => b.quaternion.clone()); this.was = was; this.near(other); R.solve(this.H, this.pal, this.rel);
  }
  // When a hand slips past the other side of something, the way out flips. Turn towards it at a human pace instead of jumping.
  calm(dt, t) {
    const J = this.limb, was = this.was, R = this.rig; if (!J || !was) return void (this.shove = null); this.was = null; const run = this.shove && dt > 0 && Math.abs(t - this.shoveT) < .15; let slow = false; const now = J.map((b, i) => { const q = b.quaternion.clone().multiply(was[i].clone().invert()); if (run && was[i].angleTo(this.wasQ[i]) < 12 * dt + .05) { const p = this.shove[i], a = p.angleTo(q), m = 9 * dt; if (a > m) { q.copy(p.clone().slerp(q, m / a)); b.quaternion.copy(q).multiply(was[i]); slow = true; } } return q; }); if (slow) R.fk(this.H); this.shove = now; this.shoveT = t; this.wasQ = was;
  }
  near(other) { this.pal = null; if (!other) return; const a = this.group, b = other.group; a.updateMatrix(); b.updateMatrix(); if (Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z) > 14 * (a.scale.x * this.reach() + b.scale.x * other.reach())) return; const q = b.quaternion.clone().invert(), t = a.position.clone().sub(b.position).applyQuaternion(q).divideScalar(b.scale.x), r = q.multiply(a.quaternion); this.pal = other.rig; this.rel = { q: r.toArray(), t: t.toArray(), s: a.scale.x / b.scale.x }; }
  reach() { return .5 * (this.size.arms / this.size0.arms + this.size.girth / this.size0.girth); }
  place(E) {
    const R = this.rig, g = this.group, z = this.size, o = this.size0; if (R.plain) { R.fit = 1; return; }
    if (E['anat.fit']) { const k = R.fit = 1 / Math.max(1, z.height / o.height / 1.12, z.girth / o.girth / 2.1, z.arms / o.arms / 1.3); g.scale.multiplyScalar(k); if (!E['void.floor'] && !E['chair.on']) g.position.y += (o.height - z.height * k) * .5 * E['man.scale']; } else R.fit = 1;
    // the front of the body keeps touching the membrane no matter how thick or thin it is
    if (E['mem.on']) { R.fk(this.H); R.fk(this.heads, R.base); g.position.z += (R.front(R.def, R.base, g.quaternion) - R.front(R.cur, R, g.quaternion) * R.fit) * E['man.scale']; }
  }
  finger(side, i, amt) { if (!amt) return; v0.set(...this.h.flex[i + side]); for (let j = 1; j <= 3; j++) this.byName[`finger${i}-${j}${side}`].quaternion.multiply(qa.setFromAxisAngle(v0, amt * (i === 1 ? .6 : 1.45) * [0, .75, 1, .7][j])); }
  curl(side, amt, spread) {
    for (let i = 1; i <= 5; i++) { v0.set(...this.h.flex[i + side]); if (amt) for (let j = 1; j <= 3; j++) this.byName[`finger${i}-${j}${side}`].quaternion.multiply(qa.setFromAxisAngle(v0, amt * (i === 1 ? .6 : 1.45) * [0, .75, 1, .7][j])); }
    if (spread) { const q = side === '.L' ? 1 : -1; for (const [i, t] of [[2, 6], [4, -6], [5, -13]]) this.pre(`finger${i}-1${side}`, 0, 0, -q * t * spread); }
  }
  snapshot() { const q = {}; for (const b of this.bones) if (Math.abs(b.quaternion.w) < .99999) q[b.name] = b.quaternion.toArray().map(n => +n.toFixed(4)); return { q, p: this.rootP.toArray().map(n => +n.toFixed(3)) }; }
}

export class Chairs {
  constructor(bin) {
    const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(bin.get('pos'), 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(bin.get('hi')), 1)); g.computeVertexNormals();
    this.max = 60; this.group = new THREE.Group();
    this.mat = new THREE.MeshPhysicalMaterial({ emissiveIntensity: 0, clearcoat: .25, clearcoatRoughness: .3 });
    this.mesh = new THREE.InstancedMesh(g, this.mat, this.max); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.dm = depthOut(new THREE.MeshBasicMaterial()); this.mesh.userData.depth = this.dm;
    this.hull = new THREE.InstancedMesh(g, hull('#000', .12), this.max); this.hull.instanceMatrix = this.mesh.instanceMatrix; this.hull.frustumCulled = false; this.hull.userData.noDepth = true; this.group.add(this.mesh, this.hull);
  }
  update(E, t, beatPhase, beat) {
    const n = E['chair.layout'] === 'single' ? 1 : Math.round(E['chair.count']), s = E['chair.spacing'], M = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1).multiplyScalar(E['chair.scale']), rnd = i => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); }, k = E['chair.scale'];
    const cols = Math.ceil(Math.sqrt(n));
    for (let i = 0; i < n; i++) {
      let rx = 0, ry = 0, rz = 0; p.set(0, 0, 0); const u = n > 1 ? i / n : 0;
      switch (E['chair.layout']) { case 'tower': p.y = i * 8.7 * s * k; break; case 'row': p.x = (i - (n - 1) / 2) * 7.2 * s * k; break; case 'grid': p.x = (i % cols - (cols - 1) / 2) * 7.2 * s * k; p.z = -Math.floor(i / cols) * 7.2 * s * k; break; case 'circle': { const R = Math.max(6, n * 1.25) * s * k; p.set(Math.sin(u * 6.283) * R, 0, Math.cos(u * 6.283) * R); ry = u * 360 + 180; break; } case 'spiral': { const a = i * .75, R = 8 * s * k; p.set(Math.sin(a) * R, i * 1.7 * s * k, Math.cos(a) * R); ry = a * 57.3 + 180; break; } case 'scatter': p.set((rnd(i) - .5) * 26 * s, rnd(i + 99) * 20 * s, (rnd(i + 55) - .7) * 20 * s); rx = rnd(i + 7) * 360 + t * 12 * (rnd(i + 2) - .5); ry = rnd(i + 8) * 360 + t * 16 * (rnd(i + 3) - .5); rz = rnd(i + 9) * 360; }
      const hop = E['chair.hop'] * Math.max(0, Math.sin(Math.PI * beatPhase)) * ((i + beat) % 2 ? 1 : .45) * 1.2; p.y += hop; const w = E['chair.wobble'] * Math.sin(t * 3 + i * 1.3) * 14;
      q.setFromEuler(new THREE.Euler((E['chair.pitch'] + rx) * D, (E['chair.yaw'] + ry + E['chair.spin'] * t * 60) * D, (E['chair.roll'] + rz + w) * D, 'YXZ')); p.x += E['chair.x']; p.y += E['chair.y']; p.z += E['chair.z'];
      this.mesh.setMatrixAt(i, M.compose(p, q, S));
    }
    this.mesh.count = this.hull.count = n; this.mesh.instanceMatrix.needsUpdate = true;
    const m = this.mat; m.color.set(E['chair.color']); m.emissive.set(E['chair.color']); m.emissiveIntensity = E['chair.glow']; m.roughness = E['chair.roughness']; m.metalness = E['chair.metal']; this.dm.color.set(E['chair.color']); this.hull.visible = E['chair.outline']; this.hull.material.color.set(E['chair.outlineColor']); this.hull.material.userData.u.uW.value = E['chair.outlineWidth'] * .13;
    this.mesh.userData.noDepth = !E['chair.press'];
  }
}
