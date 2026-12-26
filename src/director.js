import { PARAMS } from './schema.js';
const hx = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), mixc = (a, b, t) => { const A = hx(a), B = hx(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const EZ = { smooth: x => x * x * (3 - 2 * x), linear: x => x, cut: x => x >= 1 ? 1 : 0, fast: x => 1 - (1 - x) ** 4, elastic: x => x >= 1 ? 1 : 1 - Math.exp(-5 * x) * Math.cos(8 * x) * (1 - x) };
export const EASES = Object.keys(EZ);
const SKIP = /^(gfx\.|aud\.|lir\.font|sut\.)/;
export const capture = S => { const v = {}; for (const k in PARAMS) if (!SKIP.test(k)) v[k] = S[k]; for (const k of ['pose.base', 'loop.name', 'b:pose.base', 'b:loop.name']) v[k] = S[k]; for (const k of ['bones', 'b:bones']) v[k] = structuredClone(S[k]); return v; };
// Final values for one frame: base state, then director keyframes, then reaction routes
export function resolve(S, t, au) {
  const E = { ...S };
  if (S['dir.on'] && S.keys.length) { const K = S.keys; let i = -1; for (let j = 0; j < K.length; j++) if (K[j].t <= t + 1e-4) i = j; const a = K[Math.max(0, i)], b = K[i + 1]; Object.assign(E, a.v); if (i >= 0 && b) { const f = EZ[b.ease ?? 'smooth']((t - a.t) / Math.max(.001, b.t - a.t)); for (const k in b.v) { const p = PARAMS[k], x = a.v[k], y = b.v[k]; if (x === y || x === undefined) continue; if (p?.log) E[k] = x * (y / x) ** f; else if (p?.t === 'range') E[k] = x + (y - x) * f; else if (p?.t === 'color') E[k] = mixc(x, y, Math.max(0, Math.min(1, f))); else if (k.endsWith('bones')) { const o = {}; for (const n of new Set([...Object.keys(x), ...Object.keys(y)])) { const u = x[n] ?? [0, 0, 0], w = y[n] ?? [0, 0, 0]; o[n] = u.map((q, m) => q + (w[m] - q) * f); } E[k] = o; } } } }
  const mulBy = (v, x) => v * 2 ** (x * 2); // size multipliers react in proportion
  for (const r of S.routes) { if (!r.on || !r.amt) continue; const p = PARAMS[r.dst]; if (p?.t !== 'range') continue; if (p.log) { E[r.dst] = mulBy(E[r.dst], (au[r.src] ?? 0) * r.amt); continue; } const v = E[r.dst] + (au[r.src] ?? 0) * r.amt * (p.b - p.a) * .5; E[r.dst] = p.s === 1 && r.dst.startsWith('lyr.context') ? Math.round(v) : Math.max(p.a, Math.min(p.b * 1.25, v)); }
  return E;
}
