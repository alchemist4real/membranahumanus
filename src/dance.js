// Dance maker. One to five recorded positions become a choreography for one or two characters.
//  1 Words     Every recorded position is varied (mirrored, mixed upper and lower body, softened, pushed further, in-betweens).
//  2 Walk      A beam search walks from word to word like a motion graph (Kovar et al. 2002), scoring reachability, contrast,
//              repetition and what the lyrics say at that moment.
//  3 Rhythm    A position is reached exactly on a beat (Kim et al. 2003). Quiet parts move every 4 beats, peaks every beat.
//  4 Structure Phrases of 8 beats. The same lyrics or the same kind of section bring back the same phrase (ChoreoMaster, 2021).
// Everything is a pure function of its input, so preview, seeking and export always show the same dance.
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sm = x => x * x * (3 - 2 * x);
const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const rot = (q, v) => { const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; };
const ID = [0, 0, 0, 1], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], unit = q => { const l = Math.hypot(...q) || 1; return q.map(v => v / l); };
const slerp = (a, b, t) => { let d = dot(a, b), s = 1; if (d < 0) { d = -d; s = -1; } if (d > .9995) return unit(a.map((v, i) => v + (b[i] * s - v) * t)); const o = Math.acos(d), n = Math.sin(o), x = Math.sin((1 - t) * o) / n, y = Math.sin(t * o) / n * s; return [a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y, a[3] * x + b[3] * y]; };
const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(dot(a, b))));
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

