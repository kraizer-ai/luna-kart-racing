// Show-data worker (hotfix 2026-12-06). The light fountain (phones and the lite renderer) loads a show file
// whenever the music track changes, for example at the race start. Unpacking the gzip and converting the
// timelines ran on the main thread and froze the race for a moment on phones. This worker does the same
// work off the main thread and hands back the compact arrays the light fountain plays.
self.onmessage = async (ev) => {
  const { id, url, F, N, off } = ev.data || {};
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Show data ${r.status}: ${url}`);
    let buf = await r.arrayBuffer();
    const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
    if (head[0] === 31 && head[1] === 139) {
      if (!self.DecompressionStream) throw new Error('This browser cannot decode the show gzip in a worker');
      buf = await new Response(new Response(buf).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }
    const n = F * N, o = new Float32Array(buf, 0, n * 4), s = new Float32Array(buf, off, n * 4);
    const c = { h: new Uint8Array(n), tilt: new Int8Array(n), pan: new Int16Array(n), spread: new Uint8Array(n), rgb: new Uint8Array(n * 3), F, N };
    for (let t = 0; t < n; t++) {
      c.h[t] = Math.min(255, Math.round(o[t * 4] * 6));
      c.tilt[t] = Math.max(-127, Math.min(127, Math.round(o[t * 4 + 1])));
      c.pan[t] = Math.round(o[t * 4 + 2]);
      c.spread[t] = Math.min(255, Math.round(Math.abs(o[t * 4 + 3])));
      c.rgb[t * 3] = Math.round(Math.min(1, s[t * 4]) * 255);
      c.rgb[t * 3 + 1] = Math.round(Math.min(1, s[t * 4 + 1]) * 255);
      c.rgb[t * 3 + 2] = Math.round(Math.min(1, s[t * 4 + 2]) * 255);
    }
    self.postMessage({ id, c }, [c.h.buffer, c.tilt.buffer, c.pan.buffer, c.spread.buffer, c.rgb.buffer]);
  } catch (e) {
    self.postMessage({ id, error: String((e && e.message) || e) });
  }
};
