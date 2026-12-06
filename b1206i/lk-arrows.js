/*lk-old-page: hotfix 2026-12-06. Pages since build 12-06f carry a build mark (window.lkPage) and load their scripts from a folder per build, so this file under its old address is only reached by a game page that a browser kept from before. Such a page opens the site's current build by itself: once, never while driving.*/(function(){try{var G=globalThis;if(typeof document==="undefined"||G.lkPage||G.__lkMoved||location.protocol==="file:"||!document.getElementById("playSolo"))return;var cs=document.currentScript;if(!cs||!/\/assets\/lk-[a-z]+\.js|\/como-access\.js/.test(cs.src||""))return;G.__lkMoved=1;var dr=function(){try{var L=G.luna;return!!(L&&L.state&&L.state.driving);}catch(e){return false;}},go=function(){if(dr()){setTimeout(go,3000);return;}fetch("./build.txt?t="+Date.now(),{cache:"no-store"}).then(function(r){return r.ok?r.text():"";}).then(function(t){t=(t||"").trim();if(!/^[0-9a-z-]{4,16}$/.test(t))return;if(dr()){setTimeout(go,3000);return;}try{if(sessionStorage.getItem("lk-build-try")===t)return;sessionStorage.setItem("lk-build-try",t);}catch(e){return;}var u=new URL(location.href);u.searchParams.set("lkv",t);location.replace(u.href);}).catch(function(){});};go();}catch(e){}})();/*/lk-old-page*/
// Proximity arrows (owner's design, 2026-12-06).
// In the four close views (driver's seat, above the seat, right behind, above right behind) a chevron
// points at each kart that is close behind or beside you but not on screen. Nothing shows in the high
// chase view, in menus, while paused, or for karts you can already see.
// Opt-in while it is tried: ?arrows=1 turns it on for this device (remembered), ?arrows=0 turns it off.
(() => {
  const KEY = 'lk.arrows';
  const q = new URLSearchParams(location.search).get('arrows');
  try {
    if (q === '1') localStorage.setItem(KEY, '1');
    if (q === '0') localStorage.removeItem(KEY);
  } catch {}
  let on = q === '1';
  try { on = on || localStorage.getItem(KEY) === '1'; } catch {}
  if (!on || q === '0') return;

  const VIEWS = new Set(['cockpit', 'cockpitUp', 'close', 'closeUp']);
  const SHOW = 15;      // m: start pointing at a kart this close (karts are 1.2 m long; ~1 s at top speed)
  const HIDE = 18;      // m: stop pointing again only beyond this (no flicker at the edge)
  const ORANGE = 6;     // m: closer than this the arrow turns orange
  const RED = 2.5;      // m: right alongside: red
  const HOLD = 300;     // ms: an arrow stays at least this long once shown
  const AHEAD = 2;      // m: only karts level with you or behind (not clearly ahead)
  const LEVEL = 3;      // m: ignore karts on another floor or bridge level
  const MAX = 3;        // arrows on screen at once (nearest first)

  const root = document.createElement('div');
  root.id = 'lkArrows';
  root.setAttribute('aria-hidden', 'true');
  root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:30;overflow:hidden';
  const chevron = '<svg viewBox="0 0 40 24" width="44" height="26" style="display:block">' +
    '<path d="M4 4 L20 19 L36 4" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const pool = [];
  for (let i = 0; i < MAX; i++) {
    const el = document.createElement('div');
    el.innerHTML = chevron;
    el.style.cssText = 'position:absolute;left:0;top:0;width:44px;height:26px;opacity:0;transition:opacity .15s linear;' +
      'filter:drop-shadow(0 0 2px rgba(0,0,0,.9)) drop-shadow(0 1px 4px rgba(0,0,0,.55));will-change:transform,opacity';
    root.appendChild(el);
    pool.push(el);
  }
  const mount = () => document.body.appendChild(root);
  document.body ? mount() : addEventListener('DOMContentLoaded', mount);

  const seen = new Map();   // kart id -> { on, since }
  let V = null, shown = [];
  window.__lkArrows = () => shown.map((a) => ({ id: a.id, d: +a.d.toFixed(1), bearing: Math.round(a.b * 180 / Math.PI) }));

  function pick(now) {
    const L = window.luna, S = L && L.state;
    if (!S || !S.driving || S.paused || !VIEWS.has(S.camera)) return [];
    const me = L.vehicle, cam = L.camera, map = L.remote && L.remote.entries;
    if (!me || !cam || !map || typeof map.values !== 'function') return [];
    V = V || new cam.position.constructor();
    const c = Math.cos(me.yaw), s = Math.sin(me.yaw), out = [];
    for (const e of map.values()) {
      const p = e && e.pose;
      if (!p || !e.shown || e.finished) continue;
      const dx = p.x - me.x, dy = p.y - me.y, d = Math.hypot(dx, dy);
      const was = seen.get(e.id) || { on: false, since: 0 };
      const along = dx * c + dy * s;          // + ahead of you, - behind
      const side = -dx * s + dy * c;          // + to your left, - to your right
      const sameWay = Math.cos((Number.isFinite(p.yaw) ? p.yaw : me.yaw) - me.yaw) > -0.2;
      const level = Math.abs((p.z || 0) - (me.z || 0)) < LEVEL;
      let want = d < (was.on ? HIDE : SHOW) && along < AHEAD && sameWay && level;
      if (want) {
        V.set(p.x, (p.z || 0) + 0.45, -p.y).project(cam);
        if (V.z < 1 && Math.abs(V.x) < 0.92 && Math.abs(V.y) < 0.92) want = false;   // you can see it
      }
      if (!want && was.on && now - was.since < HOLD) want = true;
      if (want !== was.on) { was.on = want; was.since = now; }
      seen.set(e.id, was);
      if (was.on) out.push({ id: e.id, d, b: Math.atan2(side, along) });
    }
    return out.sort((a, b) => a.d - b.d).slice(0, MAX);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    try { shown = pick(now); } catch { shown = []; }
    const W = innerWidth, H = innerHeight;
    const cx = W * 0.5, cy = H * 0.64, rx = Math.min(W * 0.3, 460), ry = H * 0.2;
    for (let i = 0; i < MAX; i++) {
      const el = pool[i], a = shown[i];
      if (!a) { if (el.style.opacity !== '0') el.style.opacity = '0'; continue; }
      const ux = -Math.sin(a.b), uy = -Math.cos(a.b);           // screen direction of the kart
      const x = cx + rx * ux, y = cy + ry * Math.max(uy, -0.2);  // keep arrows in the lower half
      const turn = Math.atan2(uy, ux) * 180 / Math.PI - 90;      // the chevron is drawn pointing down
      el.style.transform = `translate(${(x - 22).toFixed(1)}px,${(y - 13).toFixed(1)}px) rotate(${turn.toFixed(1)}deg)`;
      el.style.color = a.d < RED ? '#ff453a' : a.d < ORANGE ? '#ff9f0a' : '#ffffff';
      el.style.opacity = a.d < ORANGE ? '1' : '0.85';
    }
  }
  requestAnimationFrame(frame);
})();
