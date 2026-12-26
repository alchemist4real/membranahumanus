import { Vector3 } from 'three';
import { LOOPS, AUTO_LOOP } from './schema.js';
const v3 = new Vector3();
const EASE = { linear: x => x, smooth: x => x * x * (3 - 2 * x), elastic: x => x >= 1 ? 1 : 1 - Math.exp(-5.5 * x) * Math.cos(9 * x) * (1 - x), snap: x => 1 - (1 - x) ** 5, stepped: x => Math.floor(x * 4) / 4 + (x >= 1 ? .25 : 0) > 1 ? 1 : Math.min(1, (Math.floor(x * 4) + 1) / 4) };
const n1 = x => Math.sin(x) * .5 + Math.sin(x * 2.17 + 1.3) * .3 + Math.sin(x * 4.31 + 4.1) * .2;
export class Motion {
  constructor(poses) { this.base = poses; this.bt = 0; this.lastBeat = null; }
  pose(S, n) { return S.poses[n] ?? this.base[n] ?? this.base.neutral; }
  steps(S, name, au) { if (name === 'auto by song section') name = AUTO_LOOP[au.section] ?? 'slow press'; if (name === 'my loop') return S.steps.map(s => [s.pose, s.beats]); if (S.loops[name]) return S.loops[name].map(s => [s.pose, s.beats]); return LOOPS[name]; }
  apply(M, S, E, dt, t, au) {
    // loop clock in beats
    const sync = E['loop.sync'] && !au.idle; const cont = sync ? (au.beatN + au.phase) * E['loop.speed'] : null; if (cont !== null) this.bt = cont; else this.bt += dt * E['loop.bpm'] / 60 * E['loop.speed'];
    const L = this.steps(S, S['loop.name'], au), base = this.pose(S, S['pose.base']), k = E['loop.strength'];
    if (L?.length) { const T = L.reduce((a, s) => a + s[1], 0); let b = ((this.bt % T) + T) % T, i = 0; while (b >= L[i][1] && i < L.length - 1) { b -= L[i][1]; i++; } const A = this.pose(S, L[(i + L.length - 1) % L.length][0]), B = this.pose(S, L[i][0]), dur = Math.min(L[i][1], 1.6), f = EASE[E['loop.ease']](Math.min(1, b / dur)); M.blend(A, B, L.length > 1 ? f : 1); if (k !== 1) { M.scaleTo(base, k); } }
    else M.blend(base, base, 0);
    // extra motion
    const br = Math.sin(t * 1.9) * E['move.breathe'], ro = E['move.struggle'], ge = E['move.tremble'], ay = E['move.sway'] * Math.sin(t * .9), N = (i, s = 1) => n1(t * 1.7 * s + i * 17.3) * ro * 9 + (ge ? n1(t * 31 + i * 9.1) * ge * 3.2 : 0);
    M.add('spine03', br * 1.4 + N(1, .8), N(2, .7), ay * 5); M.add('spine01', br * 1.8 + N(3), N(4), ay * 4); M.add('spine05', 0, 0, -ay * 4);
    for (const [s, q] of [['.L', 0], ['.R', 40]]) { M.pre('upperarm01' + s, N(5 + q) * 1.4, N(6 + q) * 1.2, N(7 + q)); M.pre('lowerarm01' + s, N(8 + q) * 1.4, N(9 + q), N(10 + q)); M.pre('wrist' + s, N(11 + q, 1.6) * 1.5, N(12 + q, 1.5), N(13 + q, 1.4)); M.pre('upperleg01' + s, N(14 + q) * .6, 0, N(15 + q) * .4); M.pre('lowerleg01' + s, N(16 + q) * .6, 0, 0); M.add('clavicle' + s, 0, 0, br * (q ? -1.4 : 1.4)); }
    M.add('head', N(20, .9) - br * .8, N(21, .7) * 1.4, N(22, .8) - ay * 5);
    // manual controls
    M.add('spine03', E['torso.x'] * .5, E['torso.y'] * .5, E['torso.z'] * .5); M.add('spine01', E['torso.x'] * .5, E['torso.y'] * .5, E['torso.z'] * .5); M.add('neck02', E['head.x'] * .4, E['head.y'] * .4, E['head.z'] * .4); M.add('head', E['head.x'] * .6, E['head.y'] * .6, E['head.z'] * .6);
    const jit = ro * .12; M.curl('.L', E['hand.left'] + n1(t * 2.6) * jit, E['hand.spread']); M.curl('.R', E['hand.right'] + n1(t * 2.3 + 8) * jit, E['hand.spread']);
    for (const s of ['L', 'R']) for (let i = 1; i <= 5; i++) M.finger('.' + s, i, E[`fing.${s}.${i}`]);
    for (const b in S.bones) M.add(b, ...S.bones[b]);
    // jaw and eyes
    M.add('jaw', E.jaw * 24, E['jaw.x'] * 9, 0); const ga = E['eye.dart'], sac = Math.floor(t * 1.4), rx = (Math.sin(sac * 127.1) * 43758.5 % 1) * ga, ry = (Math.sin(sac * 311.7) * 24634.6 % 1) * ga; for (const s of ['.L', '.R']) M.add('eye' + s, -(E['eye.y'] + ry * .5) * 24, (E['eye.x'] + rx) * 30, 0);
    const bc = E['eye.blink'], per = 5.2 - bc * 3.4, bl = bc > 0 ? Math.max(0, 1 - Math.abs((t % per) - .12) / .11) : 0;
    M.setMorphs(n => { let v = E['m.' + n]; if (n === 'eye_left_close' || n === 'eye_right_close') v = Math.max(v, bl); return v; }, E);
    // placement
    const g = M.group, D = Math.PI / 180, push = Math.sin(this.bt * Math.PI / 2) * E['move.push'] * .45; M.byName.root.position.copy(M.H[M.h.bones.findIndex(b => b.n === 'root')]); g.scale.setScalar(E['man.scale']); g.rotation.set(E['man.pitch'] * D, E['man.yaw'] * D, E['man.roll'] * D, 'YXZ'); g.position.set(E['man.x'], E['man.y'], -E['mem.z'] + E['man.push'] + push).add(v3.set(M.rootP.x, M.rootP.y * M.H[0].y / M.heads[0].y, M.rootP.z)); M.place(E);
  }
}
