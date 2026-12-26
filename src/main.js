import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { PARAMS, PRESETS, CHAR, second, defaults, LOOP_NAMES } from './schema.js';
import { loadBin, Mannequin, Chairs } from './model.js';
import { Stage } from './stage.js';
import { Audio, ZERO, demoSong } from './audio.js';
import { LyricView, parseLyrics, useFont, addFont, searchLyrics } from './lyrics.js';
import { Motion } from './motion.js';
import { resolve, capture } from './director.js';
import { Recorder, offline, download, stamp } from './export.js';
import { buildUI } from './ui.js';
import { compose, sample, Skeleton } from './dance.js';

const $ = id => document.getElementById(id), KEY = 'membranahumanus.v1', clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const S = defaults(); try { const j = JSON.parse(localStorage.getItem(KEY)); if (j) Object.assign(S, j); } catch { /* storage blocked or broken: start fresh */ }
let saveT; const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage full or blocked */ } }, 400); };
let toastT; const toast = (m, ms = 3600) => { const t = $('toast'); t.textContent = m; t.classList.add('up'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('up'), ms); };

const app = window.app = { S, toast, save, clock: 0, hist: [], editPose: false, live: 0, seeMem: false, mode: 'start', last: { ...ZERO }, lines: [], recorder: new Recorder(), exporting: null, who: 1 };
const ck = app.ck = k => app.who === 2 && CHAR.has(k) ? 'b:' + k : k; // key of the character being edited
const audio = app.audio = new Audio(), lyrics = app.lyrics = new LyricView(); audio.vdur = S['dir.len'];
let ui = null;

// ---- state ----
app.set = (k, v, from) => {
  S[k] = v; if (k === 'man.body') loadBody(1, v); if (k === 'b:man.body') loadBody(2, v); if (k === 'duo.on') { if (v) { loadBody(2, S['b:man.body']); if (S['man.x'] === 0) app.set('man.x', -2.7); if (S['cam.zoom'] === 1) app.set('cam.zoom', .82); } else { app.setWho(1); if (S['man.x'] === -2.7) app.set('man.x', 0); if (S['cam.zoom'] === .82) app.set('cam.zoom', 1); } } if (k === 'aud.volume') audio.volume(v); if (k === 'aud.loop') audio.setLoop(v); if (k === 'dir.len') audio.vdur = v; if (k === 'lyr.font') useFont(v).catch(() => toast(`Could not load ${v}. Check your connection.`));
  if (from !== 'input') ui?.sync(k); save();
};
app.snap = () => { app.hist.push(structuredClone(S)); if (app.hist.length > 30) app.hist.shift(); };
app.undo = () => { const h = app.hist.pop(); if (!h) return toast('Nothing to undo.'); app.replace(h); };
app.replace = o => { for (const k in S) delete S[k]; Object.assign(S, defaults(), o); loadBody(1, S['man.body']); if (S['duo.on']) loadBody(2, S['b:man.body']); else app.setWho(1); audio.volume(S['aud.volume']); audio.setLoop(S['aud.loop']); audio.vdur = S['dir.len']; if (S['lyr.fontUrl']) addFont(S['lyr.fontUrl']).catch(() => 0); useFont(S['lyr.font']).catch(() => 0); ui?.syncAll(); save(); };
const KEEP = /^(move\.when|gfx\.|aud\.|title\.text|title\.on|lyr\.)/;
app.preset = (name, v = PRESETS[name]) => { app.snap(); const d = defaults(), n = {}; for (const k in S) n[k] = KEEP.test(k) || ['steps', 'poses', 'loops', 'keys', 'fonts', 'dir.on', 'dir.len', 'routes', 'marks', 'again', 'dance.seed'].includes(k) || k.startsWith('dance.') ? S[k] : d[k]; app.replace({ ...n, ...structuredClone(v) }); };
app.random = tab => { app.snap(); for (const k in PARAMS) { const p = PARAMS[k]; const n = k.replace('b:', ''); if (tab ? p.tab !== tab || k !== ck(n) : KEEP.test(k) || /^(title|post|cam|chair\.(x|y|z|pitch|roll)|man\.(x|y|yaw|roll|pitch|scale|wireframe)|mem\.(height|width|y|z)|m\.|void\.fog|torso|head|hand|fing|duo)/.test(n)) continue; if (p.log) S[k] = tab && !/\.all\./.test(k) ? +(2 ** ((Math.random() + Math.random() - 1) * 1.1)).toFixed(3) : 1; else if (p.t === 'range') { const sp = (p.b - p.a) * (tab ? .35 : .22); S[k] = +clamp(p.d + (Math.random() + Math.random() - 1) * sp, p.a, p.b).toFixed(3); } else if (p.t === 'color') S[k] = '#' + new THREE.Color().setHSL(Math.random(), .45 + Math.random() * .55, .12 + Math.random() * .6).getHexString(); else if (p.t === 'select' && !/quality|aspect|body|place/i.test(k + p.l)) { const o = Array.isArray(p.opts) ? p.opts : Object.keys(p.opts); S[k] = o[Math.floor(Math.random() * o.length)]; } } if (!tab) for (const k of ['loop.name', 'b:loop.name']) S[k] = LOOP_NAMES[1 + Math.floor(Math.random() * (LOOP_NAMES.length - 1))]; ui.syncAll(); save(); };
app.resetTab = tab => { app.snap(); const d = defaults(); for (const k in PARAMS) if (PARAMS[k].tab === tab && k === ck(k.replace('b:', ''))) S[k] = d[k]; if (tab === 'Look') loadBody(app.who, S[ck('man.body')]); if (tab === 'Adjust') S[ck('bones')] = {}; if (tab === 'React') S.routes = d.routes; if (tab === 'Moves') S[ck('loop.name')] = d[ck('loop.name')]; ui.syncAll(); save(); };

