// Song analysis: FFT, frequency bands, onsets, BPM, beats, vocals, sections, genre guess. No DOM, so it runs in a worker.
export class FFT {
  constructor(n) { this.n = n; this.re = new Float32Array(n); this.im = new Float32Array(n); this.cos = new Float32Array(n / 2); this.sin = new Float32Array(n / 2); this.win = new Float32Array(n); this.rev = new Uint32Array(n); const b = Math.log2(n); for (let i = 0; i < n; i++) { this.win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / n); let r = 0; for (let j = 0; j < b; j++) r |= (i >> j & 1) << (b - 1 - j); this.rev[i] = r; } for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos(2 * Math.PI * i / n); this.sin[i] = Math.sin(2 * Math.PI * i / n); } }
  // two real signals at once: a in re, b in im. Returns both magnitudes
  run(a, b, off, ma, mb) {
    const { n, re, im, rev, win, cos, sin } = this; for (let i = 0; i < n; i++) { const j = off + i, k = rev[i], w = win[i]; re[k] = (a[j] || 0) * w; im[k] = (b[j] || 0) * w; }
    for (let s = 2; s <= n; s <<= 1) { const h = s >> 1, st = n / s; for (let i = 0; i < n; i += s) for (let j = 0, k = 0; j < h; j++, k += st) { const p = i + j, q = p + h, tr = re[q] * cos[k] + im[q] * sin[k], ti = im[q] * cos[k] - re[q] * sin[k]; re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; } }
    for (let i = 1; i < n / 2; i++) { const j = n - i, ar = (re[i] + re[j]) / 2, ai = (im[i] - im[j]) / 2, br = (im[i] + im[j]) / 2, bi = (re[j] - re[i]) / 2; ma[i] = Math.sqrt(ar * ar + ai * ai); mb[i] = Math.sqrt(br * br + bi * bi); }
  }
}
export const BANDS = { sub: [20, 60], bass: [60, 160], lowmid: [160, 420], mid: [420, 2000], highmid: [2000, 5000], treble: [5000, 15000] };
const NB = Object.keys(BANDS);
const pct = (a, p) => { const b = Float32Array.from(a).sort(); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
const smooth = (a, r) => { const o = new Float32Array(a.length); let s = 0; const n = a.length; for (let i = -r; i < n; i++) { if (i + r < n) s += a[i + r]; if (i - r - 1 >= 0) s -= a[i - r - 1]; if (i >= 0) o[i] = s / (Math.min(n - 1, i + r) - Math.max(0, i - r) + 1); } return o; };

export function analyze(L, R, sr, progress) {
  const n = L.length, N = 2048, hop = Math.round(sr / 60), F = Math.max(4, Math.floor(n / hop)), fps = sr / hop, fft = new FFT(N), M = new Float32Array(n), S = new Float32Array(n);
  for (let i = 0; i < n; i++) { M[i] = (L[i] + R[i]) / 2; S[i] = (L[i] - R[i]) / 2; }
  const env = Object.fromEntries([...NB, 'level', 'vocal', 'kick', 'snare', 'hat'].map(k => [k, new Float32Array(F)])), on = new Float32Array(F), ma = new Float32Array(N / 2), mb = new Float32Array(N / 2), pv = new Float32Array(N / 2), bin = f => Math.min(N / 2 - 1, Math.max(1, Math.round(f * N / sr)));
  const rng = NB.map(k => [bin(BANDS[k][0]), Math.max(bin(BANDS[k][0]) + 1, bin(BANDS[k][1]))]), rk = [bin(25), bin(130)], rs = [bin(1500), bin(6000)], rs2 = [bin(150), bin(350)], rh = [bin(7500), bin(15000)], rv = [bin(280), bin(3600)];
  const tot = new Float32Array(6); let cen = 0, cw = 0, flat = 0, fc = 0;
  for (let f = 0; f < F; f++) {
    fft.run(M, S, f * hop - N / 2, ma, mb); let lv = 0;
    rng.forEach(([a, b], i) => { let e = 0; for (let k = a; k < b; k++) e += ma[k] * ma[k]; tot[i] += e; lv += e; env[NB[i]][f] = 10 * Math.log10(e / (b - a) + 1e-7); }); env.level[f] = 10 * Math.log10(lv + 1e-6);
    const fx = ([a, b]) => { let s = 0; for (let k = a; k < b; k++) { const d = Math.log1p(ma[k] * 8) - pv[k]; if (d > 0) s += d; } return s / (b - a); }; env.kick[f] = fx(rk); env.snare[f] = fx(rs) * .7 + fx(rs2) * .5; env.hat[f] = fx(rh); on[f] = env.kick[f] * 1.2 + env.snare[f] + env.hat[f] * .4;
    // vocals: stereo center, tonal (spectral peaks), 280-3600 Hz
    let e = 0, pk = 0, sd = 0, lg = 0; for (let k = rv[0]; k < rv[1]; k++) { const p = ma[k] * ma[k]; e += p; sd += mb[k] * mb[k]; lg += Math.log(p + 1e-9); if (ma[k] > ma[k - 1] && ma[k] > ma[k + 1] && ma[k] > 1.6 * (ma[k - 2] + ma[k + 2]) / 2) pk += p; } const fl = Math.exp(lg / (rv[1] - rv[0])) / (e / (rv[1] - rv[0]) + 1e-9);
    env.vocal[f] = 10 * Math.log10(Math.max(0, pk * 2.2 - sd * .6) / (rv[1] - rv[0]) * (1 - .7 * Math.min(1, fl)) + 1e-6);
    if (lv > 1e-3) { for (let k = 2; k < N / 2; k += 2) { cen += k * ma[k]; cw += ma[k]; } flat += fl; fc++; } for (let k = 0; k < N / 2; k++) pv[k] = Math.log1p(ma[k] * 8);
    if (progress && f % 1500 === 0) progress(f / F * .85);
  }
  const lvRaw = env.level.slice(), stat = {};
  for (const k of [...NB, 'level', 'vocal']) { const lo = Math.max(pct(env[k], .12), pct(env[k], .97) - 38), hi = pct(env[k], .97); stat[k] = [lo, hi]; for (let f = 0; f < F; f++) env[k][f] = Math.max(0, Math.min(1.15, (env[k][f] - lo) / Math.max(3, hi - lo))); }
  for (const k of ['kick', 'snare', 'hat']) { const m = smooth(env[k], Math.round(fps * .35)), a = env[k].map((v, i) => Math.max(0, v - m[i] * 1.25)), h = pct(a, .985) || 1; let d = 0; const dec = Math.exp(-1 / (fps * (k === 'kick' ? .13 : k === 'snare' ? .1 : .055))); for (let f = 0; f < F; f++) { const v = Math.min(1, a[f] / h); d = Math.max(v, d * dec); env[k][f] = d; } }
  // tempo
  const om = smooth(on, Math.round(fps * .5)), oo = on.map((v, i) => Math.max(0, v - om[i])), osd = Math.sqrt(oo.reduce((s, v) => s + v * v, 0) / F) || 1; for (let i = 0; i < F; i++) oo[i] /= osd;
  let best = 0, bpm = 120, ac0 = 0; for (let i = 0; i < F; i++) ac0 += oo[i] * oo[i]; const ac = lag => { let s = 0; const a = Math.floor(lag), fr = lag - a; for (let i = 0; i + a + 1 < F; i++) s += oo[i] * (oo[i + a] * (1 - fr) + oo[i + a + 1] * fr); return s / (F - a); };
  for (let b = 60; b <= 200; b += .5) { const lag = 60 * fps / b; if (lag * 4 > F * .8) continue; const s = (.7 * ac(lag) + .9 * ac(lag * 2) + 1.3 * ac(lag * 4) + (lag * 8 < F * .6 ? .8 * ac(lag * 8) : 0) + .5 * ac(lag / 2) + .35 * ac(lag / 4)) * Math.exp(-.5 * (Math.log2(b / 112) / .8) ** 2); if (s > best) { best = s; bpm = b; } }
  let bb = 0; const b0 = bpm; for (let b = b0 - .5; b <= b0 + .5; b += .05) { const lag = 60 * fps / b; let s = 0; for (const m of [1, 2, 4, 8, 16]) if (lag * m < F / 2) s += ac(lag * m); if (s > bb) { bb = s; bpm = b; } }
  // beats (dynamic programming after Ellis 2007)
  const P = 60 * fps / bpm, sc = new Float32Array(F), bk = new Int32Array(F).fill(-1), ob = smooth(oo, 1); for (let i = 0; i < F; i++) { let m = 0, j = -1; for (let p = Math.max(0, i - Math.round(P * 2)); p <= i - Math.round(P * .5); p++) { const v = sc[p] - 90 * Math.log((i - p) / P) ** 2; if (j < 0 || v > m) { m = v; j = p; } } sc[i] = ob[i] + (j >= 0 ? Math.max(0, m) : 0); bk[i] = m > 0 ? j : -1; }
  let e = F - 1; for (let i = Math.max(0, F - Math.round(P * 1.2)); i < F; i++) if (sc[i] > sc[e]) e = i; let beats = []; for (; e >= 0; e = bk[e]) beats.push(e / fps); beats.reverse(); const T = 60 / bpm; if (beats.length < 2) { beats = []; for (let t = 0; t < n / sr; t += T) beats.push(t); } while (beats[0] > T * .6) beats.unshift(beats[0] - T); while (beats.at(-1) < n / sr - T * .6) beats.push(beats.at(-1) + T);
  // first beat of the bar
  const kk = [0, 0, 0, 0]; beats.forEach((t, i) => kk[i % 4] += env.kick[Math.max(0, Math.min(F - 1, Math.round(t * fps)))] + .5 * env.bass[Math.max(0, Math.min(F - 1, Math.round(t * fps)))]); const bar0 = kk.indexOf(Math.max(...kk));
  // song sections
  const w = Math.round(fps * 4), sl = smooth(env.level, w), sb = smooth(env.bass, w), en = sl.map((v, i) => v * .6 + sb[i] * .4), a = pct(en, .33), z = pct(en, .72), sections = []; let cur = '', st = 0; for (let f = 0; f <= F; f += Math.round(fps)) { const v = en[Math.min(F - 1, f)], s = z - a < .06 ? 'rise' : v >= z ? 'peak' : v <= a ? 'quiet' : 'rise'; if (s !== cur) { if (cur && f / fps - st < 4 && sections.length) { cur = s; sections.at(-1).s = s; continue; } if (sections.at(-1)?.s !== s) sections.push({ t: f / fps, s }); cur = s; st = f / fps; } }
  // features and genre
  const sum = tot.reduce((x, y) => x + y, 0) || 1, ft = { bpm, sub: tot[0] / sum, low: (tot[0] + tot[1]) / sum, mid: (tot[2] + tot[3]) / sum, high: (tot[4] + tot[5]) / sum, cen: cen / (cw || 1) * sr / N, flat: flat / (fc || 1), pulse: Math.min(1, best / 3 / (ac0 / F || 1)), onset: oo.reduce((s, v, i) => s + (v > 2 && v >= oo[i - 1] && v > oo[i + 1] ? 1 : 0), 0) / (F / fps), dyn: pct(lvRaw, .95) - pct(lvRaw, .2), vok: env.vocal.reduce((x, y) => x + y, 0) / F };
  if (progress) progress(1); return { fps, F, env, beats, bpm, bar0, sections, ft, stat, dur: n / sr, genre: classify(ft) };
}
// Genre guess: distance to prototypes. An estimate, not a trained model.
const PROTO = { 'EDM': { bpm: [126, 10], low: [.72, .16], cen: [3200, 1100], pulse: [.55, .2], onset: [4.5, 2], dyn: [9, 5], flat: [.16, .08] }, 'Hip-hop': { bpm: [92, 14], low: [.82, .13], cen: [2300, 900], pulse: [.42, .2], onset: [3.5, 1.6], dyn: [8, 4], flat: [.12, .07] }, 'Pop': { bpm: [112, 18], low: [.58, .16], cen: [2900, 900], pulse: [.4, .18], onset: [3.6, 1.5], dyn: [9, 4], flat: [.13, .06] }, 'Rock / Metal': { bpm: [135, 28], low: [.42, .16], cen: [3700, 1000], pulse: [.27, .15], onset: [4.6, 1.8], dyn: [6, 3], flat: [.22, .08] }, 'Acoustic / Ballad': { bpm: [84, 20], low: [.36, .18], cen: [1700, 700], pulse: [.22, .14], onset: [2.4, 1.2], dyn: [14, 5], flat: [.07, .05] }, 'Classical': { bpm: [100, 40], low: [.26, .16], cen: [1300, 600], pulse: [.1, .09], onset: [1.8, 1.3], dyn: [21, 7], flat: [.05, .04] }, 'Ambient': { bpm: [90, 45], low: [.55, .28], cen: [1100, 700], pulse: [.06, .06], onset: [.7, .7], dyn: [12, 7], flat: [.06, .06] }, 'Jazz': { bpm: [125, 38], low: [.38, .16], cen: [2200, 800], pulse: [.19, .1], onset: [3.6, 1.4], dyn: [13, 5], flat: [.1, .05] }, 'Dangdut / Koplo': { bpm: [138, 18], low: [.5, .14], cen: [3000, 800], pulse: [.38, .15], onset: [6.2, 1.8], dyn: [8, 4], flat: [.14, .06] } };
export function classify(f) { const s = Object.entries(PROTO).map(([g, p]) => [g, -Object.entries(p).reduce((a, [k, [m, d]]) => a + Math.min(9, ((f[k] - m) / d) ** 2), 0) / 2]), mx = Math.max(...s.map(x => x[1])), e = s.map(([g, v]) => [g, Math.exp((v - mx) * .8)]), t = e.reduce((a, x) => a + x[1], 0); return e.map(([g, v]) => [g, v / t]).sort((a, b) => b[1] - a[1]); }
// Per-profile gain: which bands speak loudest in that genre
export const PROFILES = { 'EDM': { kick: 1.15, bass: 1.1, sub: 1.1, treble: .9, snare: .9, vocal: .8 }, 'Hip-hop': { sub: 1.25, bass: 1.15, kick: 1.05, snare: 1.1, vocal: 1.15, treble: .8 }, 'Pop': { vocal: 1.15 }, 'Rock / Metal': { snare: 1.15, mid: 1.15, highmid: 1.1, kick: 1, bass: .9, vocal: 1 }, 'Acoustic / Ballad': { vocal: 1.35, mid: 1.2, lowmid: 1.2, kick: .6, snare: .7, hat: .6, level: 1.15 }, 'Classical': { level: 1.3, lowmid: 1.25, mid: 1.25, highmid: 1.2, kick: .4, snare: .5, hat: .4, vocal: .8 }, 'Ambient': { level: 1.3, sub: 1.3, bass: 1.2, mid: 1.2, kick: .35, snare: .35, hat: .35, vocal: .7 }, 'Jazz': { mid: 1.15, highmid: 1.15, hat: 1.2, snare: .9, kick: .8 }, 'Dangdut / Koplo': { kick: 1.2, snare: 1.2, hat: 1.05, bass: 1.05, vocal: 1.15 } };
