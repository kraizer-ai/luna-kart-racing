/*lk-old-page: hotfix 2026-12-06. Pages since build 12-06f carry a build mark (window.lkPage) and load their scripts from a folder per build, so this file under its old address is only reached by a game page that a browser kept from before. Such a page opens the site's current build by itself: once, never while driving.*/(function(){try{var G=globalThis;if(typeof document==="undefined"||G.lkPage||G.__lkMoved||location.protocol==="file:"||!document.getElementById("playSolo"))return;var cs=document.currentScript;if(!cs||!/\/assets\/lk-[a-z]+\.js|\/como-access\.js/.test(cs.src||""))return;G.__lkMoved=1;var dr=function(){try{var L=G.luna;return!!(L&&L.state&&L.state.driving);}catch(e){return false;}},go=function(){if(dr()){setTimeout(go,3000);return;}fetch("./build.txt?t="+Date.now(),{cache:"no-store"}).then(function(r){return r.ok?r.text():"";}).then(function(t){t=(t||"").trim();if(!/^[0-9a-z-]{4,16}$/.test(t))return;if(dr()){setTimeout(go,3000);return;}try{if(sessionStorage.getItem("lk-build-try")===t)return;sessionStorage.setItem("lk-build-try",t);}catch(e){return;}var u=new URL(location.href);u.searchParams.set("lkv",t);location.replace(u.href);}).catch(function(){});};go();}catch(e){}})();/*/lk-old-page*/
// Freeze recorder (opt-in, 2026-12-06).
// ?log=1 turns it on for this device (remembered), ?log=0 turns it off and deletes what it kept.
// Every frame that takes 0.3 s or more is written down with what happened in it: shader programs linked,
// texture and buffer uploads, time spent waiting inside WebGL, karts on screen, JS memory, the race phase
// and (where the browser reports it) the scripts that ran. A small "기록" button at the top left opens the
// list with copy and share buttons. The last three page visits are kept on the device; nothing is sent
// anywhere unless the player shares it. Since the second version each freeze also says how much the
// longest 25 ms heartbeat timer was late (막힘: the main thread was blocked; when it is small while the
// frame was long, the wait was on the GPU side), the draw calls and their time, and where on the course it happened;
// a frame-time table per phase shows the smaller hitches below 0.3 s.
// Third version (12-06e): per freeze also the draw states first drawn and the shader programs first used in it
// (with their names), the time spent in the game's frame callbacks, in three.js render() and in all WebGL
// calls (with the single longest call), the time until the frame was on screen, and the touches; the page
// also notes resize/blur/visibility events and how long the loading screen took to draw everything once.
(() => {
  const FLAG = 'lk.log', DATA = 'lk.log.data', MIN = 300, KEEP = 3;
  const q = new URLSearchParams(location.search).get('log');
  try {
    if (q === '1') localStorage.setItem(FLAG, '1');
    if (q === '0') { localStorage.removeItem(FLAG); localStorage.removeItem(DATA); }
  } catch {}
  let on = q === '1';
  try { on = on || localStorage.getItem(FLAG) === '1'; } catch {}
  if (!on || q === '0') return;

  const now = () => performance.now();
  const ua = navigator.userAgent;
  const L = {
    v: 1, at: Date.now(), ph: [], q: [], fz: [], zoom: [], lost: [], hist: {}, cond: null, ev: [], prime: null,
    dev: {
      os: (ua.match(/Android [\d.]+|iPhone OS [\d_]+|CPU OS [\d_]+|Windows NT [\d.]+|Mac OS X [\d_.]+/) || ['?'])[0].replace(/_/g, '.'),
      br: (ua.match(/SamsungBrowser\/[\d.]+|CriOS\/[\d.]+|EdgA?\/[\d.]+|Firefox\/[\d.]+|Chrome\/[\d.]+|Version\/[\d.]+/) || ['?'])[0],
      scr: `${screen.width}x${screen.height}@${(window.devicePixelRatio || 1).toFixed(2)}`,
      mem: navigator.deviceMemory || null, cores: navigator.hardwareConcurrency || null,
    },
  };
  let store = [];
  try { store = JSON.parse(localStorage.getItem(DATA) || '[]'); } catch {}
  if (!Array.isArray(store)) store = [];
  store = [L, ...store.filter((s) => s && s.v === 1)].slice(0, KEEP);
  let dirty = true;
  const save = () => { if (!dirty) return; dirty = false; try { localStorage.setItem(DATA, JSON.stringify(store)); } catch {} };

  // GPU name, and every WebGL call that compiles, uploads or waits
  const gl = { link: 0, tex: 0, texMB: 0, bufMB: 0, ms: 0, draws: 0, drawMs: 0 };
  try {
    const gc = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type) {
      const c = gc.apply(this, arguments);
      try {
        if (c && !L.dev.gpu && /^webgl/.test(String(type))) {
          const ext = c.getExtension('WEBGL_debug_renderer_info');
          L.dev.gpu = String(c.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : c.RENDERER)).slice(0, 90);
          L.dev.par = (c.getSupportedExtensions() || []).includes('KHR_parallel_shader_compile');
        }
      } catch {}
      return c;
    };
  } catch {}
  const wrap = (p, n, f) => {
    const o = p && p[n];
    if (typeof o !== 'function') return;
    p[n] = function () {
      const t = now();
      try { return o.apply(this, arguments); } finally {
        gl.ms += now() - t;
        if (f) try { f(arguments); } catch {}
      }
    };
  };
  for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
    if (!C) continue;
    const p = C.prototype;
    wrap(p, 'linkProgram', () => { gl.link++; });
    for (const n of ['texImage2D', 'texSubImage2D', 'compressedTexImage2D', 'compressedTexSubImage2D', 'texImage3D', 'texSubImage3D'])
      wrap(p, n, (a) => {
        gl.tex++;
        for (const x of a) {
          if (x && x.byteLength) gl.texMB += x.byteLength / 1048576;
          else if (x && typeof x === 'object' && x.width > 0 && x.height > 0) gl.texMB += (x.width * x.height * 4) / 1048576;
        }
      });
    wrap(p, 'bufferData', (a) => { const b = a[1]; if (b && b.byteLength) gl.bufMB += b.byteLength / 1048576; });
    for (const n of ['getProgramParameter', 'getShaderParameter', 'readPixels', 'finish', 'clientWaitSync', 'getError', 'getParameter',
      'checkFramebufferStatus', 'getUniformLocation', 'getActiveUniform', 'getAttribLocation', 'getActiveAttrib', 'getProgramInfoLog', 'getShaderInfoLog']) wrap(p, n);
    // draw calls: counted and timed apart. On iPhones WebGL runs in a separate GPU process, so a draw call
    // only takes long when that process is behind (for example building a pipeline or uploading).
    for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) {
      const o = p[n];
      if (typeof o !== 'function') continue;
      p[n] = function () { const t = now(); try { return o.apply(this, arguments); } finally { gl.draws++; gl.drawMs += now() - t; } };
    }
  }

  // v3: what each frame did. fr is filled between two recorder ticks and read at the next one.
  const fresh = () => ({ js: 0, rd: 0, gall: 0, maxD: 0, maxN: '', ns: 0, nsN: [], fu: 0, fuN: [], touch: 0, step: null, tickAt: 0 });
  let fr = fresh();
  try {
    const ids = new WeakMap(); let nid = 1;
    const id = (o) => { if (!o) return 0; let v = ids.get(o); if (!v) { v = nid++; ids.set(o, v); } return v; };
    const shName = new WeakMap(), progName = new WeakMap(), used = new WeakSet(), seen = new Set();
    const st = { prog: null, fbo: null, vao: null, blend: false, bf: '', cm: '' };
    const lays = new WeakMap(), defLay = { a: {}, s: '' };
    const lay = () => { if (!st.vao) return defLay; let l = lays.get(st.vao); if (!l) { l = { a: {}, s: '' }; lays.set(st.vao, l); } return l; };
    const touchLay = (loc, k, v) => { const l = lay(); (l.a[loc] ??= {})[k] = v; l.s = null; };
    const layStr = (l) => { if (l.s === null) l.s = Object.keys(l.a).filter((k) => l.a[k].e).map((k) => `${k}=${l.a[k].f}/${l.a[k].d || 0}`).join(';'); return l.s; };
    const C = window.WebGL2RenderingContext;
    if (C) {
      const p = C.prototype;
      const after = (n, f) => { const o = p[n]; if (typeof o !== 'function') return; p[n] = function () { const r = o.apply(this, arguments); try { f(arguments, this); } catch {} return r; }; };
      after('shaderSource', (a) => { const src = String(a[1] || ''); const m = /#define SHADER_NAME (.*)/.exec(src) || /#define SHADER_TYPE (.*)/.exec(src); shName.set(a[0], ((m && m[1]) || '').trim().slice(0, 40)); });
      after('attachShader', (a) => { const n = shName.get(a[1]); if (n && !progName.get(a[0])) progName.set(a[0], n); });
      after('useProgram', (a) => {
        st.prog = a[0];
        if (a[0] && !used.has(a[0])) { used.add(a[0]); fr.fu++; if (fr.fuN.length < 10) fr.fuN.push(progName.get(a[0]) || '?'); }
      });
      after('bindFramebuffer', (a, g) => { if (a[0] === g.FRAMEBUFFER || a[0] === g.DRAW_FRAMEBUFFER) st.fbo = a[1]; });
      after('bindVertexArray', (a) => { st.vao = a[0]; });
      after('enable', (a, g) => { if (a[0] === g.BLEND) st.blend = true; });
      after('disable', (a, g) => { if (a[0] === g.BLEND) st.blend = false; });
      after('blendFunc', (a) => { st.bf = `${a[0]},${a[1]}`; });
      after('blendFuncSeparate', (a) => { st.bf = `${a[0]},${a[1]},${a[2]},${a[3]}`; });
      after('colorMask', (a) => { st.cm = `${+a[0]}${+a[1]}${+a[2]}${+a[3]}`; });
      after('vertexAttribPointer', (a) => touchLay(a[0], 'f', `${a[1]}x${a[2]}${a[3] ? 'n' : ''}s${a[4]}o${a[5]}`));
      after('vertexAttribIPointer', (a) => touchLay(a[0], 'f', `${a[1]}x${a[2]}Is${a[3]}o${a[4]}`));
      after('enableVertexAttribArray', (a) => touchLay(a[0], 'e', 1));
      after('disableVertexAttribArray', (a) => touchLay(a[0], 'e', 0));
      after('vertexAttribDivisor', (a) => touchLay(a[0], 'd', a[1]));
      for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) {
        after(n, (a) => {
          const k = `${id(st.prog)}|${a[0]}|${layStr(lay())}|${id(st.fbo)}|${st.blend ? st.bf : '-'}|${st.cm}`;
          if (seen.has(k)) return;
          seen.add(k); fr.ns++;
          if (fr.nsN.length < 10) fr.nsN.push(progName.get(st.prog) || '?');
        });
      }
    }
    // every WebGL call, timed (outermost wrapper): total per frame and the longest single call
    for (const K of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
      if (!K) continue;
      const p = K.prototype;
      for (const n of Object.getOwnPropertyNames(p)) {
        if (n === 'constructor') continue;
        const d = Object.getOwnPropertyDescriptor(p, n);
        if (!d || typeof d.value !== 'function') continue;
        const o = d.value;
        p[n] = function () {
          const t = now();
          try { return o.apply(this, arguments); } finally {
            const x = now() - t;
            fr.gall += x;
            if (x > fr.maxD) { fr.maxD = x; fr.maxN = n; }
          }
        };
      }
    }
  } catch {}
  addEventListener('touchstart', () => { fr.touch++; }, { passive: true, capture: true });
  const note = (n) => { L.ev.push([Math.round(now()), n]); if (L.ev.length > 60) L.ev.shift(); dirty = true; };
  for (const n of ['resize', 'blur', 'focus', 'pagehide', 'pageshow', 'orientationchange']) addEventListener(n, () => note(n), true);
  document.addEventListener('visibilitychange', () => note(document.visibilityState), true);
  const mc = new MessageChannel();
  let stepFor = null;
  mc.port1.onmessage = () => { if (stepFor) stepFor.step = now() - stepFor.tickAt; };

  // the game's own frame time (requestAnimationFrame callbacks) and a heartbeat that shows whether the
  // main thread was blocked (heartbeat late) or free while no frame came (heartbeat on time: GPU side)
  // The recorder's own tick is queued ahead of every other callback of the next frame, so the work of a frame
  // is counted in the gap that it delayed. Where the browser reports long animation frames (Chrome) the game's
  // callbacks stay unwrapped, so that report still names the game's own functions.
  // Every request for a frame also queues a recorder tick in front of it; ticks after the first in a frame
  // return at once (same frame time), so the first callback of every frame is the recorder's and the work of
  // a frame is counted in the gap it delayed. The game's own callbacks are passed on untouched.
  let lastT = -1;
  const raf = window.requestAnimationFrame.bind(window);
  let tick = null;
  const run = (t) => { if (t !== lastT) { lastT = t; tick(t); } };
  try {
    // the game's callbacks are timed only where the browser cannot name them itself (Safari): where it reports
    // long animation frames (Chrome) a wrapper would make every report point at this file instead of the game
    let loaf = false;
    try { loaf = (PerformanceObserver.supportedEntryTypes || []).includes('long-animation-frame'); } catch {}
    window.requestAnimationFrame = function (cb) {
      if (tick) raf(run);
      if (loaf || typeof cb !== 'function') return raf(cb);
      return raf((t) => { const s = now(); try { return cb(t); } finally { fr.js += now() - s; } });
    };
  } catch {}
  const hb = { last: now(), max: 0 };
  const beat = () => { const t = now(); const g = t - hb.last; if (g > hb.max) hb.max = g; hb.last = t; setTimeout(beat, 25); };
  setTimeout(beat, 25);

  // which scripts ran in long frames (Chrome/Android only; Safari does not report this)
  const lo = [];
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.duration < 150) continue;
        lo.push({
          a: e.startTime, d: e.duration,
          s: (e.scripts || []).map((s) => [
            s.sourceFunctionName || String(s.invoker || '').split('/').pop().slice(0, 40) || '?',
            (s.sourceURL || '').split('/').pop().split('?')[0], s.sourceCharPosition, Math.round(s.duration),
          ]),
        });
        if (lo.length > 300) lo.shift();
      }
    }).observe({ type: 'long-animation-frame', buffered: true });
  } catch {}
  const fill = () => {
    const t = now();
    for (const f of L.fz) {
      if (f.fns || t - (f.a + f.d) < 800) continue;
      const m = {};
      for (const x of lo) if (x.a + x.d >= f.a - 30 && x.a <= f.a + f.d)
        for (const [fn, url, pos, ms] of x.s) { const k = `${fn}@${url}${pos >= 0 ? ':' + pos : ''}`; m[k] = (m[k] || 0) + ms; }
      f.fns = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v}ms`);
      dirty = true;
    }
  };

  const phase = () => {
    try {
      const g = window.luna;
      if (!g) return 'loading';
      const n = g.race && g.race.phase && g.race.phase.name;
      if (n) return n;
      const app = document.getElementById('app');
      if (app && app.classList.contains('racing')) return 'race';
      return g.state.driving ? 'drive' : 'menu';
    } catch { return '?'; }
  };
  const snap = () => {
    const s = { link: gl.link, tex: gl.tex, texMB: gl.texMB, bufMB: gl.bufMB, ms: gl.ms, draws: gl.draws, drawMs: gl.drawMs, progs: 0, geo: 0, karts: -1, shown: 0 };
    try {
      const r = window.luna.renderer;
      s.progs = (r.info.programs || []).length;
      s.geo = r.info.memory.geometries;
      const e = window.luna.remote.entries;
      s.karts = e.size;
      for (const x of e.values()) if (x && x.shown) s.shown++;
    } catch {}
    return s;
  };

  let btn = null;
  const badge = () => { if (btn) btn.textContent = `기록 ${L.fz.length}`; };
  let last = 0, prev = null, cur = null, qs = null;
  tick = (t) => {
    const p = phase();
    if (p !== cur) {
      cur = p; L.ph.push([Math.round(t), p]); if (L.ph.length > 80) L.ph.shift(); dirty = true;
      try { const c = window.luna.conditions; L.cond = `${c.weather}/${c.time}`; } catch {}
      if (!L.build && globalThis.lkBuild) L.build = globalThis.lkBuild;
      if (!L.page && window.lkPage) L.page = window.lkPage;
      if (!L.open) try {
        const net = (e) => (e && e.transferSize > 0 ? '서버' : e && e.transferSize === 0 ? '폰 저장본' : '?');
        const n = performance.getEntriesByType('navigation')[0];
        const m = performance.getEntriesByType('resource').find((r) => /\/main-[^/]*\.js/.test(r.name));
        const v = new URLSearchParams(location.search).get('lkv');
        if (m || p !== 'loading') L.open = `${n ? n.type : '?'} · 페이지 ${net(n)} · 게임 파일 ${m ? m.name.split('/').slice(-2, -1)[0] + ' ' + net(m) : '?'}${navigator.standalone ? ' · 홈 화면 앱' : ''}${v ? ' · lkv=' + v.slice(0, 12) : ''}`;
      } catch {}
    }
    try {
      const s = window.luna && window.luna.state;
      if (s) {
        const v = `${s.quality}/${s.resolution}`;
        if (v !== qs) { qs = v; L.q.push([Math.round(t), v]); dirty = true; }
        if (!L.dev.cv) { const c = window.luna.renderer.domElement; L.dev.cv = `${c.width}x${c.height}`; }
      }
    } catch {}
    try {
      const r = window.luna && window.luna.renderer;
      if (r && !r.__lkRender) {
        const o = r.render;
        r.render = function () { const t0 = now(); try { return o.apply(this, arguments); } finally { fr.rd += now() - t0; } };
        r.__lkRender = 1;
      }
      const P = globalThis.lkPrimes;
      if (P && P.length && P[P.length - 1].ms && (!L.prime || L.prime.length !== P.length)) { L.prime = P.map((x) => ({ ...x })); dirty = true; }
    } catch {}
    const s = snap();
    const tn = now();
    const beatMax = Math.max(hb.max, tn - hb.last);   // a heartbeat still overdue now also counts
    hb.max = 0;
    hb.last = tn;
    if (prev && last && document.visibilityState === 'visible') {
      const d = t - last;
      // frame times per phase: how smooth play is between the big freezes
      const h = (L.hist[p] ??= [0, 0, 0, 0, 0, 0, 0]);
      h[d < 25 ? 0 : d < 40 ? 1 : d < 70 ? 2 : d < 120 ? 3 : d < 200 ? 4 : d < 300 ? 5 : 6]++;
      if (d >= MIN) {
        let pos = null;
        try { const v = window.luna.vehicle; pos = { s: Math.round(v.s), kmh: Math.round(Math.abs(v.speed) * 3.6), cam: window.luna.state.camera }; } catch {}
        L.fz.push({
          a: Math.round(t - d), d: Math.round(d), p,
          link: s.link - prev.link, progs: s.progs - prev.progs, tex: s.tex - prev.tex,
          texMB: +(s.texMB - prev.texMB).toFixed(1), bufMB: +(s.bufMB - prev.bufMB).toFixed(1), ms: Math.round(s.ms - prev.ms),
          draws: s.draws - prev.draws, drawMs: Math.round(s.drawMs - prev.drawMs), hb: Math.round(beatMax), pos,
          geo: s.geo - prev.geo, karts: s.karts, shown: s.shown,
          heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
          zoom: window.visualViewport ? +window.visualViewport.scale.toFixed(2) : null, fns: null,
          js: Math.round(fr.js), rd: Math.round(fr.rd), gall: Math.round(fr.gall), maxN: fr.maxN, maxD: Math.round(fr.maxD),
          step: fr.step === null ? null : Math.round(fr.step), ns: fr.ns, nsN: fr.nsN, fu: fr.fu, fuN: fr.fuN, touch: fr.touch,
        });
        if (L.fz.length > 120) L.fz.shift();
        badge();
      }
      dirty = true;
    }
    last = t;
    prev = s;
    fr = fresh();
    fr.tickAt = now();
    stepFor = fr;
    try { mc.port2.postMessage(0); } catch {}
    raf(run);
  };
  raf(run);

  try {
    const vv = window.visualViewport;
    let big = false;
    vv.addEventListener('resize', () => {
      const b = vv.scale > 1.01;
      if (b !== big) { big = b; L.zoom.push([Math.round(now()), +vv.scale.toFixed(2)]); if (L.zoom.length > 40) L.zoom.shift(); dirty = true; }
    });
  } catch {}
  addEventListener('webglcontextlost', () => { L.lost.push(Math.round(now())); dirty = true; }, true);
  setInterval(() => { fill(); save(); }, 2000);
  addEventListener('pagehide', () => { fill(); dirty = true; save(); });

  const sec = (ms) => (ms / 1000).toFixed(1);
  const text = (S) => {
    const o = [];
    o.push(`루나 카트 멈춤 기록 · ${new Date(S.at).toLocaleString('ko-KR')} · 빌드 ${S.build || '수정 전 파일'}${S.page && S.page !== S.build ? ' (페이지 ' + S.page + ')' : ''}`);
    o.push(`기기: ${S.dev.os} · ${S.dev.br} · GPU ${S.dev.gpu || '?'} · 병렬컴파일 ${S.dev.par ? 'O' : 'X'} · 화면 ${S.dev.scr} · 캔버스 ${S.dev.cv || '?'} · 메모리 ${S.dev.mem || '?'}GB · 코어 ${S.dev.cores || '?'}`);
    if (S.open) o.push(`열기: ${S.open}`);
    o.push(`그래픽: ${S.q.map(([t, v]) => `${sec(t)}s ${v}`).join(', ') || '?'}`);
    o.push(`단계: ${S.ph.map(([t, p]) => `${sec(t)}s ${p}`).join(', ')}${S.cond ? ` · 조건 ${S.cond}` : ''}`);
    const B = ['~25', '~40', '~70', '~120', '~200', '~300', '300+'];
    for (const [p, h] of Object.entries(S.hist || {})) if (h.some((n) => n > 0)) o.push(`프레임 ${p} (ms): ${h.map((n, i) => `${B[i]} ${n}`).join(' · ')}`);
    if (S.lost.length) o.push(`그래픽 끊김: ${S.lost.map(sec).join('s, ')}s`);
    if (S.zoom.length) o.push(`화면 확대: ${S.zoom.map(([t, z]) => `${sec(t)}s x${z}`).join(', ')}`);
    for (const x of Array.isArray(S.prime) ? S.prime : S.prime ? [S.prime] : []) o.push(`미리 그리기 ${sec(x.at || 0)}s: ${sec(x.ms)}초 · ${x.objects}개${x.variants ? ' · 변형 ' + x.variants : ''}${x.path ? ' · ' + x.path : ''}${x.lazy ? ' · 안 풀린 조각 재질 ' + x.lazy : ''} · 오래 걸린 부분 ${(x.slowest || []).map(([n, ms]) => `${n} ${sec(ms)}초`).join(', ')}${x.error ? ' · 오류 ' + x.error : ''}`);
    if (S.ev && S.ev.length) o.push(`이벤트: ${S.ev.map(([t, n]) => `${sec(t)}s ${n}`).join(', ')}`);
    o.push(`멈춤 ${S.fz.length}번 (0.3초 이상 · 페이지 연 뒤 초 [단계 +초]):`);
    for (const f of S.fz) {
      const ps = S.ph.filter(([t]) => t <= f.a).slice(-1)[0];
      const x = f.hb === undefined ? '' : ` · 막힘 ${f.hb}ms · 그리기 ${f.draws}회 ${f.drawMs}ms${f.pos && f.p !== 'menu' && f.p !== 'loading' ? ` · ${f.pos.s}m ${f.pos.kmh}km/h ${f.pos.cam}` : ''}`;
      o.push(` ${sec(f.a)}s [${f.p} +${ps ? sec(f.a - ps[0]) : '?'}] ${sec(f.d)}초${x} · 셰이더 ${f.link}(새 ${f.progs}) · 텍스처 ${f.tex}회 ${f.texMB}MB · 버퍼 ${f.bufMB}MB · GL ${f.ms}ms · 지오 ${f.geo >= 0 ? '+' : ''}${f.geo}${f.karts >= 0 ? ` · 카트 ${f.shown}/${f.karts}` : ''} · 힙 ${f.heap ?? '?'}MB${f.zoom > 1.01 ? ' · 확대 x' + f.zoom : ''}${f.fns && f.fns.length ? ' · ' + f.fns.join(', ') : ''}${f.gall === undefined ? '' : ` · 새 그림 ${f.ns}${f.nsN.length ? '(' + f.nsN.join(', ') + ')' : ''} · 첫 사용 ${f.fu}${f.fuN.length ? '(' + f.fuN.join(', ') + ')' : ''} · 게임 ${f.js === null || f.js === undefined ? '?' : f.js}ms · 렌더 ${f.rd}ms · GL전체 ${f.gall}ms(최대 ${f.maxN || '-'} ${f.maxD}ms) · 화면까지 ${f.step ?? '?'}ms · 터치 ${f.touch}`}`);
    }
    return o.join('\n');
  };

  const mount = () => {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.style.cssText = 'position:fixed;top:6px;left:6px;z-index:60;font:600 12px/1 system-ui,sans-serif;color:#fff;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.4);border-radius:12px;padding:6px 9px;touch-action:manipulation;user-select:none;-webkit-user-select:none';
    badge();
    const panel = document.createElement('div');
    panel.style.cssText = 'position:fixed;inset:4vh 4vw;z-index:61;display:none;flex-direction:column;gap:8px;background:rgba(12,14,18,.96);color:#e9eef2;border:1px solid rgba(255,255,255,.25);border-radius:12px;padding:10px;box-sizing:border-box';
    const pre = document.createElement('pre');
    pre.style.cssText = 'flex:1;margin:0;overflow:auto;white-space:pre-wrap;word-break:break-all;font:11px/1.45 ui-monospace,Menlo,Consolas,monospace;user-select:text;-webkit-user-select:text';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;justify-content:flex-end';
    const show = () => { fill(); save(); pre.textContent = store.map(text).join('\n\n— 이전 기록 —\n'); panel.style.display = 'flex'; };
    const mk = (label, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = 'font:600 13px system-ui,sans-serif;padding:8px 14px;border-radius:9px;border:1px solid rgba(255,255,255,.35);background:#24303a;color:#fff';
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); });
      row.append(b);
    };
    mk('복사', async (b) => {
      let ok = false;
      try { await navigator.clipboard.writeText(pre.textContent); ok = true; } catch {}
      if (!ok) {
        try {
          const r = document.createRange();
          r.selectNodeContents(pre);
          const sel = getSelection();
          sel.removeAllRanges();
          sel.addRange(r);
          ok = document.execCommand('copy');
        } catch {}
      }
      b.textContent = ok ? '복사됨' : '길게 눌러 복사';
      setTimeout(() => { b.textContent = '복사'; }, 2000);
    });
    if (navigator.share) mk('공유', () => { navigator.share({ title: '루나 카트 멈춤 기록', text: pre.textContent }).catch(() => {}); });
    mk('지우기', () => { L.fz.length = 0; store = [L]; dirty = true; save(); badge(); show(); });
    mk('닫기', () => { panel.style.display = 'none'; });
    btn.addEventListener('click', (e) => { e.stopPropagation(); show(); });
    panel.append(pre, row);
    document.body.append(btn, panel);
    window.__lkLog = () => store.map(text).join('\n\n— 이전 기록 —\n');
  };
  document.body ? mount() : addEventListener('DOMContentLoaded', mount);
})();