// ---- scene ----
let stage, man, man2, chairs, motion, motion2; const bins = {}, bodies = {};
async function loadBody(slot, n) {
  const id = slot + n; if ((slot === 1 ? man : man2)?.id === id) return;
  if (!bodies[id]) { if (man) toast('Loading the body'); try { bins[n] ??= loadBin(`/models/${n}.bin`, progress); const b = await bins[n]; bodies[id] ??= Object.assign(new Mannequin(b), { id }); } catch (e) { console.error(e); delete bins[n]; toast('The body could not load. Check your connection and pick it again.'); return; } }
  if (S[slot === 1 ? 'man.body' : 'b:man.body'] !== n) return; const old = slot === 1 ? man : man2, m = bodies[id]; if (old) stage.scene.remove(old.group); stage.scene.add(m.group); m.setLod(stage.Q?.lod ?? 'hi'); if (slot === 1) man = m; else man2 = m; app.man = app.who === 2 && man2 ? man2 : man; stage.scene.traverse(o => { if (o.material?.isMeshStandardMaterial) o.material.needsUpdate = true; });
}
app.setWho = w => { if (app.who === w) return; if (app.editPose) app.selectJoint(null); app.who = w; app.man = w === 2 && man2 ? man2 : man; ui?.syncAll(); };
let got = 0; const progress = n => { got += n; const b = $('loadbar'); if (b) b.value = Math.min(1, got / 4.5e6); };

// Quality: "auto" measures real frame time and moves one step at a time.
const TIERS = ['low', 'medium', 'hd']; let tier = 1, ft = 0, fn = 0; app.quality = () => S['gfx.q'] === 'auto' ? TIERS[tier] : S['gfx.q'];
function adapt(ms) { if (S['gfx.q'] !== 'auto' || app.exporting) return; ft += ms; if (++fn < 40) return; const a = ft / fn; ft = fn = 0; if (a > 34 && tier > 0) { tier--; adapt.cap = tier; } else if (a < 17.5 && tier < (adapt.cap ?? 2)) tier++; }
const ratio = () => { const a = S['gfx.aspect']; if (a === 'fill') { const r = $('stage').getBoundingClientRect(); return r.width / Math.max(1, r.height); } const [x, y] = a.split(':'); return x / y; };
function layout() { if (app.exporting) return; const r = $('stage').getBoundingClientRect(), a = ratio(); let w = r.width, h = w / a; if (h > r.height) { h = r.height; w = h * a; } const q = app.quality(), k = Math.min({ low: .75, medium: 1.25, hd: 2, ultra: 3 }[q], q === 'low' ? .75 : devicePixelRatio || 1), v = $('view'); v.style.width = w + 'px'; v.style.height = h + 'px'; stage.setSize(w * k, h * k, q); man?.setLod(stage.Q.lod); man2?.setLod(stage.Q.lod); }

// Two torsos may lean on each other but never share the same space.
const pa = new THREE.Vector3(), pb = new THREE.Vector3(), dv = new THREE.Vector3(), tmp = [0, 0, 0];
function apart(a, b) { const at = (m, s, t, o) => { m.rig.center(s, t, tmp); return o.set(...tmp).multiplyScalar(m.group.scale.x).applyQuaternion(m.group.quaternion).add(m.group.position); }; let best = 0, bx = 1, bz = 0; for (const s of [0, 2, 3, 4]) for (const u of [0, 2, 3, 4]) { at(a, s, .5, pa); at(b, u, .5, pb); dv.copy(pa).sub(pb); const r = .8 * (a.rig.mean(a.rig.cur, s, .5) * a.group.scale.x + b.rig.mean(b.rig.cur, u, .5) * b.group.scale.x), h = Math.hypot(dv.x, dv.z), need = Math.sqrt(Math.max(0, r * r - dv.y * dv.y)) - h; if (need > best) { best = need; bx = h > .05 ? dv.x / h : a.group.position.x < b.group.position.x ? -1 : 1; bz = h > .05 ? dv.z / h : 0; } } if (best > 0) for (const [m, k] of [[a, .5], [b, -.5]]) { m.group.position.x += bx * best * k; m.group.position.z += bz * best * k; } }

