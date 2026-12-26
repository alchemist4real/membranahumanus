// Two ways out: live recording (MediaRecorder) and frame-by-frame rendering (WebCodecs through Mediabunny).
export const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
export const stamp = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`; };
export class Recorder {
  start(canvas, audio, fps, mbps) { const s = canvas.captureStream(fps); if (audio?.tap) audio.tap.stream.getAudioTracks().forEach(t => s.addTrack(t)); const ty = ['video/mp4;codecs=avc1.640033,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)); this.ext = ty?.includes('mp4') ? 'mp4' : 'webm'; this.parts = []; this.m = new MediaRecorder(s, { mimeType: ty, videoBitsPerSecond: mbps * 1e6, audioBitsPerSecond: 192000 }); this.m.ondataavailable = e => e.data.size && this.parts.push(e.data); this.m.start(1000); this.t0 = performance.now(); }
  stop() { return new Promise(ok => { this.m.onstop = () => { this.m.stream.getVideoTracks().forEach(t => t.stop()); const b = new Blob(this.parts, { type: this.m.mimeType }); this.m = null; ok({ blob: b, ext: this.ext }); }; this.m.stop(); }); }
}
export async function offline({ canvas, frame, audioBuf, from, to, fps, mbps, format, onP, cancelled }) {
  if (!('VideoEncoder' in window)) throw new Error('This browser has no WebCodecs. Use live recording, or open the site in a current Chrome, Edge or Safari.');
  const B = await import('mediabunny'), w = canvas.width, h = canvas.height, mp4 = format === 'mp4', V = mp4 ? ['avc', 'hevc', 'av1'] : ['vp9', 'av1', 'vp8'];
  const vq = new B.Quality({ bitrate: mbps * 1e6 }), aq = new B.Quality({ bitrate: 192000 });
  const vc = await B.getFirstEncodableVideoCodec(V, { width: w, height: h, quality: vq }); if (!vc) throw new Error(`This device cannot encode ${format.toUpperCase()} at ${w}×${h}. Try a smaller size or WebM.`);
  const out = new B.Output({ format: mp4 ? new B.Mp4OutputFormat({ fastStart: 'in-memory' }) : new B.WebMOutputFormat(), target: new B.BufferTarget() }), vs = new B.CanvasSource(canvas, { codec: vc, quality: vq, keyFrameInterval: 2 }); out.addVideoTrack(vs, { frameRate: fps });
  let as = null, clip = null; if (audioBuf) { const ac = await B.getFirstEncodableAudioCodec(mp4 ? ['aac', 'opus', 'mp3'] : ['opus', 'vorbis'], { numberOfChannels: 2, sampleRate: 48000, quality: aq }); if (ac) { const d = to - from, oc = new OfflineAudioContext(2, Math.ceil(d * 48000), 48000), s = oc.createBufferSource(); s.buffer = audioBuf; s.connect(oc.destination); s.start(0, from, d); clip = await oc.startRendering(); as = new B.AudioBufferSource({ codec: ac, quality: aq }); out.addAudioTrack(as); } }
  await out.start(); if (as) { as.add(clip).then(() => as.close()); } const N = Math.max(1, Math.round((to - from) * fps)), t0 = performance.now();
  for (let i = 0; i < N; i++) { if (cancelled()) { await out.cancel(); return null; } frame(from + i / fps, 1 / fps, i); await vs.add(i / fps, 1 / fps); if (i % 5 === 0) { onP((i + 1) / N, (performance.now() - t0) / (i + 1) * (N - i - 1) / 1000); await new Promise(r => setTimeout(r)); } }
  vs.close(); await out.finalize(); return { blob: new Blob([out.target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' }), ext: format, silent: !!audioBuf && !as };
}
