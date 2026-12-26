// Lyric search (LRCLIB, then lyrics.ovh), LRC/SRT/text parser, fonts, and the styled renderer.
const cl = v => Math.max(0, Math.min(1, v)), ease = x => 1 - (1 - cl(x)) ** 3, spring = x => x <= 0 ? 0 : 1 - Math.exp(-6 * x) * Math.cos(11 * x), rnd = i => { const v = Math.sin(i * 91.7 + 13.1) * 43758.5453; return v - Math.floor(v); };

// Variable fonts get their real width axis; the rest is made up by scaling the canvas.
const WD = [[50, 'ultra-condensed'], [75, 'condensed'], [87.5, 'semi-condensed'], [100, 'normal'], [112.5, 'semi-expanded'], [125, 'expanded'], [150, 'extra-expanded']];
const setW = (c, name, w) => { if (!('fontStretch' in c)) return w / 100; const m = /Anybody|Instrument/.test(name) ? WD.reduce((a, b) => Math.abs(b[0] - w) < Math.abs(a[0] - w) ? b : a) : WD[3]; c.fontStretch = m[1]; return w / (/Instrument/.test(name) ? Math.max(75, Math.min(100, m[0])) : m[0]); };
export async function searchLyrics(q, dur) {
  const u = new URL('https://lrclib.net/api/search'); if (q.title) { u.searchParams.set('track_name', q.title); if (q.artist) u.searchParams.set('artist_name', q.artist); } else u.searchParams.set('q', q.q);
  let r = []; try { const x = await fetch(u); if (x.ok) r = await x.json(); if (!r.length && q.title) { const y = await fetch('https://lrclib.net/api/search?q=' + encodeURIComponent([q.artist, q.title].filter(Boolean).join(' '))); if (y.ok) r = await y.json(); } } catch { /* try the second source */ }
  const out = r.map(x => ({ src: 'LRCLIB', title: x.trackName, artist: x.artistName, album: x.albumName, dur: x.duration, synced: x.syncedLyrics, plain: x.plainLyrics, inst: x.instrumental })).filter(x => x.synced || x.plain).sort((a, b) => (!!b.synced - !!a.synced) * 1000 + (dur ? Math.abs(a.dur - dur) - Math.abs(b.dur - dur) : 0));
  if (!out.length && q.artist && q.title) try { const x = await fetch(`https://api.lyrics.ovh/v1/${encodeURIComponent(q.artist)}/${encodeURIComponent(q.title)}`); const j = await x.json(); if (j.lyrics) out.push({ src: 'lyrics.ovh', title: q.title, artist: q.artist, plain: j.lyrics.trim() }); } catch { /* nothing found */ }
  return out;
}
const TS = /\[(\d+):(\d+)(?:[.:](\d+))?\]/g, sec = (m, s, f) => +m * 60 + +s + (f ? +('0.' + f) : 0);
export function parseLyrics(text, dur = 180, beats) {
  text = text.replace(/\r/g, ''); let L = [];
  if (/-->/.test(text)) { for (const b of text.split(/\n\s*\n/)) { const m = b.match(/(?:(\d+):)?(\d+):(\d+)[.,](\d+)\s*-->\s*(?:(\d+):)?(\d+):(\d+)[.,](\d+)[^\n]*\n([\s\S]+)/); if (m) L.push({ t: (+m[1] || 0) * 3600 + sec(m[2], m[3], m[4]), e: (+m[5] || 0) * 3600 + sec(m[6], m[7], m[8]), l: m[9].replace(/<[^>]+>/g, '').replace(/\n/g, ' ').trim() }); } }
  else if (/\[\d+:\d+/.test(text)) { const of = +(text.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] ?? 0) / 1000; for (const ln of text.split('\n')) { const ts = [...ln.matchAll(TS)]; if (!ts.length) continue; let l = ln.replace(TS, '').trim(), w; const ws = [...l.matchAll(/<(\d+):(\d+)(?:[.:](\d+))?>\s*([^<]*)/g)]; if (ws.length) { w = ws.map(m => [sec(m[1], m[2], m[3]) - of, m[4].trim()]).filter(x => x[1]); l = w.map(x => x[1]).join(' '); } for (const m of ts) L.push({ t: sec(m[1], m[2], m[3]) - of, l, w }); } L.sort((a, b) => a.t - b.t); }
  else { const a = text.split('\n').map(s => s.trim()).filter(s => s && !/^\[.*\]$/.test(s)), s = dur * .06, e = dur * .94; const snap = t => { if (!beats?.length) return t; let b = beats[0]; for (const x of beats) if (Math.abs(x - t) < Math.abs(b - t)) b = x; return b; }; const len = a.map(x => 6 + x.length), T = len.reduce((x, y) => x + y, 0); let c = 0; L = a.map((l, i) => { const t = snap(s + (e - s) * c / T); c += len[i]; return { t, l, guess: true }; }); }
  return L;
}
export const toLRC = L => L.map(x => { const m = Math.floor(x.t / 60), s = (x.t % 60).toFixed(2).padStart(5, '0'); return `[${String(m).padStart(2, '0')}:${s}]${x.l}`; }).join('\n');

