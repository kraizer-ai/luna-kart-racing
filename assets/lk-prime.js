/*lk-old-page: hotfix 2026-12-06. Pages since build 12-06f carry a build mark (window.lkPage) and load their scripts from a folder per build, so this file under its old address is only reached by a game page that a browser kept from before. Such a page opens the site's current build by itself: once, never while driving.*/(function(){try{var G=globalThis;if(typeof document==="undefined"||G.lkPage||G.__lkMoved||location.protocol==="file:"||!document.getElementById("playSolo"))return;var cs=document.currentScript;if(!cs||!/\/assets\/lk-[a-z]+\.js|\/como-access\.js/.test(cs.src||""))return;G.__lkMoved=1;var dr=function(){try{var L=G.luna;return!!(L&&L.state&&L.state.driving);}catch(e){return false;}},go=function(){if(dr()){setTimeout(go,3000);return;}fetch("./build.txt?t="+Date.now(),{cache:"no-store"}).then(function(r){return r.ok?r.text():"";}).then(function(t){t=(t||"").trim();if(!/^[0-9a-z-]{4,16}$/.test(t))return;if(dr()){setTimeout(go,3000);return;}try{if(sessionStorage.getItem("lk-build-try")===t)return;sessionStorage.setItem("lk-build-try",t);}catch(e){return;}var u=new URL(location.href);u.searchParams.set("lkv",t);location.replace(u.href);}).catch(function(){});};go();}catch(e){}})();/*/lk-old-page*/
// Draw everything once on the loading screen (hotfix 2026-12-06).
//
// Every device pays something the first time an object is drawn with a shader (the GPU driver builds what
// it needs for that shader, vertex layout, blending and target then); an iPhone pays seconds. So this runs
// on every device, through the game's own frame render (render: straight to the canvas on phones and on
// low quality, through the post-processing targets otherwise).
//
// An iPhone (WebGL on Metal, in a separate GPU process)
// prepares a shader and its draw state only when something is first drawn with it, and that can take seconds
// for the big park shaders. A real iPhone record showed the first practice frame held for 14.6 s while the park
// (roads, buildings, ground, plants) was drawn for the first time, and three more holds of 5-16 s in the race.
// Compiling ahead (compileAsync) is not enough there; only a real draw is. So before the game says it is ready,
// this draws every object of the scene once into the canvas, one part at a time:
//  - the park tiles around the practice start are unpacked first (the park unpacks them only when shown);
//  - every object is drawn even if it is hidden, outside the view, or an instanced/particle object that has
//    nothing to show yet (instance count 0, empty draw range): those get one instance for this draw;
//  - after each part one pixel is read back, so the phone finishes the preparation here and not in a race;
//  - a material that only park tiles still packed carry (they are unpacked when they come near) is drawn on
//    one unpacked tile;
//  - a material that already has more than one shader variant (three.js keeps them per material and can
//    switch between them in play) is drawn once with each of them.
// It runs at the end of loading and again at the end of race setup (the start gate, the race kart's paint,
// the opponents and the weather's park shaders only exist from then on); what was drawn before is cheap
// the second time. Everything is put back as it was afterwards. The results are kept in globalThis.lkPrimes
// (the freeze record shows them).
(() => {
  const now = () => performance.now();
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
  globalThis.lkPrimeAll = async ({ renderer: R, scene: S, camera: C, world: W, vehicle: V, direct, render, stage }) => {
    if (!R || !S || !C) return null;
    const own = typeof render === 'function';
    if (!own && !direct) return null;   // called by an older game script: only where it draws to the canvas
    const info = (globalThis.lkPrime = { at: Math.round(now()), ms: 0, park: 0, parts: 0, objects: 0, variants: 0, path: direct ? 'canvas' : 'post', slowest: [], error: null });
    (globalThis.lkPrimes ??= []).push(info);
    const t0 = now();
    const gl = R.getContext();
    const px = new Uint8Array(4);
    const draw = () => {
      if (own) { render(); return; }
      const rt = R.getRenderTarget();
      try { R.setRenderTarget(null); R.render(S, C); } finally { R.setRenderTarget(rt); }
    };
    const finish = () => {
      const rt = R.getRenderTarget();
      try { R.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } catch {}
      try { R.setRenderTarget(rt); } catch {}
    };
    const props = R.properties;
    try {
      // the park around the practice start, as the first practice frame will show it
      if (W && V && Number.isFinite(V.x)) {
        const a = now();
        try {
          const cam = C.clone();
          cam.clearViewOffset?.();
          cam.position.set(V.x, (V.z || 0) + 2, -V.y);
          cam.updateMatrixWorld();
          globalThis.lkDecodeAll = 1;   // the park unpacks a few tiles per frame in play; here all it needs at once
          try { W.statics?.update?.(cam, { time: 0, dt: 0 }); } finally { globalThis.lkDecodeAll = 0; }
          W.plants?.update?.(cam, { time: 0, dt: 0 });
        } catch (e) { console.warn('Prime: park', e); }
        info.park = Math.round(now() - a);
      }
      const parts = [];
      for (const o of S.children) {
        if (o.isLight) continue;
        if (/^Lite (park|world)$/.test(o.name) && o.children.length > 1) parts.push(...o.children.filter((c) => !c.isLight));
        else parts.push(o);
      }
      info.parts = parts.length;
      // the lights shown now: the draws below keep exactly these (a different light count would make other shaders)
      const lights = new Set();
      S.traverseVisible((o) => { if (o.isLight) lights.add(o); });
      const drawable = (o) => o.isMesh || o.isPoints || o.isLine || o.isSprite;
      for (let i = 0; i < parts.length; i++) {
        const X = parts[i];
        try { stage?.(`그래픽을 미리 그려 둡니다 ${i + 1}/${parts.length}`); } catch {}
        await nextFrame();
        const a = now();
        const undo = [];
        const set = (o, k, v) => { undo.push([o, k, o[k]]); o[k] = v; };
        try {
          // only this part is drawn: what is drawable elsewhere is hidden (groups and lights stay as they are)
          const inside = new Set();
          X.traverse((o) => inside.add(o));
          S.traverse((o) => { if (!inside.has(o) && drawable(o) && o.visible) set(o, 'visible', false); });
          for (let n = X; n && n !== S; n = n.parent) if (!n.visible) set(n, 'visible', true);
          let count = 0;
          const mats = new Set();
          const cand = new Set();   // every material a park tile of this part carries, packed or not
          let proxy = null;         // one unpacked park tile
          X.traverse((o) => {
            if (o.isLight) return;
            const g = o.geometry;
            const tile = !!(o.isMesh && o.userData && o.userData.tile);
            if (tile) for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) if (m) cand.add(m);
            if (g && !g.index && !(g.attributes && g.attributes.position)) return;   // a park tile not unpacked
            if (tile && !proxy && g && g.index) proxy = o;
            if (!o.visible) set(o, 'visible', true);
            if (o.frustumCulled) set(o, 'frustumCulled', false);
            if (o.isInstancedMesh && !(o.count > 0)) set(o, 'count', 1);
            if (g) {
              if (g.isInstancedBufferGeometry && !(g.instanceCount > 0)) set(g, 'instanceCount', 1);
              if (g.drawRange && !(g.drawRange.count > 0)) set(g.drawRange, 'count', Infinity);
            }
            const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
            // of a material list only the entries that a group of the geometry really draws count as drawn
            const used = Array.isArray(o.material) ? new Set(((g && g.groups) || []).filter((x) => x.count > 0).map((x) => o.material[x.materialIndex])) : null;
            for (const m of ms) if (m) { if (m.visible === false) set(m, 'visible', true); if (drawable(o) && (!used || used.has(m))) mats.add(m); }
            if (drawable(o)) count++;
          });
          // a light that a shown group brought along is switched off again for this draw
          S.traverseVisible((o) => { if (o.isLight && !lights.has(o)) set(o, 'visible', false); });
          if (count) {
            draw();
            finish();
            // the other shader variants these materials already have
            const alt = [];
            let rounds = 0;
            if (props && props.get) for (const m of mats) {
              const mp = props.get(m);
              if (!mp || !mp.programs || !(mp.programs.size > 1) || !mp.currentProgram) continue;
              const others = [...mp.programs.values()].filter((p) => p && p !== mp.currentProgram);
              if (others.length) { alt.push([mp, others]); rounds = Math.max(rounds, others.length); }
            }
            for (let k = 0; k < rounds && k < 4; k++) {
              const back = [];
              for (const [mp, others] of alt) if (others[k]) { back.push([mp, mp.currentProgram]); mp.currentProgram = others[k]; mp.uniformsList = null; }
              try { draw(); finish(); } finally { for (const [mp, cur] of back) { mp.currentProgram = cur; mp.uniformsList = null; } }
              info.variants += back.length;
            }
            // Park tiles are unpacked only when they come near, and a packed tile can carry a material that no
            // unpacked tile draws yet (glass, the near or far kind, the road-cut and weather kinds, the phone's
            // ground): the first tile that shows it later would be a first draw in the middle of a race. So one
            // unpacked tile is drawn once with each of them (same vertex layout for every tile).
            if (proxy) {
              try { const sw = W && W.statics; if (sw && sw.mobileGround && sw.group === X) cand.add(sw.mobileGround); } catch {}
              for (const m of [...cand].filter((x) => !mats.has(x)).slice(0, 16)) {
                const keep = proxy.material, vis = m.visible;
                try { proxy.material = m; m.visible = true; draw(); finish(); info.lazy = (info.lazy || 0) + 1; }
                catch (e) { console.warn('Prime: tile material', m.name, e); }
                finally { proxy.material = keep; m.visible = vis; }
              }
            }
          }
          info.objects += count;
        } catch (e) {
          console.warn('Prime: part', X.name, e);
        } finally {
          for (let j = undo.length - 1; j >= 0; j--) { const [o, k, v] = undo[j]; o[k] = v; }
        }
        const ms = Math.round(now() - a);
        info.slowest.push([X.name || X.type, ms]);
      }
      info.slowest.sort((x, y) => y[1] - x[1]);
      info.slowest.length = Math.min(info.slowest.length, 4);
    } catch (e) {
      info.error = String((e && e.message) || e);
      console.warn('Prime', e);
    }
    info.ms = Math.round(now() - t0);
    return info;
  };
})();
