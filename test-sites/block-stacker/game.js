// Block Stacker: drop the sliding block onto the tower; whatever hangs over the edge is cut off.
(() => {
  const canvas = document.getElementById("board");
  const ctx = canvas.getContext("2d");
  const $ = (id) => document.getElementById(id);
  const ui = { score: $("score"), best: $("best"), combo: $("combo"), start: $("start"), over: $("over"), final: $("final"), newBest: $("new-best") };

  const BEST_KEY = "deweb-stacker:best"; // every site in the building shares storage, so the key is namespaced
  const readBest = () => { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } };
  const saveBest = (n) => { try { localStorage.setItem(BEST_KEY, String(n)); } catch { /* storage blocked: keep it for this visit */ } };

  const BLOCK_H = 30;
  const PERFECT = 5; // pixels of slack for a perfect drop
  let W = 0, H = 0, dpr = 1;
  let state = "start"; // start | play | over
  let tower = [], moving = null, debris = [], cam = 0, camTarget = 0;
  let score = 0, best = readBest(), combo = 0, comboTimer = 0;

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  addEventListener("resize", resize);
  resize();

  const baseWidth = () => Math.min(W * 0.6, 340);
  const hueOf = (i) => (205 + i * 11) % 360;

  const reset = () => {
    const w = baseWidth();
    tower = [{ x: (W - w) / 2, w, hue: hueOf(0) }];
    debris = []; score = 0; combo = 0; cam = 0; camTarget = 0;
    ui.score.textContent = "0";
    spawn();
  };

  const spawn = () => {
    const top = tower[tower.length - 1];
    const fromLeft = tower.length % 2 === 0;
    const base = Math.min(Math.max(W * 0.45, 170), 430); // crosses the screen in about two seconds at first
    const speed = Math.min(base + tower.length * 8, base * 2.2); // a little faster every level
    moving = { x: fromLeft ? 0 : W - top.w, w: top.w, dir: fromLeft ? 1 : -1, speed, hue: hueOf(tower.length) };
  };

  const showCombo = (text) => { ui.combo.textContent = text; ui.combo.classList.add("show"); comboTimer = 1.1; };

  const drop = () => {
    const top = tower[tower.length - 1];
    const m = moving;
    const left = Math.max(m.x, top.x), right = Math.min(m.x + m.w, top.x + top.w);
    const overlap = right - left;
    if (overlap <= 0) { // missed completely: the block falls
      debris.push({ x: m.x, y: tower.length, w: m.w, hue: m.hue, vy: 0, vx: m.dir * 60, rot: 0, vr: m.dir * 1.5 });
      moving = null;
      return gameOver();
    }
    if (Math.abs(m.x - top.x) <= PERFECT) { // perfect: snap and keep the full width
      combo++;
      const grow = combo >= 3 ? Math.min(12, baseWidth() - top.w) : 0; // three perfects in a row widen the block again
      const w = top.w + Math.max(0, grow);
      tower.push({ x: top.x - Math.max(0, grow) / 2, w, hue: m.hue });
      showCombo(combo >= 3 ? `Perfect ×${combo}  wider!` : combo > 1 ? `Perfect ×${combo}` : "Perfect");
    } else { // cut off the overhang, and let it fall
      combo = 0;
      tower.push({ x: left, w: overlap, hue: m.hue });
      const cutX = m.x < top.x ? m.x : right;
      const cutW = m.w - overlap;
      debris.push({ x: cutX, y: tower.length - 1, w: cutW, hue: m.hue, vy: 0, vx: (m.x < top.x ? -1 : 1) * 40, rot: 0, vr: (m.x < top.x ? -1 : 1) * 1.2 });
    }
    score = tower.length - 1;
    ui.score.textContent = String(score);
    camTarget = Math.max(0, (tower.length + 1) * BLOCK_H - H * 0.5);
    spawn();
  };

  const gameOver = () => {
    state = "over";
    const isBest = score > best;
    if (isBest) { best = score; saveBest(best); }
    ui.best.textContent = String(best);
    ui.final.textContent = String(score);
    ui.newBest.hidden = !isBest;
    setTimeout(() => { ui.over.hidden = false; $("again").focus(); }, 600);
  };

  const start = () => {
    ui.start.hidden = true; ui.over.hidden = true;
    reset(); state = "play";
  };

  const act = () => { if (state === "play") drop(); else if (state === "start" || (state === "over" && !ui.over.hidden)) start(); };
  $("play").addEventListener("click", (e) => { e.stopPropagation(); start(); });
  $("again").addEventListener("click", (e) => { e.stopPropagation(); start(); });
  canvas.addEventListener("pointerdown", (e) => { e.preventDefault(); if (state === "play") drop(); });
  addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.code === "Enter") {
      if (document.activeElement && document.activeElement.tagName === "BUTTON" && state !== "play") return; // the button handles it
      e.preventDefault(); act();
    }
  });

  // ---------------------------------------------------------------- drawing
  const groundY = () => H - 70 + cam;

  const drawBlock = (x, row, w, hue, alpha = 1) => {
    const y = groundY() - (row + 1) * BLOCK_H;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = `hsl(${hue} 70% 58%)`;
    ctx.fillRect(x, y, w, BLOCK_H);
    ctx.fillStyle = `hsl(${hue} 80% 72%)`; // lit top edge
    ctx.fillRect(x, y, w, 5);
    ctx.fillStyle = `hsl(${hue} 60% 42%)`; // shaded bottom edge
    ctx.fillRect(x, y + BLOCK_H - 4, w, 4);
    ctx.globalAlpha = 1;
  };

  const drawSky = () => {
    const h = Math.min(score / 60, 1); // the sky darkens as the tower climbs
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `hsl(${225 - h * 15} 45% ${22 - h * 12}%)`);
    g.addColorStop(1, `hsl(${215 - h * 20} 40% ${34 - h * 18}%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    if (h > 0.15) { // stars appear high up
      ctx.fillStyle = `rgba(255,255,255,${Math.min(h, 0.8)})`;
      for (let i = 0; i < 60; i++) {
        const sx = (i * 197) % W, sy = ((i * 113 + cam * 0.2) % H);
        ctx.fillRect(sx, sy, 2, 2);
      }
    }
  };

  const draw = () => {
    drawSky();
    // ground
    ctx.fillStyle = "#1b2540";
    ctx.fillRect(0, groundY(), W, H);
    tower.forEach((b, i) => drawBlock(b.x, i, b.w, b.hue));
    if (moving && state === "play") drawBlock(moving.x, tower.length, moving.w, moving.hue);
    debris.forEach((d) => {
      const y = groundY() - (d.y + 1) * BLOCK_H + d.fall;
      ctx.save();
      ctx.translate(d.x + d.w / 2, y + BLOCK_H / 2);
      ctx.rotate(d.rot);
      ctx.fillStyle = `hsl(${d.hue} 70% 58%)`;
      ctx.fillRect(-d.w / 2, -BLOCK_H / 2, d.w, BLOCK_H);
      ctx.restore();
    });
  };

  // ---------------------------------------------------------------- loop
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (state === "start" && tower.length === 0) reset();
    if (moving && state === "play") {
      moving.x += moving.dir * moving.speed * dt;
      if (moving.x + moving.w >= W && moving.dir > 0) { moving.x = W - moving.w; moving.dir = -1; } // bounce off the edges
      if (moving.x <= 0 && moving.dir < 0) { moving.x = 0; moving.dir = 1; }
    }
    debris.forEach((d) => { d.vy += 1400 * dt; d.fall = (d.fall || 0) + d.vy * dt; d.x += d.vx * dt; d.rot += d.vr * dt; });
    debris = debris.filter((d) => d.fall < H + 400);
    cam += (camTarget - cam) * Math.min(1, dt * 6);
    if (comboTimer > 0) { comboTimer -= dt; if (comboTimer <= 0) ui.combo.classList.remove("show"); }
    draw();
    requestAnimationFrame(frame);
  };
  ui.best.textContent = String(best);
  requestAnimationFrame(frame);
})();
