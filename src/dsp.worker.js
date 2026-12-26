import { analyze } from './dsp.js';
onmessage = e => { const { L, R, sr } = e.data; const r = analyze(L, R, sr, p => postMessage({ p })); postMessage({ r }, Object.values(r.env).map(a => a.buffer)); };