// Body and Pose work in their own view: a full body, a camera of its own and no membrane in the way. The real shot stays untouched.
app.work = { 'cam.yaw': 0, 'cam.pitch': 3, 'cam.roll': 0, 'cam.distance': 46, 'cam.zoom': 1, 'cam.fov': 28, 'cam.x': 0, 'cam.y': 9.4, 'cam.z': 0 };
app.running = () => !!(audio.playing || audio.mic || app.exporting);
app.working = () => (app.mode === 'dance' && !app.exporting || (app.mode === 'body' || app.mode === 'pose') && !app.running()) && !document.body.classList.contains('bare');
app.editing = () => app.editPose && (app.force || !app.running());
// ---- dance: record up to five positions of both characters, then let the dance maker connect them ----
const PLACE = { x: 'man.x', y: 'man.y', z: 'man.push', yaw: 'man.yaw', pitch: 'man.pitch', roll: 'man.roll' }, LIMB = ['head.x', 'head.y', 'head.z', 'torso.x', 'torso.y', 'torso.z', 'hand.left', 'hand.right', 'hand.spread', ...['L', 'R'].flatMap(q => [1, 2, 3, 4, 5].map(i => `fing.${q}.${i}`))]; app.LIMB = LIMB;
app.slot = -1; app.plan = null; let planOf = [];
app.dance = () => {
  if (!S.marks.length || !man) return app.plan = null; const two = !!(S['duo.on'] && man2), of = [S.marks, two, man, two ? man2 : null, audio.an, audio.dur, app.lines, S['loop.bpm'], S['dance.style'], S['dance.duo'], S['dance.energy'], S['dance.variety'], S['dance.words'], S['dance.every'], S['dance.travel'], S['dance.seed'], S.again]; if (app.plan && of.every((v, i) => v === planOf[i])) return app.plan; planOf = of;
  const sk = m => new Skeleton(m.h, m.heads); app.plan = compose({ marks: S.marks, neutral: motion.base.neutral, sk: sk(man), sk2: two ? sk(man2) : null, song: audio.buf ? audio.an : null, dur: audio.dur, bpm: S['loop.bpm'], lines: app.lines, two, style: S['dance.style'], energy: S['dance.energy'], variety: S['dance.variety'], duo: S['dance.duo'], words: S['dance.words'], every: +S['dance.every'] || 0, seed: S['dance.seed'], again: S.again, travel: S['dance.travel'] }); app.names = man.bones.map(b => b.name).filter(n => !/^(jaw|eye)/.test(n)); ui?.dance?.(); return app.plan;
};
const danceAt = (who, t) => { const P = app.dance(); if (!P) return null; const D = sample(P, who === 1 ? 'a' : 'b', t, { overlap: S['dance.overlap'], hold: S['dance.hold'], groove: S['dance.groove'] }, app.names); if (!D) return null; D.go = D.side; if (D.near && man2) { const d = P.a.length && P.b.length ? S.marks[0].b?.x - S.marks[0].a.x : 1; D.go += D.near * .5 * (who === 1 ? 1 : -1) * Math.sign(d || 1); } return D; };
app.record1 = (i = S.marks.length) => {
  if (i > 4) return toast('Five positions is the most. Pick one to change it, or delete one.'); if (audio.playing) app.play(); app.snap(); const w = app.who, m = {}, keep = { ...app.work }, sel1 = sel; app.selectJoint(null);
  for (const n of S['duo.on'] && man2 ? [1, 2] : [1]) { app.who = n; app.man = n === 2 ? man2 : man; const q = app.capturePose(); for (const b in q.q) if (/^(jaw|eye)/.test(b)) delete q.q[b]; for (const k in PLACE) q[k] = S[ck(PLACE[k])]; m[n === 1 ? 'a' : 'b'] = q; } app.who = w; app.man = w === 2 && man2 ? man2 : man;
  Object.assign(app.work, { 'cam.yaw': 0, 'cam.pitch': 3, 'cam.x': 0, 'cam.y': 10, 'cam.z': 0, 'cam.zoom': 1 }); app.capturePose(); const v = $('view'), c = document.createElement('canvas'), h = v.height * .86, wd = Math.min(v.width, h * .8); c.width = 96; c.height = 120; c.getContext('2d').drawImage(v, (v.width - wd) / 2, v.height * .07, wd, h, 0, 0, 96, 120); m.img = c.toDataURL('image/jpeg', .8); Object.assign(app.work, keep);
  const L = [...S.marks]; L[i] = m; S.marks = L; app.slot = i === L.length - 1 && i < 4 ? -1 : i; if (sel1) app.selectJoint(sel1); ui.slots(); save(); return true;
};
app.showMark = i => { const m = S.marks[i]; if (!m) return; if (audio.playing) app.play(); app.snap(); S.scratch = { a: m.a, b: m.b ?? S.scratch.b }; for (const [p, q, n] of [['', m.a, 'a'], ['b:', m.b, 'b']]) { if (!q) continue; S[p + 'bones'] = {}; for (const k of LIMB) S[p + k] = 0; S[p + 'pose.base'] = '#' + n; for (const k in PLACE) S[p + PLACE[k]] = q[k]; } if (m.b && !S['duo.on']) app.set('duo.on', true); app.slot = i; ui.syncAll(); save(); };
app.dropMark = i => { app.snap(); S.marks = S.marks.filter((_, j) => j !== i); app.slot = -1; if (!S.marks.length) for (const p of ['', 'b:']) if (S[p + 'loop.name'] === 'my dance') S[p + 'loop.name'] = 'still'; ui.syncAll(); save(); };
app.scratch = () => { if (audio.playing) app.play(); app.snap(); S.marks = []; S.again = {}; app.slot = -1; for (const p of ['', 'b:']) { S[p + 'bones'] = {}; for (const k of LIMB) S[p + k] = 0; S[p + 'pose.base'] = 'neutral'; S[p + 'loop.name'] = 'still'; for (const k in PLACE) S[p + PLACE[k]] = 0; } if (S['duo.on']) { S['man.x'] = -3.4; S['b:man.x'] = 3.4; } ui.syncAll(); save(); toast('Clean start. Pose the body, then record the position.'); };
app.makeDance = (seed = S['dance.seed']) => { if (!S.marks.length) return toast('Record at least one position first.'); app.snap(); if (seed !== S['dance.seed']) S.again = {}; S['dance.seed'] = seed; S['loop.name'] = S['b:loop.name'] = 'my dance'; if (S['move.when'] === 'never') S['move.when'] = 'music'; ui.syncAll(); save(); app.dance(); if (!audio.playing) app.play(); };