// ---- font ----
export const FONTS = ['Anybody Variable', 'Instrument Sans Variable', 'Rubik Mono One', 'Bebas Neue', 'Anton', 'Unbounded', 'Climate Crisis', 'Nabla', 'Rubik Glitch', 'Rubik Wet Paint', 'Creepster', 'Butcherman', 'UnifrakturMaguntia', 'Pirata One', 'Playfair Display', 'Bodoni Moda', 'DM Serif Display', 'Space Mono', 'VT323', 'Press Start 2P', 'Permanent Marker', 'Caveat', 'Pacifico', 'Monoton', 'Bungee Shade', 'Syne', 'Big Shoulders Display', 'Honk', 'Noto Sans JP', 'Noto Sans KR', 'Noto Naskh Arabic', 'Noto Sans Javanese'];
const loaded = new Set(['Anybody Variable', 'Instrument Sans Variable']);
export async function useFont(name) { if (!loaded.has(name)) { await addFont(`https://fonts.googleapis.com/css2?family=${name.replace(/ /g, '+')}&display=swap`); } await Promise.all([400, 800].map(w => document.fonts.load(`${w} 40px "${name}"`, 'Aa'))); return name; }
export async function addFont(src) { // Google Fonts link, <link>, @import, any CSS, or a direct font file
  const m = src.match(/https?:\/\/[^\s"'<>)]+/); if (!m) throw new Error('Paste a link that starts with https://'); let u = m[0].replace(/&amp;/g, '&');
  const sp = u.match(/fonts\.google\.com\/(?:specimen|noto\/specimen)\/([^?/#]+)/); if (sp) u = `https://fonts.googleapis.com/css2?family=${sp[1]}&display=swap`; const sh = u.match(/fonts\.google\.com\/share\?selection\.family=([^&]+)/); if (sh) u = 'https://fonts.googleapis.com/css2?' + decodeURIComponent(sh[1]).split('|').map(f => 'family=' + f.replace(/ /g, '+')).join('&') + '&display=swap';
  if (/\.(woff2?|ttf|otf)(\?|$)/i.test(u)) { const n = decodeURIComponent(u.split('/').pop().replace(/\.(woff2?|ttf|otf).*/i, '')).replace(/[^\w ]+/g, ' ').trim(), f = new FontFace(n, `url("${u}")`); await f.load(); document.fonts.add(f); loaded.add(n); return [n]; }
  const r = await fetch(u); if (!r.ok) throw new Error(`The font server answered ${r.status}. Check the link.`); const css = (await r.text()).replace(/url\((?!['"]?(?:https?:|data:))['"]?([^'")]+)['"]?\)/g, (_, p) => `url("${new URL(p, u)}")`), names = [...new Set([...css.matchAll(/font-family:\s*['"]?([^;'"]+)/g)].map(x => x[1].trim()))]; if (!names.length) throw new Error('There is no @font-face at that link.'); const s = document.createElement('style'); s.textContent = css; document.head.append(s); names.forEach(n => loaded.add(n)); await Promise.all(names.map(n => document.fonts.load(`400 40px "${n}"`).catch(() => 0))); return names;
}
export async function addFontFile(file) { const n = file.name.replace(/\.[^.]+$/, '').replace(/[^\w ]+/g, ' ').trim(), f = new FontFace(n, await file.arrayBuffer()); await f.load(); document.fonts.add(f); loaded.add(n); return n; }

// ---- drawing ----
export class LyricView {
  constructor() { this.lines = []; this.cv = document.createElement('canvas'); this.c = this.cv.getContext('2d'); this.mcv = document.createElement('canvas'); this.mc = this.mcv.getContext('2d'); }
  set(L) { this.lines = L.map((x, i) => { const e = x.e ?? Math.min(L[i + 1]?.t ?? x.t + 6, x.t + 12); let w = x.w?.map(([t, s]) => ({ t, s })); if (!w) { const p = x.l.split(/\s+/).filter(Boolean), T = p.reduce((a, s) => a + 2 + s.length, 0) || 1, d = Math.min(e - x.t, .6 + T * .085) * .92; let c = 0; w = p.map(s => { const o = { t: x.t + d * c / T, s }; c += 2 + s.length; return o; }); } return { ...x, e, w }; }); }
  at(t) { let lo = -1; for (let i = 0; i < this.lines.length; i++) if (this.lines[i].t <= t) lo = i; else break; return lo; }
  draw(E, t, au, w, h) {
    // front canvas = title + front lyrics; membrane canvas = lyrics attached to the membrane
    const c = this.c, cv = this.cv; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } else c.clearRect(0, 0, w, h); let over = false, mem = false;
    if (E['title.on'] && E['title.text']) { over = true; c.save(); const s = Math.min(w, h * .8) * .11 * E['title.size'] * 1.6; c.globalAlpha = E['title.alpha']; c.fillStyle = E['title.color']; c.textAlign = 'center'; c.textBaseline = 'middle'; const st = E['title.width']; c.font = `800 ${s}px "Anybody Variable"`; const k = setW(c, 'Anybody', st) * (1 + au.bass * .12), mw = c.measureText(E['title.text']).width * k, f = Math.min(1, w * .9 / mw); c.translate(w / 2, h * E['title.y']); c.scale(k * f, f); c.fillText(E['title.text'], 0, 0); c.restore(); }
    if (E['lyr.on'] && this.lines.length) { const front = E['lyr.place'] === 'front'; if (front) { over = true; this.text(c, E, t + E['lyr.offset'], au, w, h); } else if (E['mem.on']) { const s = Math.min(1, 1024 / Math.max(w, h)), W = Math.round(w * s), H = Math.round(h * s); if (this.mcv.width !== W || this.mcv.height !== H) { this.mcv.width = W; this.mcv.height = H; } else this.mc.clearRect(0, 0, W, H); this.text(this.mc, E, t + E['lyr.offset'], au, W, H); mem = true; } }
    return { over: over ? cv : null, mem: mem ? this.mcv : null };
  }
  text(c, E, t, au, w, h) {
    const i = this.at(t), st = E['lyr.style'], ctx = E['lyr.context'] | 0; if (i < 0 && !ctx) return; const re = E['lyr.reactive'], base = Math.min(w, h * .75) * .1 * E['lyr.size'] * (1 + re * au.kick * .08), ar = E['lyr.orientation'], stack = ar === 'stacked letters', cap = s => E['lyr.case'] === 'UPPERCASE' ? s.toUpperCase() : E['lyr.case'] === 'lowercase' ? s.toLowerCase() : s;
    c.save(); c.translate(w * E['lyr.x'], h * E['lyr.y']); let rot = E['lyr.angle']; if (ar === 'vertical left') rot -= 90; if (ar === 'vertical right') rot += 90; if (ar === 'upside down') rot += 180; c.rotate(rot * Math.PI / 180); if (ar === 'mirrored') c.scale(-1, 1);
    c.textBaseline = 'middle'; c.textAlign = 'center'; c.lineJoin = 'round'; const setF = s => { c.font = `${E['lyr.italic'] ? 'italic ' : ''}${E['lyr.weight']} ${s}px "${E['lyr.font']}", sans-serif`; }; const vert = ar.startsWith('tegak'), W = (vert ? h : w) * E['lyr.width'], sp = E['lyr.tracking'] * base; setF(base); const sx = setW(c, E['lyr.font'], E['lyr.stretch']);
    if ('letterSpacing' in c) c.letterSpacing = E['lyr.tracking'] * base + 'px'; const meas = s => c.measureText(s).width * sx, spw = Math.max(base * .24, c.measureText(' ').width) * sx;
    const put = (s, x, y, k, a, col, r = 0, bl = 0, kx = 1, ky = 1) => { if (a <= .003) return; c.save(); c.translate(x, y); if (r) c.rotate(r); c.scale(k * kx * sx, k * ky); c.globalAlpha = cl(a) * E['lyr.alpha']; if (bl > .3) c.filter = `blur(${bl}px)`; if (E['lyr.shadow'] > 0) { c.shadowColor = 'rgba(0,0,0,.75)'; c.shadowBlur = base * .35 * E['lyr.shadow']; c.shadowOffsetY = base * .05 * E['lyr.shadow']; } if (E['lyr.stroke'] > 0) { c.strokeStyle = E['lyr.strokeColor']; c.lineWidth = base * .22 * E['lyr.stroke']; c.strokeText(s, 0, 0); c.shadowColor = 'transparent'; } c.fillStyle = col; c.fillText(s, 0, 0); c.restore(); };
    const col = E['lyr.color'], act = E['lyr.active'];
    const layout = L => { const rows = []; let r = { w: [], W: 0 }; L.w.forEach((o, j) => { const s = cap(o.s), m = meas(s); if (stack) { r.w.push({ s, t: o.t, j, m, n: L.w[j + 1]?.t ?? L.e }); return; } if (r.w.length && r.W + spw + m > W) { rows.push(r); r = { w: [], W: 0 }; } r.W += (r.w.length ? spw : 0) + m; r.w.push({ s, t: o.t, j, m, n: L.w[j + 1]?.t ?? L.e }); }); rows.push(r); return rows; };
    const line = (L, idx, dy, cur) => {
      if (!L?.w.length) return 0; const age = t - L.t, left = L.e - t, out = cur ? cl(left / .25) : 1, rows = layout(L), lh = base * E['lyr.leading'] * 1.12; let y = dy - (rows.length - 1) * lh / 2, g = 0;
      if (stack) { const cw = base * 1.05, N = L.w.length, len = Math.max(...L.w.map(x => [...x.s].length)), k = Math.min(1, h * .9 / (len * lh * .85), W / (N * cw)); L.w.forEach((o, j) => [...cap(o.s)].forEach((s, m) => { const wa = t - o.t, a = ease((wa - m * .03) / .25); put(s, dy + (j - (N - 1) / 2) * cw * k, (m - (len - 1) / 2) * lh * .85 * k, k * (.6 + .4 * a), a * out * (cur ? 1 : .3), t >= o.t && t < (L.w[j + 1]?.t ?? L.e) ? act : col); })); return 0; }
      for (const r of rows) { let x = E['lyr.align'] === 'left' ? -W / 2 : E['lyr.align'] === 'right' ? W / 2 - r.W : -r.W / 2;
        for (const o of r.w) { const wa = t - o.t, on = cur && wa >= 0, now = on && t < o.n, cx = x + o.m / 2, wc = now && st !== 'plain' && st !== 'fade' ? act : col, dim = cur ? out : .32;
          const chars = !/[\u0590-\u08ff\u0900-\u0dff\ua980-\ua9df]/.test(o.s) ? [...o.s] : [o.s], each = (f) => { let q = x; chars.forEach((s, m) => { const mw = meas(s); f(s, q + mw / 2, g + m, m); q += mw; }); };
          if (!cur) put(o.s, cx, y, .72, dim, col);
          else switch (st) {
            case 'plain': put(o.s, cx, y, 1, 1, col); break; case 'fade': put(o.s, cx, y, 1, ease(age / .5) * out, col); break;
            case 'typewriter': each((s, X, G, m) => put(s, X, y, 1, wa >= m * Math.max(.02, (o.n - o.t) / chars.length * .7) ? out : 0, wc)); break;
            case 'word by word': put(o.s, cx, y, 1, ease(wa / .12) * out, wc); break;
            case 'karaoke': { put(o.s, cx, y, 1, .45 * out, col); const p = cl(wa / Math.max(.05, o.n - o.t)); if (p > 0) { c.save(); c.beginPath(); c.rect(cx - o.m / 2 - base * .1, y - base, (o.m + base * .2) * p, base * 2); c.clip(); put(o.s, cx, y, 1, out, act); c.restore(); } break; }
            case 'pop': put(o.s, cx, y, spring(wa / .5) * (now ? 1.08 : 1), ease(wa / .1) * out, wc, (1 - ease(wa / .3)) * (rnd(o.j) - .5) * .5); break;
            case 'rise': put(o.s, cx, y + (1 - ease(wa / .4)) * base, 1, ease(wa / .3) * out, wc); break; case 'drop': put(o.s, cx, y - (1 - spring(wa / .6)) * base * 3, 1, ease(wa / .1) * out, wc, (1 - ease(wa / .5)) * (rnd(o.j) - .5)); break;
            case 'frosted': put(o.s, cx, y, 1 + .4 * (1 - ease(wa / .5)), ease(wa / .35) * out, wc, 0, (1 - ease(wa / .5)) * base * .35 + (1 - out) * base * .3); break;
            case 'shatter': each((s, X, G) => { const a = ease(wa / .55), b = 1 - out, an = rnd(G + idx * 9) * 6.28, R = ((1 - a) * 2.4 + b * b * 3) * base; put(s, X + Math.cos(an) * R, y + Math.sin(an) * R, 1, a * (1 - b), wc, (1 - a + b) * (rnd(G) - .5) * 5); }); break;
            case 'wave': each((s, X, G) => put(s, X, y + Math.sin(t * 5 - G * .55) * base * (.14 + re * au.bass * .3), 1, ease((age - G * .02) / .3) * out, wc, Math.cos(t * 5 - G * .55) * .1)); break;
            case 'glitch': { const z = (Math.floor(t * 14) * 7 + o.j) | 0, gl = rnd(z) < .22 + re * au.snare * .6 || wa < .18, d = gl ? (rnd(z + 3) - .5) * base * .5 : 0; if (wa < 0) break; if (gl) { put(o.s, cx + d, y, 1, .75 * out, '#ff2040'); put(o.s, cx - d, y, 1, .75 * out, '#20e0ff'); } put(gl && wa < .2 ? [...o.s].map((q, m) => rnd(z + m) < .5 ? '#%&/\\$@!?'[Math.floor(rnd(z + m * 3) * 9)] : q).join('') : o.s, cx + d * .3, y, 1, out, wc); break; }
            case 'stretch': { const a = spring(wa / .75), e = now ? re * (au.bass * .28 + au.vocal * .1) : 0; put(o.s, cx, y, 1, ease(wa / .08) * out, wc, 0, 0, Math.max(.05, a) * (1 + e * .35) * (out + (1 - out) * 1.6), (2 - a) * (1 + e) * (.2 + .8 * out)); break; }
            case 'giant': break; case 'stack': put(o.s, cx, y, spring(wa / .4), ease(wa / .08) * out, wc); break;
            case 'scatter': { const X = (rnd(o.j * 7 + idx * 31) - .5) * W * .8, Y = (rnd(o.j * 13 + idx * 17) - .5) * h * .5; put(o.s, X, Y, .7 + rnd(o.j + idx) * 1.1, ease(wa / .12) * out, wc, (rnd(o.j + 5) - .5) * .7); break; }
            case 'pulse': put(o.s, cx, y, 1 + (au.beat * .16 + au.kick * .1) * Math.max(.3, re), ease(age / .2) * out, wc); break;
            default: put(o.s, cx, y, 1, out, wc);
          } g += chars.length; x += o.m + spw; } y += lh; } return rows.length * lh; };
    const L = this.lines[i];
    if (st === 'giant' && L) { let o = null; L.w.forEach((q, j) => { if (q.t <= t) o = { ...q, j, n: L.w[j + 1]?.t ?? L.e }; }); if (o && t < L.e) { const s = cap(o.s), m = meas(s), k = Math.min(6, W / m), a = spring((t - o.t) / .4); put(s, 0, 0, k * (.7 + .3 * a) * (1 + re * au.kick * .08), 1, o.j % 2 ? act : col); } }
    else if (st === 'marquee' && L) { const s = cap(L.l), m = meas(s), D = Math.max(1, L.e - L.t), p = (t - L.t) / D; const X = W / 2 + m / 2 - (W + m) * p; put(s, X, 0, 1, 1, col); }
    else if (st === 'circle' && L) { const s = [...cap(L.l) + ' • '], m = s.reduce((a, q) => a + meas(q), 0), R = Math.max(W * .42, m / 6.283); let a0 = -Math.PI / 2 + t * .35; const f = Math.max(1, Math.floor(6.283 * R / m)); for (let q = 0; q < f; q++) for (const ch of s) { const d = meas(ch) / R; a0 += d / 2; put(ch, Math.cos(a0) * R, Math.sin(a0) * R, 1 + re * au.bass * .15, ease((t - L.t) / .4) * cl((L.e - t) / .3), col, a0 + Math.PI / 2); a0 += d / 2; } }
    else { const lh = base * E['lyr.leading'] * 1.3; let cur = L && t < L.e + .01 ? line(L, i, 0, true) : lh; let up = Math.max(cur, lh) / 2, dn = up; const back = st === 'stack' ? Math.max(3, ctx) : ctx; for (let k = 1; k <= back; k++) { const p = this.lines[i - k]; if (p) { const q = lh * .8; up += q; line(p, i - k, -up + q * .3, false); } if (k <= ctx) { const n = this.lines[i + k]; if (n) { const q = lh * .8; dn += q; line(n, i + k, dn - q * .3, false); } } } }
    c.restore();
  }
}
