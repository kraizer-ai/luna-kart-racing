// The start show (hotfix 12-06j; owner, 2026-12-06: "연습경기나 멀티 플레이에서도 주위 10-15초는 맵 보여주고 준비동작들
// 보여주면서 로딩 타임 가지고 바로 시작하는거 어때? 지금 처럼 30초 자유주행 없이 바로 시작", then "혼자 달리기부터").
//
// A race alone against computer karts no longer opens with 30 s of free driving:
//   - as soon as the computer karts are in, the page's own race room is moved on to the grid (net.skip);
//   - the first grid of a session lasts 12 s: the camera flies along the first stretch of the course (4.4 s),
//     looks at the grid from ahead (1.9 s), comes down from behind it into the driver's own view (2.7 s), then the
//     lamps count 3-2-1 as always; every shot stays over the road, so no wall or railing is flown through;
//     any key or a touch skips the show and goes to the lamps (owner, while it was built: "초반 인트로 넘기기 기능도
//     넣어주면됨"); the card at the bottom says so;
//   - the next races of the same session start from the usual 4.5 s grid, right after the results.
// Nothing is driven during the show: the grid holds every kart, as it always did.
// A race against a ghost is not touched (it starts at once since 12-06i); rooms and the public lobby are not either
// (their times are the server's). The glass ribbon course gets no camera show (its floor is not a flat road), only
// the short grid. `?intro=0` turns the camera show off on this device (`?intro=1` back on); so does the system's
// "reduce motion" setting. If anything here fails the show switches itself off and the game goes on as before.
(function () {
  'use strict';
  var G = globalThis;
  if (typeof document === 'undefined' || G.lkIntro) return;
  var SHOW_MS = 12000, FLY_MS = 4400, FRONT_MS = 1900, REAR_MS = 2700, BLEND_MS = 1300, NEXT_MS = 4500, SKIP_LEFT_MS = 3300;
  var S = { dead: false, armed: false, want: false, expected: 0, net: null, races: 0, phase: -1, show: null, fadeAt: 0 };
  G.lkIntro = S;

  try {
    var q = new URLSearchParams(location.search).get('intro');
    if (q === '0' || q === '1') localStorage.setItem('lk-intro', q);
  } catch (e) {}
  function wantShow() {
    try { if (localStorage.getItem('lk-intro') === '0') return false; } catch (e) {}
    try { if (G.matchMedia && G.matchMedia('(prefers-reduced-motion: reduce)').matches) return false; } catch (e) {}
    return true;
  }
  function fail(e) { S.dead = true; S.armed = false; try { endShow(); } catch (e2) {} try { console.warn('lk-intro off:', e && e.message ? e.message : e); } catch (e3) {} }

  // ---- what the main script asks when it opens a session (null: not a solo session) ----
  G.lkSoloTiming = function (setup, info) {
    try {
      S.armed = false; S.net = null; S.races = 0; S.phase = -1; endShow();
      if (S.dead || !setup || setup.opponent === 'ghost' || (info && (info.preview || info.testDrive))) return undefined;
      var L = G.luna, ribbon = !!(L && L.course && L.course.ribbon), n = null;
      try { n = new URLSearchParams(location.search).get('cpu'); } catch (e) {}
      S.expected = ribbon ? 0 : Math.max(0, Math.min(7, Number(n != null ? n : setup.count) || 0));
      S.want = wantShow() && !ribbon;
      S.armed = true;
      return S.want ? { gridMs: SHOW_MS } : undefined;
    } catch (e) { fail(e); return undefined; }
  };

  // ---- the page parts ----
  var card = null, map = null, styled = false;
  function style() {
    if (styled) return; styled = true;
    var c = document.createElement('style');
    c.textContent =
      '#driveHud,#touchControls{transition:opacity .3s}' +
      // (not while paused: the pause menu is part of the race screen)
      '#app.lk-intro:not(.paused) #driveHud,#app.lk-intro:not(.paused) #touchControls,#app.lk-intro .show-player,#app.lk-intro #ghostGap,' +
      // the player's own tag is placed for the game's own camera, not for the show's
      '#app.lk-intro #nameLabels .kart-label.me,#app.lk-intro #nameLabels .drift-meter{opacity:0!important}' +
      '#lkIntroCard{position:absolute;left:0;right:0;bottom:0;z-index:3;pointer-events:none;padding:14vh 6vw calc(env(safe-area-inset-bottom,0px) + 5vh);' +
      'background:linear-gradient(to top,rgba(4,10,12,.78),rgba(4,10,12,.42) 45%,rgba(4,10,12,0));color:#fff;text-align:center;' +
      'font-family:Inter,Pretendard,"Segoe UI","Malgun Gothic",system-ui,sans-serif;text-shadow:0 2px 10px rgba(0,0,0,.7);opacity:0;transition:opacity .35s}' +
      '#lkIntroCard.on{opacity:1}' +
      '#lkIntroCard canvas{display:block;margin:0 auto .9em;width:clamp(78px,16vmin,150px);height:clamp(78px,16vmin,150px);filter:drop-shadow(0 2px 8px rgba(0,0,0,.6))}' +
      '#lkIntroCard small{display:block;font-size:clamp(11px,1.5vmin,15px);font-weight:700;letter-spacing:.32em;opacity:.78;margin-bottom:.5em}' +
      '#lkIntroCard b{display:block;font-size:clamp(26px,5.4vmin,58px);font-weight:800;line-height:1.12;letter-spacing:-.01em}' +
      '#lkIntroCard span{display:block;margin-top:.5em;font-size:clamp(14px,2.3vmin,24px);font-weight:600;opacity:.94}' +
      '#lkIntroCard em{display:inline-block;margin-top:1.3em;padding:.5em 1.1em;border-radius:999px;background:rgba(255,255,255,.14);' +
      'font-style:normal;font-size:clamp(12px,1.7vmin,16px);font-weight:600;opacity:.92}';
    document.head.appendChild(c);
  }
  function showCard(L) {
    style();
    var app = document.getElementById('app'); if (!app) return;
    if (!card) {
      card = document.createElement('div'); card.id = 'lkIntroCard'; card.setAttribute('aria-hidden', 'true');
      map = document.createElement('canvas'); map.width = map.height = 300; card.appendChild(map);
      card.appendChild(document.createElement('small')); card.appendChild(document.createElement('b'));
      card.appendChild(document.createElement('span')); card.appendChild(document.createElement('em'));
      app.appendChild(card);
    }
    var info = L.courseInfo || {}, laps = Number(L.race && L.race.laps) || Number(info.laps) || 1;
    var n = 0; try { L.net.players.forEach(function (p) { if (p && p.cpu) n++; }); } catch (e) {}
    try { drawMap(map, L.course, L.vehicle.s); map.style.display = ''; } catch (e) { map.style.display = 'none'; }
    card.children[1].textContent = 'COURSE';
    card.children[2].textContent = info.name || '';
    card.children[3].textContent = laps + '바퀴' + (n ? ' · 상대 ' + n + '대' : '');
    card.children[4].textContent = L.state && L.state.touch ? '화면을 누르면 건너뛰기' : '아무 키나 누르면 건너뛰기';
    app.classList.add('lk-intro');
    void card.offsetWidth; card.classList.add('on');
  }
  // the whole course from above (north up), the start marked
  function drawMap(cv, c, s0) {
    var pts = c.points, n = pts.length, g = cv.getContext('2d'), W = cv.width, H = cv.height, i, p;
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, step = Math.max(1, Math.floor(n / 600));
    for (i = 0; i < n; i += step) { p = pts[i]; if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    var pad = 24, k = Math.min((W - 2 * pad) / Math.max(1, x1 - x0), (H - 2 * pad) / Math.max(1, y1 - y0));
    var X = function (x) { return W / 2 + (x - (x0 + x1) / 2) * k; }, Y = function (y) { return H / 2 - (y - (y0 + y1) / 2) * k; };
    var path = function () { g.beginPath(); for (i = 0; i < n; i += step) { p = pts[i]; if (i) g.lineTo(X(p[0]), Y(p[1])); else g.moveTo(X(p[0]), Y(p[1])); } if (c.closed !== false) g.closePath(); };
    g.clearRect(0, 0, W, H); g.lineJoin = g.lineCap = 'round';
    path(); g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 14; g.stroke();
    path(); g.strokeStyle = '#fff'; g.lineWidth = 6; g.stroke();
    var a = c.at(s0);
    g.beginPath(); g.arc(X(a.x), Y(a.y), 11, 0, 6.3); g.fillStyle = '#ff5a3c'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
  }
  function fadeBlink(ms) {
    var f = document.getElementById('fade'); if (!f) return;
    f.classList.add('on'); var at = S.fadeAt = Date.now();
    setTimeout(function () { if (S.fadeAt === at) f.classList.remove('on'); }, ms || 200);
  }
  function endShow() {
    if (!S.show) return;
    S.show = null;
    var app = document.getElementById('app'); if (app) app.classList.remove('lk-intro');
    if (card) card.classList.remove('on');
  }

  // ---- the camera ----
  var ease = function (x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
  var mix = function (a, b, t) { return a + (b - a) * t; };
  var gp = null, gq = null;   // the game's own camera this frame (made from the camera's own vectors: no three.js here)
  function startShow(L, ph) {
    var c = L.course;
    if (!c || typeof c.at !== 'function' || !(c.length > 100)) return false;
    S.show = { go: ph.go, cut: false, cut2: false, endCut: false, skipped: false };
    if (!gp) { gp = L.camera.position.clone(); gq = L.camera.quaternion.clone(); }
    showCard(L);
    return true;
  }
  function showFrame(L, now, clear) {
    var W = S.show, cam = L.camera, c = L.course, v = L.vehicle, t = SHOW_MS - (W.go - now);
    if (t >= FLY_MS + FRONT_MS + REAR_MS) { endShow(); return; }
    gp.copy(cam.position); gq.copy(cam.quaternion);
    var len = c.length, s0 = v.s, wrap = function (s) { return c.closed === false ? Math.max(0, Math.min(len - 1, s)) : ((s % len) + len) % len; };
    // how much room there is above the road (the game's own clearance of the course; 12 m where none is written)
    var room = function (s1, s2) { var r = 12; try { if (typeof clear === 'function') r = clear(wrap(s1), wrap(s2)); } catch (e) {} return Number.isFinite(r) ? r : 12; };
    var ex, ey, ez, lx, ly, lz, w = 0, lens = 0;
    if (t < FLY_MS) {
      // 1. along the first stretch: the road ahead, from above
      var u = t / FLY_MS, s = s0 + 10 + 150 * ease(u), a = c.at(wrap(s)), b = c.at(wrap(s + 20));
      var h = Math.max(1.1, Math.min(3.0 + 1.5 * Math.sin(Math.PI * u), room(s - 4, s + 8) - 0.7));
      ex = a.x; ey = (a.z || 0) + h; ez = -a.y; lx = b.x; ly = (b.z || 0) + 0.5; lz = -b.y;
      if (!W.cut && t > FLY_MS - 140) { W.cut = true; fadeBlink(300); }
    } else {
      // the grid: every kart on it, measured along the way the player's kart faces
      var k = L.kart.group.position, yaw = v.yaw, fx = Math.cos(yaw), fz = -Math.sin(yaw), sx = fz, sz = -fx, front = 0, back = 0;
      try { L.remote.entries.forEach(function (e) { var g = e && e.kart && e.kart.group; if (!g || !g.visible) return; var d = (g.position.x - k.x) * fx + (g.position.z - k.z) * fz; if (Math.abs(d) < 40) { if (d > front) front = d; if (d < back) back = d; } }); } catch (e) {}
      var top = room(s0 + back - 8, s0 + front + 8);
      if (t < FLY_MS + FRONT_MS) {
        // 2. from ahead of the grid, looking back at the karts, moving in
        var p = ease((t - FLY_MS) / FRONT_MS), d1 = front + mix(6.2, 4.8, p), side = mix(0.55, -0.45, p), up1 = Math.min(mix(0.95, 0.8, p), top - 0.4);
        lens = Math.min(cam.fov, Math.max(36, 2 * Math.atan(Math.tan(0.44) / (cam.aspect || 1.6)) * 57.2958));
        ex = k.x + d1 * fx + side * sx; ey = k.y + up1; ez = k.z + d1 * fz + side * sz;
        lx = k.x + (front + back) * 0.5 * fx; ly = k.y + 0.32; lz = k.z + (front + back) * 0.5 * fz;
        if (!W.cut2 && t > FLY_MS + FRONT_MS - 140) { W.cut2 = true; fadeBlink(300); }
      } else {
        // 3. from behind and above the grid, coming down into the driver's own view
        var p2 = ease((t - FLY_MS - FRONT_MS) / REAR_MS), d2 = back - mix(6.0, 3.2, p2), up2 = Math.min(mix(2.9, 1.5, p2), top - 0.4);
        ex = k.x + d2 * fx; ey = k.y + up2; ez = k.z + d2 * fz;
        lx = k.x + (front + 3) * fx; ly = k.y + 0.35; lz = k.z + (front + 3) * fz;
        var seat = L.state.camera === 'cockpit' || L.state.camera === 'cockpitUp';
        if (seat) { if (!W.endCut && t > FLY_MS + FRONT_MS + REAR_MS - 160) { W.endCut = true; fadeBlink(280); } }
        else w = ease((t - (FLY_MS + FRONT_MS + REAR_MS - BLEND_MS)) / BLEND_MS);
      }
    }
    if (![ex, ey, ez, lx, ly, lz].every(Number.isFinite)) return;
    // (the game sets its own lens again on the next frame, before this is called)
    if (lens > 0 && Math.abs(cam.fov - lens) > 0.01) { cam.fov = lens; cam.updateProjectionMatrix(); }
    cam.position.set(ex, ey, ez); cam.up.set(0, 1, 0); cam.lookAt(lx, ly, lz);
    if (w > 0) { cam.position.lerp(gp, w); cam.quaternion.slerp(gq, w); }
    cam.updateMatrixWorld();
    if (L.kart && L.kart.setView) L.kart.setView('chase');
  }
  function skip() {
    var W = S.show, L = G.luna; if (!W || W.skipped || !L || !L.net || L.state.paused) return;
    var left = W.go - L.net.now();
    if (left > SKIP_LEFT_MS + 250) { W.skipped = true; fadeBlink(220); L.net.skip(left - SKIP_LEFT_MS); }
  }
  addEventListener('keydown', function (e) {
    if (!S.show || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.code === 'Escape' || e.code === 'Tab' || /^F\d+$/.test(e.code || '') || /^(Shift|Control|Alt|Meta)/.test(e.code || '')) return;
    try { skip(); } catch (err) { fail(err); }
  }, true);
  addEventListener('pointerdown', function (e) {
    if (!S.show) return;
    var t = e.target;
    if (t && t.closest && t.closest('button,a,input,select,dialog,#settings')) return;
    try { skip(); } catch (err) { fail(err); }
  }, true);

  // ---- every frame, right after the game's own camera ----
  function cpusIn(net) {
    if (!S.expected) return true;
    var n = 0; net.players.forEach(function (p) { if (p && p.cpu) n++; });
    return n >= S.expected;
  }
  function frame(clear) {
    var L = G.luna; if (!L) return;
    if (!S.armed) { if (S.show) endShow(); return; }
    var net = L.net, st = L.state, race = L.race;
    if (!net || !st.driving) { if (S.show) endShow(); return; }
    if (!S.net) S.net = net; else if (S.net !== net) { S.armed = false; endShow(); return; }
    if (!net.solo || typeof net.skip !== 'function') { S.armed = false; endShow(); return; }
    var ph = race.phase; if (!ph) return;
    var now = net.now();
    if (ph.name === 'free') {
      if (S.show) endShow();
      // the computer karts are in: on to the grid (if they never come, the room's own 30 s still end the wait)
      if (!st.paused && ph.until != null && ph.until - now > 120 && cpusIn(net)) net.skip(ph.until - now + 10);
      return;
    }
    if (ph.name === 'grid' && race.state && race.state.racing && ph.go) {
      var left = ph.go - now;
      if (ph.id !== S.phase) {
        S.phase = ph.id; S.races++;
        var shown = S.races === 1 && S.want && left > SHOW_MS - 2000 && startShow(L, ph);
        if (!shown && left > NEXT_MS + 100) net.skip(left - NEXT_MS);
      }
      if (S.show) { if (S.show.go !== ph.go) endShow(); else showFrame(L, now, clear); }
      return;
    }
    if (S.show) endShow();
  }
  G.lkIntroCam = function (dt, clear) { if (S.dead) return; try { frame(clear); } catch (e) { fail(e); } };
})();