// One frame at time t. Preview and export share this function.
function frame(t, dt, clock) {
  const au = audio.features(t, dt, S, clock), run = app.running(), E = app.E = resolve({ ...S, 'dir.on': S['dir.on'] && run }, t, au); app.last = au;
  // The body holds its pose until something plays. It eases in and out of motion, never jumps.
  const want = S['move.when'] === 'never' ? 0 : run || S['move.when'] === 'always' ? 1 : 0, ed = app.editing(), ease = (v, to) => app.exporting ? to : v + clamp(to - v, -dt * 2.5, dt * 2.5); app.live = ed ? 0 : ease(app.live, want); app.roll = ease(app.roll ?? 0, run ? 1 : 0);
  if (app.live < 1) { const f = app.live * app.live * (3 - 2 * app.live); for (const p of ['', 'b:']) for (const k of ['loop.strength', 'move.breathe', 'move.struggle', 'move.tremble', 'move.push', 'move.sway', 'eye.blink', 'eye.dart']) E[p + k] *= f; } E['cam.moveAmount'] *= app.roll; if (E['cam.move'] === 'auto cut' && !run) E['cam.move'] = 'still';
  if (app.working()) { Object.assign(E, app.work); E['mem.on'] = E['mem.on'] && app.seeMem; E['title.on'] = E['lyr.on'] = false; E['void.fog'] = 0; if (E['duo.on']) E['cam.distance'] *= 1.15; if (app.mode === 'pose' || app.mode === 'dance') { const low = innerWidth < 760; E['cam.distance'] *= low ? 1.22 : 1.1; E['cam.y'] -= low ? 3 : 1.4; } } // leave room for the recorded positions
  const mt = ed ? 0 : clock; chairs.group.visible = E['chair.on'];
  const body = (m, mo, X, on, still) => { m.group.visible = on; if (!on) return; m.look(X); const w = m === man ? 1 : 2, D = !still && X['loop.name'] === 'my dance' && S['loop.strength'] > 0 && app.live > 0 ? danceAt(w, run && !audio.mic ? t : clock % audio.dur) : null; mo.apply(m, { ...X, 'loop.name': still ? 'still' : X['loop.name'] }, X, dt, mt, au, D, k => S[w === 2 ? 'b:' + k : k]); };
  body(man, motion, E, E['man.on'], ed && app.who === 1); if (man2) body(man2, motion2, second(E), E['duo.on'], ed && app.who === 2);
  const one = E['man.on'], two = man2 && E['duo.on'], X2 = two ? second(E) : null; // bodies push off each other, then the skin meets
  if (one) man.rig.fk(man.H); if (two) man2.rig.fk(man2.H); if (one && two && !ed && E['anat.touch']) apart(man, man2);
  if (one) man.finish(E, ed && app.who === 1, two ? man2 : null); if (two) man2.finish(X2, ed && app.who === 2, one ? man : null); if (one && two && !ed && E['anat.touch']) for (let i = 0; i < 2; i++) for (const [a, b] of [[man, man2], [man2, man]]) { a.near(b); if (a.pal) a.rig.solve(a.H, a.pal, a.rel); } if (one) man.calm(dt, clock); if (two) man2.calm(dt, clock); if (one) { man.near(two ? man2 : null); man.rig.upload(E, man.pal, man.rel); } if (two) { man2.near(one ? man : null); man2.rig.upload(X2, man2.pal, man2.rel); }
  if (E['chair.on']) chairs.update(E, clock, au.phase, au.beatN); const d = lyrics.draw(E, t, au, stage.w, stage.h); stage.render(E, dt, clock, au, d.over, d.mem, ed && !app.force ? helpers : null);
}
let prev = 0;
function tick(now) {
  requestAnimationFrame(tick); if (app.exporting || document.hidden || !man) { prev = now; return; }
  const ms = now - prev, dt = clamp(ms / 1000, .001, .05); prev = now; adapt(ms); layout(); const t = audio.time(); if (audio.playing) { app.clock = app.clock0 + t; } else app.clock += dt; dots.material.size = (app.section === 'hands' ? 10 : 15) * Math.min(2, devicePixelRatio || 1); if (app.editing()) placeDots();
  frame(t, dt, app.clock); ui.tick(t, app.last);
}