// ---- what the words ask for ----
// Word stems, English and Indonesian. Each group asks for a body quality; the search finds the position that shows it best.
const SAY = [
  ['up', 'Reach up', /^(up|high|higher|rise|rising|fly|flying|sky|sun|star|stars|heaven|above|climb|jump|top|lift|naik|tinggi|terbang|langit|bintang|matahari|atas|lompat|melayang)$/],
  ['down', 'Sink down', /^(down|fall|falling|fell|low|lower|drop|drown|drowning|sink|under|below|deep|ground|floor|knees|turun|jatuh|tenggelam|bawah|dalam|lantai|rendah|terjatuh)$/],
  ['close', 'Pull close', /^(love|loved|lover|heart|hold|holding|hug|close|closer|kiss|baby|darling|mine|inside|home|cinta|sayang|hati|peluk|dekat|kasih|cium|jantung|milikku|rindu)$/],
  ['push', 'Push out', /^(you|your|give|take|reach|push|touch|hand|hands|out|away|go|throw|break|through|tear|kamu|kau|engkau|beri|ambil|sentuh|dorong|tangan|tembus|pergi|lepas|robek|lepaskan)$/],
  ['wide', 'Open wide', /^(open|free|freedom|wide|world|everywhere|everybody|wings|all|forever|bebas|buka|luas|dunia|semua|sayap|selamanya|terbuka)$/],
  ['turn', 'Turn around', /^(turn|around|round|spin|circle|back|return|again|putar|berputar|kembali|lagi|balik|keliling)$/],
  ['still', 'Freeze', /^(stop|wait|still|stay|silence|silent|quiet|freeze|never|nothing|sleep|diam|berhenti|tunggu|sunyi|tetap|hening|tidur|tak)$/],
  ['sharp', 'Hit hard', /^(fight|scream|fire|burn|hit|bang|crash|shout|loud|war|crazy|wild|beat|teriak|lawan|api|bakar|pukul|hancur|gila|keras|perang)$/],
  ['head', 'Lower the head', /^(cry|crying|tears|sad|alone|lonely|sorry|pain|lost|broken|dead|die|nangis|menangis|sedih|sendiri|sepi|maaf|sakit|hilang|luka|mati)$/],
];
const WORD = w => { w = w.toLowerCase().replace(/[^\p{L}']/gu, '').replace(/'.*$/, ''); return SAY.find(s => s[2].test(w)); };

// ---- body words ----
const LEG = /^(upperleg|lowerleg|foot|toe|pelvis|root|spine0[45])/, HAND = /^(wrist|finger|metacarpal)/, ARM = /^(clavicle|shoulder|upperarm|lowerarm)/;
const flip = q => { const o = {}; for (const n in q) { const v = q[n], m = n.endsWith('.L') ? n.slice(0, -1) + 'R' : n.endsWith('.R') ? n.slice(0, -1) + 'L' : n; o[m] = [v[0], -v[1], -v[2], v[3]]; } return o; };
const mix = (A, B, f) => { const o = {}; for (const n of new Set([...Object.keys(A), ...Object.keys(B)])) { const t = typeof f === 'function' ? f(n) : f, a = A[n] ?? ID, b = B[n] ?? ID; o[n] = t <= 0 ? a : t >= 1 && t < 1.0001 ? b : slerp(a, b, t); } return o; };
const BIG = [['upperarm01.L', 1], ['upperarm01.R', 1], ['lowerarm01.L', .7], ['lowerarm01.R', .7], ['upperleg01.L', 1], ['upperleg01.R', 1], ['lowerleg01.L', .6], ['lowerleg01.R', .6], ['spine03', .8], ['spine01', .8], ['head', .4]];
export class Skeleton {
  constructor(h, H) { this.b = h.bones; this.H = H; this.at = Object.fromEntries(h.bones.map((b, i) => [b.n, i])); }
  // joint positions of a pose, hips at the origin
  fk(q) { const P = [], R = []; this.b.forEach((b, i) => { const r = q[b.n] ?? ID; if (b.p < 0) { P[i] = [0, 0, 0]; R[i] = r; } else { const a = this.H[i], c = this.H[b.p], d = rot(R[b.p], [a.x - c.x, a.y - c.y, a.z - c.z]); P[i] = d.map((v, k) => v + P[b.p][k]); R[i] = mul(R[b.p], r); } }); return n => P[this.at[n]]; }
  // measurable qualities, each about -1 to 1
  feel(q) {
    const p = this.fk(q), l = p('wrist.L'), r = p('wrist.R'), c = p('spine01'), hd = p('head'), nk = p('neck01'), fl = p('foot.L'), fr = p('foot.R'), hand = [0, 1, 2].map(i => (l[i] + r[i]) / 2), d = v => Math.hypot(v[0] - c[0], v[1] - c[1], v[2] - c[2]);
    const hi = (Math.max(l[1], r[1]) * .6 + Math.min(l[1], r[1]) * .4 - c[1]) / 5, leg = -Math.min(fl[1], fr[1]);
    return { up: hi, down: -hi * .5 + (1 - leg / 8) * 1.5 - (hd[1] - 6) * .08, close: 1 - (d(l) + d(r)) / 8, push: (Math.max(l[2], r[2]) - c[2]) / 5, wide: Math.abs(l[0] - r[0]) / 11 - .4, head: (hd[2] - nk[2]) / 1.5 - (hd[1] - nk[1]) / 2, sharp: d(l) / 7 + d(r) / 7 - .8, turn: 0, still: 0 };
  }
}
const far = (a, b) => { let s = 0; for (const [n, w] of BIG) s += w * angle(a.q[n] ?? ID, b.q[n] ?? ID); return s / 4; };
// Every position the dancer may use. `cost` grows with the distance from what was recorded.
function vocabulary(marks, sk, neutral) {
  const V = [], add = (i, name, q, p, cost, m) => V.push({ i, name, q, p, cost, m, f: sk.feel(q) }), P = (a, k = 1) => [a[0] * k, a[1] * k, a[2] * k], fp = p => [-p[0], p[1], p[2]], n = marks.length;
  marks.forEach((m, i) => { const N = i + 1, F = flip(m.q); add(i, `${N}`, m.q, m.p, 0, 0); add(i, `${N} mirrored`, F, fp(m.p), .12, 1);
    for (const [q, p, s, f] of [[m.q, m.p, '', 0], [F, fp(m.p), ' mirrored', 1]]) { add(i, `${N}${s} softer`, mix(neutral.q, q, .6), P(p, .6), .3, f); add(i, `${N}${s} bigger`, mix(neutral.q, q, x => HAND.test(x) ? 1 : 1.14), P(p, 1.05), .42, f); add(i, `${N}${s} arms`, mix(neutral.q, q, x => LEG.test(x) ? .15 : 1), P(p, .15), .5, f); add(i, `${N}${s} one arm`, mix(q, neutral.q, x => (ARM.test(x) || HAND.test(x)) && x.endsWith('.L') ? .85 : 0), p, .55, f); }
    marks.forEach((o, j) => { if (i === j) return; add(i, `${N} over ${j + 1}`, mix(m.q, o.q, x => LEG.test(x) ? 1 : 0), o.p, .38, 0); add(i, `${N} over ${j + 1} mirrored`, mix(F, flip(o.q), x => LEG.test(x) ? 1 : 0), fp(o.p), .45, 1); if (j > i) add(i, `between ${N} and ${j + 1}`, mix(m.q, o.q, .5), m.p.map((v, k) => (v + o.p[k]) / 2), .4, 0); }); });
  const mean = {}, dev = {}; for (const k in V[0].f) { const a = V.map(v => v.f[k]); mean[k] = a.reduce((x, y) => x + y, 0) / a.length; dev[k] = Math.max(.08, Math.sqrt(a.reduce((x, y) => x + (y - mean[k]) ** 2, 0) / a.length)); } for (const v of V) { v.z = {}; for (const k in v.f) v.z[k] = clamp((v.f[k] - mean[k]) / dev[k], -2, 2); } // compared with the other positions on offer
  V.d = V.map(a => Float32Array.from(V, b => far(a, b))); return V;
}

// ---- rhythm ----
const HITS = { 4: [[0, 4], [0, 4, 6]], 2: [[0, 2, 4, 6], [0, 3, 4, 6], [0, 2, 4, 6, 7]], 1: [[0, 1, 2, 3, 4, 5, 6, 7], [0, 2, 3, 4, 6, 7], [0, 1.5, 3, 4, 5.5, 7], [0, 1, 2, 4, 5, 6]] };
const FEEL = { flow: { sharp: 0, hold: .05 }, sharp: { sharp: 1, hold: .55 }, bounce: { sharp: .5, hold: .2 }, slow: { sharp: 0, hold: 0 }, wild: { sharp: .8, hold: .1 } };
const GENRE = { EDM: 'bounce', 'Hip-hop': 'sharp', Pop: 'bounce', 'Rock / Metal': 'wild', 'Acoustic / Ballad': 'flow', Classical: 'flow', Ambient: 'slow', Jazz: 'flow', 'Dangdut / Koplo': 'bounce' };
export const DUO = ['together', 'mirror', 'answer', 'opposites', 'push and pull'];

// o: { marks:[{a,b}], neutral, sk, sk2, song, dur, bpm, lines, two, style, energy, variety, duo, words, every, seed, again, travel }
export function compose(o) {
  const mA = o.marks.map(m => m.a), mB = o.marks.map(m => m.b ?? m.a), A = vocabulary(mA, o.sk, o.neutral), B = o.two ? vocabulary(mB, o.sk2 ?? o.sk, o.neutral) : null;
  const an = o.song, dur = o.dur; let beats = an?.beats?.length > 8 ? [...an.beats] : Array.from({ length: Math.ceil(dur * o.bpm / 60) + 1 }, (_, i) => i * 60 / o.bpm); const gap = 60 / (an?.beats?.length > 8 ? an.bpm : o.bpm); while (beats[0] > gap * .6) beats.unshift(beats[0] - gap); while (beats.at(-1) < dur) beats.push(beats.at(-1) + gap);
  const lead = an?.beats?.length > 8 ? beats.findIndex(b => Math.abs(b - an.beats[an.bar0 ?? 0]) < 1e-6) % 4 : 0, tOf = b => { const i = clamp(Math.floor(b), 0, beats.length - 2); return beats[i] + (beats[i + 1] - beats[i]) * (b - i); }, bOf = t => { let l = 0, h = beats.length - 1; while (h - l > 1) { const m = l + h >> 1; if (beats[m] <= t) l = m; else h = m; } return l + (t - beats[l]) / (beats[l + 1] - beats[l]); };
  const secAt = t => an?.sections?.length ? an.sections.reduce((a, s) => s.t <= t + .05 ? s : a).s : ['quiet', 'rise', 'peak', 'peak'][Math.floor(bOf(t) / 8) % 4], genre = GENRE[an?.genre?.[0]?.[0]];
  const lines = (o.words ? o.lines ?? [] : []).filter(l => l.l).map((l, i, L) => { const end = L[i + 1]?.t ?? l.t + 5, w = l.w ?? l.l.split(/\s+/).map((x, j, a) => [l.t + Math.min(end - l.t, 5) * .85 * j / a.length, x]); return { t: l.t, l: l.l, w }; });
  const plan = { beats, phrases: [], a: [], b: [], dur, bOf, tOf }, seen = {}, count = {}, made = {}; let prevA = null, prevB = null, yaw = 0, yawB = 0;
  const nP = Math.ceil((beats.length - lead) / 8) + (lead ? 1 : 0);
  for (let n = 0, b0 = lead ? lead - 8 : 0; n < nP; n++, b0 += 8) {
    const t0 = tOf(Math.max(0, b0)), t1 = tOf(b0 + 8); if (t0 >= dur) break; const s = secAt((t0 + t1) / 2), e = clamp({ quiet: .15, rise: .5, peak: .95 }[s] * .65 + o.energy * .75 - .18, 0, 1);
    const mine = lines.filter(l => l.t >= t0 - gap * .5 && l.t < t1 - gap * .5), text = mine.map(l => l.l.toLowerCase().replace(/[^\p{L} ]/gu, '')).join('|'), c = count[s] = (count[s] ?? 0) + 1;
    const key = text ? text : `${s}:${(c - 1) % 4 === 3 ? 'turnaround' : (c - 1) % 2}`, re = o.again?.[n] ?? 0, R = rng(hash(`${key}/${o.seed}/${re}`)), again = !!seen[key]; seen[key] = true;
    const style = o.style !== 'auto' ? o.style : s === 'quiet' ? (genre === 'slow' ? 'slow' : 'flow') : genre ?? (s === 'peak' ? 'sharp' : 'bounce'), F = FEEL[style], every = o.every || (style === 'slow' ? 4 : e < .33 ? 4 : e < .68 ? 2 : 1), pats = HITS[every];
    let hits = pats[Math.floor(R() * pats.length)].map(x => ({ x })); const said = [];
    for (const l of mine) for (const [t, w] of l.w) { const k = WORD(w); if (!k) continue; const x = Math.round((bOf(t) - b0) * 2) / 2; if (x < 0 || x >= 8 || said.some(q => Math.abs(q.x - x) < (e > .6 ? 1 : 1.5))) continue; said.push({ x, tag: k[0], word: w.replace(/[^\p{L}']/gu, ''), note: k[1] }); }
    for (const q of said) { hits = hits.filter(h => h.tag || Math.abs(h.x - q.x) >= .75); hits.push(q); } hits.sort((a, b) => a.x - b.x);
    for (const q of said) if (q.tag === 'still') hits = hits.filter(h => h === q || h.x < q.x || h.x >= q.x + 2); hits = hits.filter(h => tOf(b0 + h.x) >= 0 && b0 + h.x >= 0);
    // walk through the positions
    const walk = (V, prev, want, old) => { let beam = [{ c: 0, s: [], last: prev }]; const speed = 1.1 + e * 2.6;
      hits.forEach((h, k) => { const dt = Math.max(.12, tOf(b0 + h.x) - (k ? tOf(b0 + hits[k - 1].x) : tOf(b0 + h.x) - gap * 1.5)), noise = V.map(() => R()), next = [];
        for (const st of beam) for (let v = 0; v < V.length; v++) { const w = V[v], L = st.last, d = L === null ? .5 : V.d[L][v]; let c = w.cost * (1.7 - 1.5 * o.variety) + noise[v] * (.35 + .5 * o.variety);
          c += Math.max(0, d / dt - speed) * 1.6; c += Math.max(0, .22 + .3 * e - d) * (h.tag === 'still' ? 0 : 2.4); if (st.s.slice(-3).includes(v)) c += .8; if (st.s.length > 1 && st.s.at(-2) === v) c += .3;
          if (h.x === 0) c += (w.name === String(w.i + 1) ? -.35 : 0) + (w.i === (n + re) % o.marks.length ? -.3 : 0); if (h.tag && h.tag !== 'turn' && h.tag !== 'still') c -= w.z[h.tag] * .95; if (want) c += want(w, k); for (const p of old) if (V[p[k]].i === w.i && V[p[k]].m === w.m) c += p[k] === v ? 1.6 : .5;
          next.push({ c: st.c + c, s: [...st.s, v], last: v }); }
        next.sort((a, b) => a.c - b.c); beam = next.slice(0, 18); }); return beam[0].s; };
    const mk = `${key}/${re}`; const duo = o.duo !== 'auto' ? o.duo : { quiet: ['mirror', 'push and pull'], rise: ['answer', 'mirror', 'together'], peak: ['together', 'opposites', 'mirror'] }[s][Math.floor(R() * (s === 'quiet' ? 2 : 3))];
    let got = made[mk]; if (!got || got.n !== hits.length) { const old = []; for (let r = 0; r < re; r++) old.push(walk(A, prevA, null, old.slice(-3))); const a = walk(A, prevA, null, old.slice(-3)); let b = null; // a changed phrase keeps away from the ones before it
      if (B) b = duo === 'together' || duo === 'answer' || duo === 'push and pull' ? a : duo === 'mirror' ? a.map(v => { const w = A[v]; let best = v, c = 9; B.forEach((x, i) => { const y = (x.i === w.i ? 0 : 1) + (x.m !== w.m ? 0 : 1) + Math.abs(x.cost - w.cost) * 3; if (y < c) { c = y; best = i; } }); return best; }) : walk(B, prevB, (w, k) => { const z = A[a[k]].z; return (z.up * w.z.up + z.wide * w.z.wide + z.down * w.z.down) * .35; }, []); got = made[mk] = { a, b, n: hits.length }; }
    const ph = { t: t0, t1, s, e, style, duo, again, line: mine.map(l => l.l).join(' / '), said, moves: [] };
    hits.forEach((h, k) => { const w = A[got.a[k]], t = tOf(b0 + h.x), long = t - (plan.a.at(-1)?.t ?? t - 9); if (h.tag === 'turn' && long > .7) yaw += TAU * (w.m ? -1 : 1); const sharp = h.tag === 'sharp' || h.tag === 'still' ? 1 : F.sharp, go = duo === 'push and pull' && B ? (k % 2 ? 1 : -1) * o.travel : 0, side = B ? 0 : ((k + n) % 2 ? 1 : -1) * o.travel * e * .9;
      plan.a.push({ t, w, m: mA[w.i], yaw, sharp, hold: F.hold, e, near: go, side, z: h.tag === 'push' ? o.travel : 0 }); ph.moves.push({ t, name: w.name, word: h.word, note: h.note });
      if (B) { const x = B[got.b[k]], late = duo === 'answer' ? Math.min(every === 4 ? 2 : 1, 2) : 0, tb = tOf(b0 + h.x + late); if (h.tag === 'turn' && long > .7) yawB += TAU * (x.m ? -1 : 1); const L = plan.b.at(-1); if (!L || tb > L.t + .1) plan.b.push({ t: tb, w: x, m: mB[x.i], yaw: yawB, sharp, hold: F.hold, e, near: go, side: 0, z: h.tag === 'push' ? o.travel : 0 }); } });
    if (got.a.length) prevA = got.a.at(-1); if (B && got.b.length) prevB = got.b.at(-1); plan.phrases.push(ph);
  }
  for (const K of [plan.a, plan.b]) K.forEach((k, i) => { k.far = i ? far(K[i - 1].w, k.w) + Math.abs(k.yaw - K[i - 1].yaw) * .3 : 0; });
  return plan;
}

// ---- playback ----
// Hips lead, then the chest, the arms and last the hands: joints never all start and stop together.
const LAG = n => LEG.test(n) ? 0 : HAND.test(n) || /^head|^neck|^jaw|^eye/.test(n) ? 1 : ARM.test(n) ? .62 : .3;
const locate = (K, t) => { let l = 0, h = K.length - 1; if (t <= K[0].t) return 0; if (t >= K[h].t) return h; while (h - l > 1) { const m = l + h >> 1; if (K[m].t <= t) l = m; else h = m; } return l; };
const ease = (x, sharp) => { const a = sm(x), y = x ** 1.5, b = x >= 1 ? 1 : 1 - Math.exp(-5.2 * y) * Math.cos(6 * y) * (1 - y); return a + (b - a) * sharp; };
export function sample(plan, who, t, { overlap = .5, hold = .35, groove = .5 }, names) {
  const K = plan[who]; if (!K?.length) return null; const q = {}, part = lag => {
    const T = t - lag * overlap * .16, i = locate(K, T), A = K[i], B = K[Math.min(K.length - 1, i + 1)]; if (A === B) return { A, B, u: 1, P: K[Math.max(0, i - 1)], N: B, s: 1 };
    // the pose is held, then the body travels and lands on the next hit; a hard hit shoots past it a little and settles exactly on the beat
    const s = B.sharp, d = B.t - A.t, h = clamp(hold * (.4 + .8 * s) + B.hold * .5, 0, .8), move = Math.min(d, Math.max(Math.min(d * (1 - h), 1.6 + (1 - s) * 2), B.far * .42)), // a long way takes longer, so no limb snaps
      x = clamp((T - (B.t - move)) / move, 0, 1); return { A, B, u: ease(x, s * .85), P: K[Math.max(0, i - 1)], N: K[Math.min(K.length - 1, i + 2)], s }; }, parts = {};
  for (const n of names) { const g = LAG(n), c = parts[g] ??= part(g), a = c.A.w.q[n] ?? ID, b = c.B.w.q[n] ?? ID; let r = c.u <= 0 ? a : c.u === 1 ? b : slerp(a, b, c.u);
    if (c.s < .5 && c.u > 0 && c.u < 1) { const o = 2 * c.u * (1 - c.u) * (.5 - c.s) * .5, x = slerp(c.P.w.q[n] ?? ID, a, 1.25), y = slerp(b, c.N.w.q[n] ?? ID, -.25); r = slerp(r, slerp(x, y, c.u), o); } q[n] = r; } // curved paths for flowing styles
  const c = parts[0] ?? part(0), L = (f, g = c) => { const a = f(g.A), b = f(g.B); return a + (b - a) * g.u; }, e = L(k => k.e), beat = plan.bOf(t), dip = groove * (.25 + .75 * e) * (.5 + .5 * Math.cos(TAU * beat)) * .42, sway = groove * (.3 + .7 * e) * Math.sin(Math.PI * beat) * .3;
  return { q, p: [L(k => k.w.p[0]) + sway, L(k => k.w.p[1]), L(k => k.w.p[2])], dip, nod: dip * 7, x: L(k => k.m.x), y: L(k => k.m.y), z: L(k => k.m.z + k.z * .8), side: L(k => k.side), near: L(k => k.near), yaw: L(k => k.m.yaw), turn: L(k => k.yaw) * 180 / Math.PI, pitch: L(k => k.m.pitch), roll: L(k => k.m.roll) };
}