// ---- pose editing: click a joint, turn it with the gizmo ----
const helpers = new THREE.Scene(), JOINTS = ['head', 'neck02', 'spine01', 'spine03', 'spine05', 'jaw', ...['.L', '.R'].flatMap(s => ['clavicle', 'upperarm01', 'lowerarm01', 'wrist', 'upperleg01', 'lowerleg01', 'foot', 'finger1-1', 'finger2-1', 'finger3-1', 'finger4-1', 'finger5-1', 'finger1-2', 'finger2-2', 'finger3-2', 'finger4-2', 'finger5-2'].map(b => b + s))];
app.joints = JOINTS; const dots = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(JOINTS.length * 3), 3)).setAttribute('color', new THREE.BufferAttribute(new Float32Array(JOINTS.length * 3), 3)), new THREE.PointsMaterial({ size: 15, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true, alphaTest: .05, map: (() => { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 64; g.beginPath(); g.arc(32, 32, 26, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 9; g.strokeStyle = '#0a0a0a'; g.stroke(); return new THREE.CanvasTexture(c); })() })); dots.frustumCulled = false; helpers.add(dots); const proxy = new THREE.Object3D(); helpers.add(proxy); let tc, sel = null, grab = null; const v = new THREE.Vector3(), Q = () => new THREE.Quaternion(), DEG = Math.PI / 180;
const shown = n => app.section === 'hands' ? /^(finger|wrist)/.test(n) : app.section === 'joints' ? !/^finger/.test(n) : !/^(finger|jaw|clavicle|neck)/.test(n); app.section = 'presets';
const eul = a => new THREE.Quaternion().setFromEuler(new THREE.Euler(a[0] * DEG, a[1] * DEG, a[2] * DEG));
function placeDots() { const p = dots.geometry.attributes.position, c = dots.geometry.attributes.color; JOINTS.forEach((n, i) => { app.man.byName[n].getWorldPosition(v); if (shown(n)) p.setXYZ(i, v.x, v.y, v.z); else p.setXYZ(i, 0, 1e6, 0); const s = n === sel; c.setXYZ(i, 1, s ? .13 : 1, s ? 0 : 1); if (s) proxy.position.copy(v); }); p.needsUpdate = c.needsUpdate = true; }
app.selectJoint = n => { sel = app.sel = n; if (!n) { tc?.detach(); return; } proxy.quaternion.identity(); tc.attach(proxy); ui.joint(n); };
app.setEdit = on => { app.editPose = on; if (!on) app.selectJoint(null); ui.sync('pose'); };
app.capturePose = () => { const was = app.editPose; app.force = app.editPose = true; frame(audio.time(), .001, app.clock); app.force = false; app.editPose = was; return app.man.snapshot(); };
function gizmo() { tc = new TransformControls(stage.cam, $('view')); tc.setMode('rotate'); tc.setSpace('world'); tc.setSize(.75); helpers.add(tc.getHelper()); tc.addEventListener('dragging-changed', e => { if (e.value) { app.snap(); const b = app.man.byName[sel], e0 = eul(S[ck('bones')][sel] ?? [0, 0, 0]); grab = { P: b.parent.getWorldQuaternion(Q()), L: b.quaternion.clone(), B: b.quaternion.clone().multiply(e0.invert()), R: proxy.quaternion.clone() }; } else { grab = null; proxy.quaternion.identity(); save(); } }); tc.addEventListener('objectChange', () => { if (!grab) return; const d = proxy.quaternion.clone().multiply(grab.R.clone().invert()), L = grab.P.clone().invert().multiply(d).multiply(grab.P).multiply(grab.L), e = new THREE.Euler().setFromQuaternion(grab.B.clone().invert().multiply(L)); S[ck('bones')][sel] = [e.x, e.y, e.z].map(q => +(q / DEG).toFixed(1)); ui.joint(sel); }); }
function near(e, best = 22) { const r = $('view').getBoundingClientRect(); let hit = null; for (const n of JOINTS) { if (!shown(n)) continue; app.man.byName[n].getWorldPosition(v).project(stage.cam); const d = Math.hypot((v.x + 1) / 2 * r.width + r.left - e.clientX, (1 - v.y) / 2 * r.height + r.top - e.clientY); if (d < best) { best = d; hit = n; } } return hit; }

// ---- drag a joint and the limb follows (two-bone inverse kinematics) ----
const PULL = { wrist: ['upperarm01', 'lowerarm01'], foot: ['upperleg01', 'lowerleg01'], lowerarm01: ['upperarm01'], lowerleg01: ['upperleg01'], head: ['neck02'], neck02: ['spine03'], spine01: ['spine04'], spine03: ['spine05'], jaw: ['head'], upperarm01: ['clavicle'], clavicle: ['spine03'], upperleg01: ['root'], spine05: ['root'] };
const jointAt = n => app.man.byName[n].getWorldPosition(new THREE.Vector3());
function turnBone(n, d) { const b = app.man.byName[n], P = b.parent.getWorldQuaternion(Q()), e0 = eul(S[ck('bones')][n] ?? [0, 0, 0]), B = b.quaternion.clone().multiply(e0.invert()), L = P.clone().invert().multiply(d).multiply(P).multiply(b.quaternion), e = new THREE.Euler().setFromQuaternion(B.invert().multiply(L)); S[ck('bones')][n] = [e.x, e.y, e.z].map(q => +(q / DEG).toFixed(2)); b.quaternion.copy(L); app.man.group.updateMatrixWorld(true); }
let pull = null; const ray = new THREE.Raycaster(), plane = new THREE.Plane(), at = new THREE.Vector3();
const aim = e => { const r = $('view').getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), stage.cam); return ray.ray.intersectPlane(plane, at); };
function pullStart(n, e) { const s = n.match(/\.[LR]$/)?.[0] ?? '', k = n.replace(/\.[LR]$/, ''), f = k.match(/^finger(\d)-(\d)$/), chain = f ? f[2] === '1' ? ['wrist' + s] : [`finger${f[1]}-1${s}`] : PULL[k]?.map(b => app.man.byName[b + s] ? b + s : b); if (!chain) return; const p = jointAt(n); plane.setFromNormalAndCoplanarPoint(stage.cam.getWorldDirection(new THREE.Vector3()), p); const h = aim(e); pull = { n, chain, off: h ? p.sub(h) : p.set(0, 0, 0), x: S[ck('man.x')], y: S[ck('man.y')], from: jointAt(n), moved: false }; }
function pullMove(e) {
  if (!aim(e)) return; const T = at.clone().add(pull.off), [up, low] = pull.chain; if (!pull.moved) { app.snap(); pull.moved = true; }
  if (up === 'root') { app.set(ck('man.x'), +clamp(pull.x + T.x - pull.from.x, -10, 10).toFixed(2)); app.set(ck('man.y'), +clamp(pull.y + T.y - pull.from.y, -8, 12).toFixed(2)); return; }
  if (low) { // bend the elbow or knee to the right distance first, keeping the plane it already bends in
    const A = jointAt(up), B = jointAt(low), C = jointAt(pull.n), u = A.clone().sub(B), w = C.clone().sub(B), a = u.length(), b = w.length(), d = clamp(T.distanceTo(A), Math.abs(a - b) + .12 * a, (a + b) * .997), phi = Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1)), now = u.angleTo(w), ax = new THREE.Vector3().crossVectors(u, w);
    if (ax.lengthSq() < 1e-6 * a * b) ax.set(low.startsWith('lowerleg') ? 1 : -1, 0, 0).applyQuaternion(app.man.group.quaternion); turnBone(low, Q().setFromAxisAngle(ax.normalize(), phi - now)); }
  const A = jointAt(up), from = jointAt(pull.n).sub(A).normalize(), to = T.sub(A).normalize(); turnBone(up, Q().setFromUnitVectors(from, to)); S[ck('loop.name')] === 'still' || app.holdPose(); ui.joint(pull.n); save();
}
// Picking or changing a pose means: stay in it. The Motion mode can bring moves back.
app.holdPose = () => { if (S[ck('loop.name')] === 'my dance') return; S[ck('loop.name')] = 'still'; ui?.sync('loop'); };
// Tap the body to choose which part to reshape
const TAP = [['head', 'head', 'head'], ['neck', 'neck01', 'neck02'], ['chest', 'spine01', 'spine02'], ['belly', 'spine03', 'spine04'], ['hips', 'root', 'spine05'], ...['.L', '.R'].flatMap(s => [['shoulder', 'shoulder01', 'upperarm01'], ['upperarm', 'upperarm02', 'lowerarm01'], ['forearm', 'lowerarm02', 'wrist'], ['hand', 'finger3-1', 'finger3-1'], ['thigh', 'upperleg02', 'lowerleg01'], ['calf', 'lowerleg02', 'foot'], ['foot', 'foot', 'foot']].map(([p, a, b]) => [p + s, a + s, b + s]))];
function tapPart(e) { const r = $('view').getBoundingClientRect(); let best = 70, hit = null; for (const [p, a, b] of TAP) { const A = app.man.byName[a], B = app.man.byName[b]; if (!A || !B) continue; jointAt(a).add(jointAt(b)).multiplyScalar(.5).project(stage.cam).toArray(v3); const d = Math.hypot((v3[0] + 1) / 2 * r.width + r.left - e.clientX, (1 - v3[1]) / 2 * r.height + r.top - e.clientY); if (d < best) { best = d; hit = p; } } if (hit) { ui.pickPart(hit); toast(`Shaping: ${ui.partLabel(hit)}`, 1600); } }
const v3 = [0, 0, 0];

// ---- pointer: orbit, pan, zoom ----
function pointers() {
  const c = $('view'), P = new Map(); let moved = 0, d0 = 0; const C = () => app.working() ? app.work : S, cam = (k, x) => { const p = PARAMS[k], y = +clamp(x, p.a, p.b).toFixed(3); if (app.working()) app.work[k] = y; else app.set(k, y); };
  const pan = (dx, dy) => { const k = C()['cam.distance'] * Math.tan(C()['cam.fov'] * DEG / 2) * 2 / C()['cam.zoom'] / c.clientHeight, y = C()['cam.yaw'] * DEG; cam('cam.x', C()['cam.x'] - dx * k * Math.cos(y)); cam('cam.z', C()['cam.z'] + dx * k * Math.sin(y)); cam('cam.y', C()['cam.y'] + dy * k); };
  c.addEventListener('pointerdown', e => { tc.enabled = true; if (!app.editing() || P.size || e.button) return; const n = near(e, e.pointerType === 'touch' ? 30 : 15); if (n) { tc.enabled = false; pullStart(n, e); } }, true);
  c.addEventListener('pointerdown', e => { P.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; try { c.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } if (P.size === 2) { const [a, b] = [...P.values()]; d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  c.addEventListener('pointermove', e => { const p = P.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; moved += Math.abs(dx) + Math.abs(dy); P.set(e.pointerId, [e.clientX, e.clientY]); if (pull) { if (moved > 5) pullMove(e); return; } if (tc.dragging || app.editing() && tc.axis && tc.enabled) return; if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d0) cam('cam.zoom', C()['cam.zoom'] * d / d0); d0 = d; pan(dx / 2, dy / 2); } else if (e.buttons & 6 || e.shiftKey) pan(dx, dy); else { let y = C()['cam.yaw'] - dx * .35; if (y > 180) y -= 360; if (y < -180) y += 360; cam('cam.yaw', y); cam('cam.pitch', C()['cam.pitch'] + dy * .3); } });
  const up = e => { P.delete(e.pointerId); d0 = 0; const was = pull; pull = null; if (e.type !== 'pointerup' || moved > 5) return; if (was) app.selectJoint(was.n); else if (app.editing() && !(tc.axis && tc.enabled)) { const n = near(e); app.selectJoint(n); } else if (app.section === 'shape' && app.working()) tapPart(e); }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('contextmenu', e => e.preventDefault());
  c.addEventListener('wheel', e => { e.preventDefault(); cam('cam.zoom', C()['cam.zoom'] * Math.exp(-e.deltaY * .0012)); }, { passive: false }); c.addEventListener('dblclick', () => !app.editing() && ['cam.yaw', 'cam.pitch', 'cam.roll', 'cam.x', 'cam.y', 'cam.z', 'cam.zoom'].forEach(k => cam(k, app.working() ? { 'cam.y': 9.4, 'cam.pitch': 3 }[k] ?? PARAMS[k].d : PARAMS[k].d)));
}

// ---- playback, songs, lyrics ----
app.play = async () => { if (app.busy) return; if (audio.playing) { if (S['dir.on'] && S.keys.length) { const E = resolve({ ...S, routes: [] }, audio.time(), ZERO); for (const k in S.keys[0].v) S[k] = E[k]; ui.syncAll(); } audio.stop(); } else { app.clock0 = 0; audio.play(); } ui.play(); };
app.seek = t => { audio.seek(t); if (S['dir.on'] && S.keys.length && !audio.playing) { const E = resolve({ ...S, routes: [] }, t, ZERO); for (const k in S.keys[0].v) S[k] = E[k]; ui.syncAll(); } };
app.setLines = (L, note) => { app.lines = L; lyrics.set(L); ui.lyrics(note); };
app.loadSong = async f => { app.busy = true; toast('Listening to the song', 60000); try { await audio.load(f, p => toast(`Listening to the song: ${Math.round(p * 100)}%`, 60000)); app.busy = false; app.setLines([]); ui.song(); const g = audio.an.genre[0][0]; toast(`${audio.meta.title || f.name}: ${Math.round(audio.an.bpm)} BPM, sounds like ${g}.`); app.play(); app.find(true); } catch (e) { toast(e.message, 7000); } app.busy = false; ui.play(); };
app.demo = async () => { app.busy = true; toast('Making the demo song', 60000); try { const d = await demoSong(); audio.meta = { title: 'Never breaks (demo)', artist: 'membranahumanus' }; await audio.use(d.buf); app.setLines(d.lrc.map(x => ({ ...x })), 'Demo lyrics'); ui.song(); toast('Demo song ready.'); app.busy = false; app.play(); } catch (e) { toast(e.message, 7000); } app.busy = false; ui.play(); };
app.find = async (auto, q) => { q ??= { title: audio.meta.title, artist: audio.meta.artist }; if (!q.title) return; ui.results(null); const r = await searchLyrics(q, audio.buf?.duration); ui.results(r); if (auto) { const b = r.find(x => x.synced && (!audio.buf || Math.abs((x.dur ?? 0) - audio.dur) < 6)); if (b) { app.useLyric(b); toast(`Synced lyrics found on ${b.src}.`); } else if (r.length) toast('Lyrics found. Pick a version in the Lyrics tab.'); } };
app.useLyric = r => app.setLines(parseLyrics(r.synced || r.plain, audio.dur, audio.an?.beats), `${r.title} by ${r.artist}, from ${r.src}${r.synced ? '' : '. No timing in this version, so lines are spread over the song. Use tap sync to fix it.'}`);

// ---- recording and export ----
app.record = async () => { const r = app.recorder; if (r.m) { const o = await r.stop(); $('rec').classList.remove('on'); $('rec').textContent = 'Record'; if (o.blob.size < 1000) return toast('The recording was empty. Try again with a longer take.'); download(o.blob, `membranahumanus-${stamp()}.${o.ext}`); toast('Recording saved to your downloads.'); return; } if (!window.MediaRecorder) return toast('This browser cannot record. Use Export instead.'); audio.ac(); r.start($('view'), audio, 60, 24); $('rec').classList.add('on'); $('rec').textContent = 'Stop'; };
app.still = (w, h) => { const c = $('view'); frame(audio.time(), .0001, app.clock); c.toBlob(b => download(b, `membranahumanus-${stamp()}.png`), 'image/png'); };
app.render = async o => {
  const wasPlaying = audio.playing; if (wasPlaying) app.play(); const edited = app.editPose; app.setEdit(false); const st = { cancel: false }; app.exporting = st; audio.exporting = true; audio.sm = {}; const c = $('view'), a = S['gfx.aspect'] === 'fill' ? 9 / 16 : ratio(), e = x => Math.round(x / 2) * 2; let w = o.short, h = o.short; if (a >= 1) w = e(o.short * a); else h = e(o.short / a);
  try { await document.fonts.ready; stage.setSize(w, h, o.q); man.setLod('hi'); man2?.setLod('hi'); stage.mem.fresh = true; for (let i = 24; i > 0; i--) frame(Math.max(0, o.from - i / o.fps), 1 / o.fps, Math.max(0, o.from - i / o.fps)); const r = await offline({ canvas: c, frame: (t, dt) => frame(t, dt, t), audioBuf: audio.buf, from: o.from, to: o.to, fps: o.fps, mbps: o.mbps, format: o.format, onP: o.onP, cancelled: () => st.cancel }); if (r) { download(r.blob, `membranahumanus-${stamp()}.${r.ext}`); toast(r.silent ? 'Video saved without sound: this browser cannot encode audio in this format.' : 'Video saved to your downloads.', 6000); app.lastExport = r.blob; } else toast('Export canceled.'); return r; }
  catch (x) { toast(x.message, 9000); } finally { app.exporting = null; app.setEdit(edited); audio.exporting = false; audio.sm = {}; stage.w = 0; stage.mem.fresh = true; }
};
app.capture = () => capture(S);

// ---- chrome ----
app.bare = on => { document.body.classList.toggle('bare', on); $('show').hidden = !on; ui.stage(); if (on) { app.setEdit(false); wake(); if (!app.hinted) { app.hinted = true; toast('Press H or tap the scene to bring the controls back.'); } } };
let wakeT; const wake = () => { const b = $('show'); b.classList.remove('idle'); clearTimeout(wakeT); wakeT = setTimeout(() => b.classList.add('idle'), 1800); };
function chrome() {
  $('play').onclick = app.play; $('open').onclick = () => $('fsong').click(); $('fsong').onchange = e => { const f = e.target.files[0]; if (f) app.loadSong(f); e.target.value = ''; }; $('hide').onclick = () => app.bare(true); $('show').onclick = () => { app.bare(false); ui.open(app.section, true); }; $('rec').onclick = app.record; $('stage').addEventListener('pointermove', wake); $('stage').addEventListener('pointerdown', wake); $('seek').oninput = e => app.seek(+e.target.value);
  addEventListener('keydown', e => { const typing = e.target.matches('input:not([type=range],[type=checkbox]),textarea,select'); if (e.key === 'Escape' && document.body.classList.contains('bare')) return $('show').click(); if (typing || e.ctrlKey && e.key !== 'z' || e.metaKey && e.key !== 'z' || e.altKey) return; const k = e.key.toLowerCase(); if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); return app.undo(); } if (k === ' ' && !e.target.matches('button,input')) { e.preventDefault(); app.play(); } else if (k === 'h') $(document.body.classList.contains('bare') ? 'show' : 'hide').click(); else if (k === 't') app.set('title.on', !S['title.on']); else if (k === 'k') ui.addKey(); else if (k === 'l') ui.tap(); else if (k === 'r') app.record(); else if (k === 'f') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); });
  addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drop'); }); addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); }); addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drop'); const f = e.dataTransfer.files[0]; if (!f) return; if (/\.(lrc|srt|txt|vtt)$/i.test(f.name)) f.text().then(t => app.setLines(parseLyrics(t, audio.dur, audio.an?.beats), f.name)); else if (/\.json$/i.test(f.name)) f.text().then(t => ui.importJSON(t)); else app.loadSong(f); });
  audio.onend = () => { ui.play(); }; addEventListener('beforeunload', e => { if (app.exporting) e.preventDefault(); });
}

(async () => {
  try {
    stage = app.stage = new Stage($('view')); const [cb, ps] = await Promise.all([loadBin('/models/chair.bin', progress), fetch('/models/poses.json').then(r => { if (!r.ok) throw new Error('Could not load the poses.'); return r.json(); }), loadBody(1, S['man.body'])]);
    if (!man) throw new Error('The body could not load. Reload the page to try again.'); chairs = app.chairs = new Chairs(cb); stage.scene.add(chairs.group); motion = app.motion = new Motion(ps); motion2 = new Motion(ps); if (S['duo.on']) loadBody(2, S['b:man.body']); app.poseNames = Object.keys(ps); app.frame = frame; ui = app.ui = buildUI(app); gizmo(); pointers(); chrome(); audio.volume(S['aud.volume']); audio.setLoop(S['aud.loop']); if (S['lyr.fontUrl']) addFont(S['lyr.fontUrl']).catch(() => 0); useFont(S['lyr.font']).catch(() => 0); await document.fonts.load('800 40px "Anybody Variable"', 'membrana'); layout(); app.clock0 = 0; requestAnimationFrame(t => { prev = t; tick(t); $('load').remove(); app.ready = true; });
  } catch (e) { $('load').innerHTML = '<p></p>'; $('load').firstChild.textContent = e.message; console.error(e); }
  if (!Object.hasOwn(HTMLElement.prototype, 'focusGroup')) { const { polyfill } = await import('@microsoft/focusgroup-polyfill'); polyfill(); }
})();
