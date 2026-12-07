/* Hold the Rank — game engine, rendering and UI (v2: one unit per tile). */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const sfx = n => { if (!manual && window.Sfx) Sfx.play(n); };

  // ------------------------------------------------------------------ rules
  const COLS = 12;                       // battlefield width in tiles (same every level)
  const CASTLE = 2.7, RIGHT = 0.9;       // scenery beside the field, in tiles
  const PADT = 1.0, PADB = 0.75;         // scenery above and below the field
  const START_GOLD = 100, INCOME = 10, INCOME_EVERY = 3, BASE_HP = 100;
  const CLS = {
    knight: { name: 'Knight', cost: 20, cool: 2.5, hp: 300, arrowMul: 0.45, dmg: 26, cd: 0.85, range: { p: 0.95, e: 0.85 }, speed: 0.7, leak: 15 },
    archer: { name: 'Archer', cost: 15, cool: 2.0, hp: 85, dmg: 15, cd: 1.15, range: { p: 6.5, e: 4.2 }, speed: 0.7, leak: 10, ranged: true },
    spear:  { name: 'Spearman', cost: 25, cool: 3.0, hp: 160, dmg: 24, cd: 1.0, range: { p: 1.95, e: 1.95 }, speed: 0.7, leak: 12 }
  };
  const TUNE = { enemyHp: 0.7, restHeal: 0.08, bounty: 5 };   // each fallen foe drops a little gold
  const ATK_DUR = 0.36, HIT_AT = 0.18, ARROW_SPEED = 13, GAP = 0.55;

  // ------------------------------------------------------------------ state
  let S = null, levelIndex = 0, selected = null, hover = null, uid = 1, manual = false, speed = 1;

  function newBattle(i) {
    const L = LEVELS[i];
    S = {
      li: i, L, lanes: L.lanes, active: L.startLanes || L.lanes, cols: L.cols,
      gold: START_GOLD, incomeT: 0, base: BASE_HP,
      phase: 'setup', timer: L.setup, waveIdx: -1, waveT: 0, queue: [],
      grid: Array.from({ length: L.lanes }, () => new Array(L.cols).fill(null)),
      cool: { knight: 0, archer: 0, spear: 0 },
      defenders: [], enemies: [], arrows: [], fx: [], corpses: [],
      time: 0, endT: 0, shake: 0, laneFlash: 0, log: []
    };
    selected = null; hover = null;
  }

  function makeUnit(team, type, lane, x, col) {
    const c = CLS[type], hp = Math.round(c.hp * (team === 'e' ? TUNE.enemyHp * (S.L.toughness || 1) : 1));
    return { id: uid++, team, type, lane, x, col, hp, maxhp: hp, cd: 0.2 + Math.random() * 0.3, atk: null, atkT: 0,
      hitT: 0, moving: false, walk: Math.random() * 4, seed: Math.random() * 3, spawnT: 0, blocked: false };
  }

  const live = () => !!S && (S.phase === 'setup' || S.phase === 'wave' || S.phase === 'break');
  function tileFree(lane, col) { return lane >= 0 && lane < S.active && col >= 0 && col < S.cols && !S.grid[lane][col]; }
  function canAfford(type) { return S.gold >= CLS[type].cost && S.cool[type] <= 0; }

  function place(type, lane, col) {
    if (!live() || !S.L.cards.includes(type) || !tileFree(lane, col) || !canAfford(type)) return false;
    S.gold -= CLS[type].cost;
    S.cool[type] = CLS[type].cool;
    const u = makeUnit('p', type, lane, col + 0.5, col);
    S.grid[lane][col] = u; S.defenders.push(u);
    puff(u.x, lane, '#f2e5bd', 7);
    S.log.push({ t: S.time, ev: 'place', type, lane, col });
    sfx('place');
    return true;
  }

  function openLane() {
    const lane = S.active;
    S.active++;
    S.laneFlash = 1.6;
    // every standing column sends one matching soldier into the new row
    for (let c = 0; c < S.cols; c++) {
      let src = null;
      for (let l = lane - 1; l >= 0 && !src; l--) src = S.grid[l][c];
      if (!src) continue;
      const u = makeUnit('p', src.type, lane, c + 0.5, c);
      S.grid[lane][c] = u; S.defenders.push(u);
      puff(u.x, lane, '#9ae6d6', 8);
    }
    banner('A new lane opens!', 'Each standing column sends one more soldier', 3);
    sfx('open');
    S.log.push({ t: S.time, ev: 'openLane', lanes: S.active });
  }

  function spawnEnemy(type, lane) { S.enemies.push(makeUnit('e', type, lane, COLS + 0.45, -1)); }

  function damage(u, dmg, kind) {
    if (u.hp <= 0) return;
    u.hp -= dmg; u.hitT = 0.2;
    spark(u.x + (u.team === 'p' ? 0.15 : -0.15), u.lane);
    sfx(kind === 'arrow' ? 'arrowHit' : u.type === 'knight' ? 'clang' : 'thud');
    if (u.hp <= 0) kill(u);
  }

  function kill(u) {
    if (u.team === 'p') {
      S.defenders.splice(S.defenders.indexOf(u), 1);
      if (S.grid[u.lane][u.col] === u) S.grid[u.lane][u.col] = null;
      sfx('allyDie');
    } else {
      S.enemies.splice(S.enemies.indexOf(u), 1);
      if (TUNE.bounty) S.gold += TUNE.bounty;
      sfx('foeDie');
    }
    S.corpses.push({ type: u.type, team: u.team, x: u.x, lane: u.lane, t: 0 });
  }

  function findTarget(u) {
    const r = CLS[u.type].range[u.team];
    let best = null, bd = Infinity;
    const foes = u.team === 'p' ? S.enemies : S.defenders;
    for (const f of foes) {
      if (f.lane !== u.lane || f.hp <= 0) continue;
      const d = u.team === 'p' ? f.x - u.x : u.x - f.x;
      if (u.team === 'e' && u.type === 'spear' && d > 0.95 && !u.blocked) continue; // lone spearmen close in
      if (d >= -0.1 && d <= r && d < bd) { bd = d; best = f; }
    }
    return best;
  }

  function updateFighter(u, dt) {
    u.cd -= dt; u.hitT = Math.max(0, u.hitT - dt); u.spawnT += dt;
    if (u.atk) {
      const prev = u.atkT; u.atkT += dt;
      if (prev < HIT_AT && u.atkT >= HIT_AT) {
        const t = u.atk, c = CLS[u.type];
        if (c.ranged) {
          if (t.hp > 0) { S.arrows.push({ x: u.x + (u.team === 'p' ? 0.3 : -0.3), lane: u.lane, dir: u.team === 'p' ? 1 : -1, target: t, dmg: c.dmg, team: u.team, dist: 0 }); sfx('bow'); }
        } else {
          if (u.type === 'spear') sfx('thrust');
          if (t.hp > 0 && Math.abs(t.x - u.x) <= c.range[u.team] + 0.3) damage(t, c.dmg, 'melee');
        }
      }
      if (u.atkT >= ATK_DUR) u.atk = null;
      return true;
    }
    const t = findTarget(u);
    if (t) { if (u.cd <= 0) { u.atk = t; u.atkT = 0; u.cd = CLS[u.type].cd; } return true; }
    return false;
  }

  function step(dt) {
    if (!S) return;
    S.time += dt;
    S.shake = Math.max(0, S.shake - dt);
    S.laneFlash = Math.max(0, S.laneFlash - dt);
    fxUpdate(dt);
    if (!live()) { S.endT += dt; return; }

    for (const k in S.cool) S.cool[k] = Math.max(0, S.cool[k] - dt);
    S.incomeT += dt;
    while (S.incomeT >= INCOME_EVERY) { S.incomeT -= INCOME_EVERY; S.gold += INCOME; goldPop(); }

    const waves = S.L.waves;
    if (S.phase === 'setup' || S.phase === 'break') {
      S.timer -= dt;
      if (S.timer <= 0) startWave(S.waveIdx + 1);
    } else if (S.phase === 'wave') {
      S.waveT += dt;
      while (S.queue.length && S.queue[0].t <= S.waveT) { const e = S.queue.shift(); if (e.lane < S.active) spawnEnemy(e.type, e.lane); }
      if (!S.queue.length && !S.enemies.length) {
        if (S.waveIdx >= waves.length - 1) { S.phase = 'won'; S.endT = 0; S.log.push({ t: S.time, ev: 'won' }); sfx('win'); }
        else {
          S.phase = 'break';
          const opening = S.L.openAfterWave === S.waveIdx;
          S.timer = opening ? S.L.openBreak : S.L.brk;
          if (opening) openLane(); else banner('Wave held!', 'Shore up the gaps', 1.8);
        }
      }
    }

    if (S.phase === 'break') for (const d of S.defenders) d.hp = Math.min(d.maxhp, d.hp + d.maxhp * TUNE.restHeal * dt);
    // defenders never move: they only strike along their own lane
    for (const d of S.defenders.slice()) if (d.hp > 0) updateFighter(d, dt);

    // the horde walks left, halting when a defender is within reach
    const byLane = {};
    for (const e of S.enemies) (byLane[e.lane] = byLane[e.lane] || []).push(e);
    for (const l in byLane) byLane[l].sort((a, b) => a.x - b.x);
    for (const e of S.enemies.slice()) {
      if (e.hp <= 0) continue;
      const list = byLane[e.lane], i = list.indexOf(e);
      let ahead = null;
      for (let j = i - 1; j >= 0; j--) { const a = list[j]; if (a.hp <= 0 || a.type === 'archer') continue; ahead = a; break; }
      e.blocked = !!ahead && e.x - ahead.x <= GAP + 0.05;
      e.moving = false;
      if (updateFighter(e, dt)) continue;
      let nx = e.x - CLS[e.type].speed * dt;
      if (ahead) nx = Math.max(nx, Math.min(e.x, ahead.x + GAP));
      if (nx < e.x) { e.walk += (e.x - nx) * 9; e.x = nx; e.moving = true; }
      if (e.x < 0) {
        S.base = Math.max(0, S.base - CLS[e.type].leak);
        S.enemies.splice(S.enemies.indexOf(e), 1);
        puff(0, e.lane, '#c9b9a0', 12); S.shake = 0.35; hudShake(); sfx('wall');
      }
    }

    for (const a of S.arrows.slice()) {
      const mv = ARROW_SPEED * dt; a.x += a.dir * mv; a.dist += mv;
      let hit = null;
      if (a.target.hp > 0 && (a.dir > 0 ? a.x >= a.target.x - 0.1 : a.x <= a.target.x + 0.1)) hit = a.target;
      else if (a.target.hp <= 0) {
        const foes = a.team === 'p' ? S.enemies : S.defenders;
        hit = foes.find(f => f.lane === a.lane && f.hp > 0 && Math.abs(f.x - a.x) < 0.2) || null;
      }
      if (hit) { damage(hit, a.dmg * (CLS[hit.type].arrowMul || 1), 'arrow'); S.arrows.splice(S.arrows.indexOf(a), 1); } // broad shields turn most arrows
      else if (a.dist > 9 || a.x < -1 || a.x > COLS + 1) S.arrows.splice(S.arrows.indexOf(a), 1);
    }

    if (S.base <= 0 && live()) { S.phase = 'lost'; S.endT = 0; S.log.push({ t: S.time, ev: 'lost' }); sfx('lose'); }
  }

  function startWave(i) {
    S.phase = 'wave'; S.waveIdx = i; S.waveT = 0;
    S.queue = S.L.waves[i].map(e => Object.assign({}, e));
    const lastW = i === S.L.waves.length - 1;
    banner(lastW ? 'Final wave!' : 'Wave ' + (i + 1), lastW && S.li === 4 ? 'Knights, archers and spearmen together' : 'The horde advances', 2);
    sfx('horn');
  }

  // ------------------------------------------------------------------ effects
  function puff(x, lane, color, n) { for (let i = 0; i < n; i++) S.fx.push({ x: x + (Math.random() - .5) * .5, lane, y: Math.random() * 0.4, vx: (Math.random() - .5) * 1.2, vy: Math.random() * 0.8 + .3, t: 0, life: .5 + Math.random() * .3, c: color }); }
  function spark(x, lane) { for (let i = 0; i < 4; i++) S.fx.push({ x, lane, y: 0.45 + Math.random() * .2, vx: (Math.random() - .5) * 2.5, vy: Math.random() * 1.5, t: 0, life: .25, c: i % 2 ? '#fff6c8' : '#f4c542' }); }
  function fxUpdate(dt) {
    for (const f of S.fx) { f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt; f.vy -= 2.2 * dt; }
    S.fx = S.fx.filter(f => f.t < f.life);
    for (const c of S.corpses) c.t += dt;
    S.corpses = S.corpses.filter(c => c.t < 1.2);
  }

  // ------------------------------------------------------------------ layout
  const cv = $('#board'), g = cv.getContext('2d');
  let LY = null, bg = null, bgDirty = true;

  function layout() {
    const r = cv.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 3);
    const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; bgDirty = true; }
    const lanes = S ? S.lanes : 5;
    const T = Math.max(8, Math.floor(Math.min(W / (COLS + CASTLE + RIGHT), H / (lanes + PADT + PADB))));
    const totalW = T * (COLS + CASTLE + RIGHT), totalH = T * (lanes + PADT + PADB);
    const x0 = Math.round((W - totalW) / 2 + CASTLE * T), y0 = Math.round((H - totalH) / 2 + PADT * T);
    const scale = Math.max(1, Math.floor(T * 1.12 / 44));
    if (!LY || LY.W !== W || LY.H !== H || LY.lanes !== lanes) bgDirty = true;
    LY = { W, H, T, x0, y0, scale, lanes, dpr };
  }
  const X = x => LY.x0 + x * LY.T;
  const laneTop = l => LY.y0 + l * LY.T;
  const groundY = l => LY.y0 + (l + 0.86) * LY.T;

  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  // ------------------------------------------------------------------ scenery
  function pixCircle(b, cx, cy, r, c, s) {
    b.fillStyle = c;
    for (let y = -r; y <= r; y += s) { const w = Math.sqrt(Math.max(0, r * r - y * y)); b.fillRect(Math.round((cx - w) / s) * s, Math.round((cy + y) / s) * s, Math.round(2 * w / s) * s, s); }
  }
  function bricks(b, x, y, w, h, s, c1, c2, hl) {
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    b.fillStyle = c1; b.fillRect(x, y, w, h);
    const bw = s * 8, bh = s * 4;
    for (let yy = 0, r = 0; yy < h; yy += bh, r++) for (let xx = (r % 2) * -bw / 2; xx < w; xx += bw) {
      const x0 = Math.max(x, x + xx + s), x1 = Math.min(x + w, x + xx + bw);
      if (x1 <= x0) continue;
      b.fillStyle = (Math.floor(xx / bw) + r) % 3 ? c2 : c1; b.fillRect(x0, y + yy + s, x1 - x0, Math.min(bh - s, h - yy - s));
      b.fillStyle = hl; b.fillRect(x0, y + yy + s, x1 - x0, s);
    }
  }

  function drawBackground() {
    bg = bg || document.createElement('canvas');
    bg.width = LY.W; bg.height = LY.H;
    const b = bg.getContext('2d'), T = LY.T, s = Math.max(1, Math.round(T / 24)), R = rng(11 + S.li);
    b.imageSmoothingEnabled = false;
    const box = (x, y, w, h, c) => { b.fillStyle = c; b.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
    const fieldR = X(COLS), top = laneTop(0), bot = laneTop(S.lanes);

    // meadow everywhere
    box(0, 0, LY.W, LY.H, '#2c5a43');
    for (let i = 0; i < LY.W * LY.H / (s * s * 90); i++) box(Math.floor(R() * LY.W / s) * s, Math.floor(R() * LY.H / s) * s, s, s * 2, R() < .5 ? '#336650' : '#25503b');

    // forest above the field
    const fy = top - PADT * T;
    box(0, 0, LY.W, top - s * 2, '#1e3f30');
    for (let x = -T; x < LY.W + T; x += T * 0.42) {
      const r = T * (0.34 + R() * 0.16), cx = x + R() * T * 0.2, cy = fy + T * (0.3 + R() * 0.3);
      pixCircle(b, cx, cy + r * 0.9, r * 0.25, '#3a2a1c', s);
      pixCircle(b, cx, cy, r, '#1c4a33', s); pixCircle(b, cx - r * 0.2, cy - r * 0.25, r * 0.7, '#2a6544', s); pixCircle(b, cx - r * 0.35, cy - r * 0.45, r * 0.3, '#3c8158', s);
    }
    for (let x = 0; x < LY.W; x += s * 3) box(x, top - s * 3 + (Math.floor(x / s) % 2) * s, s * 2, s * 3, '#3f7a57');

    // road below the field
    const ry = bot + s * 2;
    box(0, bot, LY.W, s * 2, '#3f7a57');
    box(0, ry, LY.W, LY.H - ry, '#7a6044');
    box(0, ry, LY.W, s, '#5c4630');
    for (let i = 0; i < LY.W / (T * 0.3); i++) { const x = R() * LY.W, y = ry + s * 2 + R() * Math.max(s, PADB * T - s * 5); box(x, y, s * 3, s * 2, '#9a8060'); box(x, y + s * 2, s * 3, s, '#5c4630'); }

    // the field: square tiles
    for (let l = 0; l < S.lanes; l++) for (let c = 0; c < COLS; c++) {
      const x = X(c), y = laneTop(l), dep = c < S.cols;
      box(x, y, T, T, dep ? ((l + c) % 2 ? '#3d7d63' : '#46896c') : ((l + c) % 2 ? '#3f7d57' : '#478a60'));
      for (let k = 0; k < 6; k++) box(x + Math.floor(R() * (T - s * 2) / s) * s, y + Math.floor(R() * (T - s * 3) / s) * s, s, s * 2, dep ? '#55a07f' : '#56a06f');
      if (R() < 0.25) box(x + Math.floor(R() * (T - s) / s) * s, y + Math.floor(R() * (T - s) / s) * s, s, s, ['#f2e5bd', '#e8a8c0', '#f4c542'][Math.floor(R() * 3)]);
    }
    // deployment zone: blue tint, a rope of stakes on its edge
    box(X(0), top, S.cols * T, bot - top, 'rgba(90,150,230,0.13)');
    const dx = X(S.cols);
    box(dx, top, s, bot - top, 'rgba(242,229,189,0.35)');
    for (let y = top; y < bot; y += T / 3) { box(dx - s, y + T / 12, s * 2, s * 4, '#6b4a2e'); box(dx - s, y + T / 12, s * 2, s, '#a57d52'); }
    for (let l = 1; l < S.lanes; l++) box(X(0), laneTop(l), COLS * T, Math.max(1, Math.floor(s / 2)), 'rgba(20,40,30,0.25)');

    // horde camp on the right
    const gx = b.createLinearGradient(fieldR, 0, LY.W, 0);
    gx.addColorStop(0, 'rgba(25,20,30,0)'); gx.addColorStop(1, 'rgba(25,20,30,0.75)');
    b.fillStyle = gx; b.fillRect(fieldR, 0, LY.W - fieldR, LY.H);
    for (let l = 0; l < S.lanes; l += 2) {
      const x = fieldR + T * 0.55, y = laneTop(l) + T * 0.1;
      box(x, y, s, T * 0.8, '#3b2817'); box(x + s, y + s, T * 0.22, T * 0.28, '#a1512c'); box(x + s, y + s + T * 0.2, T * 0.12, T * 0.12, '#77381c');
    }
    drawCastle(b, s, box);
    bgDirty = false;
  }

  function drawCastle(b, s, box) {
    const T = LY.T, wallR = X(0), wallL = wallR - T * 0.55, keepL = Math.max(0, X(0) - CASTLE * T + T * 0.1), keepR = wallL - T * 0.05;
    const top = laneTop(0) - PADT * T * 0.75, bot = laneTop(S.lanes) + PADB * T * 0.7;
    // keep
    bricks(b, keepL, top + T * 0.6, keepR - keepL, bot - top - T * 0.6, s, '#5d6475', '#6c7386', '#7f879a');
    box(keepR - s * 3, top + T * 0.6, s * 3, bot - top - T * 0.6, '#454b5a');
    // round towers with conical blue roofs and pennants
    const tower = cy => {
      const tl = keepL + T * 0.05, tw = (keepR - keepL) * 0.6, th = T * 1.6;
      bricks(b, tl, cy - th / 2, tw, th, s, '#6a7183', '#7a8296', '#929ab0');
      box(tl, cy - th / 2, s * 2, th, '#4c5262'); box(tl + tw - s * 3, cy - th / 2, s * 3, th, '#525868');
      for (let i = 0; i < 6; i++) { const w = tw + s * 4 - i * (tw / 6); box(tl + tw / 2 - w / 2, cy - th / 2 - s * 3 * (i + 1), w, s * 3, i % 2 ? '#2f6fb3' : '#235592'); }
      box(tl + tw / 2 - s / 2, cy - th / 2 - s * 24, s, s * 6, '#3b2817');
      box(tl + tw / 2 + s / 2, cy - th / 2 - s * 24, s * 6, s * 3, '#33a69c'); box(tl + tw / 2 + s * 6, cy - th / 2 - s * 23, s * 2, s, '#6dd6c6');
      for (let k = 0; k < 2; k++) { const wy = cy - th * 0.15 + k * th * 0.3; box(tl + tw / 2 - s * 2, wy, s * 4, s * 6, '#191a31'); box(tl + tw / 2 - s, wy - s, s * 2, s, '#191a31'); box(tl + tw / 2 - s, wy + s * 2, s, s * 2, '#f4c542'); }
    };
    tower(top + T * 1.45); tower(bot - T * 0.95);
    // great banner on the keep
    const by = (top + bot) / 2 - T * 0.7, bx = (keepL + keepR) / 2 - T * 0.25;
    box(bx - s, by - s, T * 0.5 + s * 2, s * 2, '#3b2817');
    box(bx, by, T * 0.5, T * 1.4, '#235592'); box(bx + s * 2, by, T * 0.5 - s * 4, T * 1.4 - s * 2, '#2f6fb3');
    box(bx + T * 0.25 - s * 2, by + T * 0.3, s * 4, T * 0.6, '#f2e5bd'); box(bx + T * 0.1, by + T * 0.45, T * 0.3, s * 4, '#f2e5bd');
    for (let i = 0; i < 4; i++) box(bx + i * T * 0.125, by + T * 1.4, T * 0.0625, s * 3, '#235592');
    // the wall the horde must not reach, merlons facing the field
    bricks(b, wallL, top, wallR - wallL, bot - top, s, '#727a8c', '#838ca0', '#9aa3b8');
    box(wallL, top, s * 2, bot - top, '#4e5464');
    for (let y = top; y < bot; y += s * 8) { box(wallR, y, s * 3, s * 5, '#838ca0'); box(wallR, y, s * 3, s, '#a6aec2'); box(wallR + s * 3, y, s, s * 5, '#191a31'); }
    box(wallR - s, top, s, bot - top, '#191a31');
    for (let l = 0; l < S.lanes; l++) { const y = laneTop(l) + T * 0.25; box(wallL + T * 0.2, y, s * 2, s * 4, '#3b2817'); box(wallL + T * 0.2 - s, y - s * 3, s * 4, s * 3, '#f4c542'); box(wallL + T * 0.2, y - s * 4, s * 2, s * 2, '#ff8d4d'); }
  }

  // ------------------------------------------------------------------ rendering
  function drawSprite(type, team, frame, x, lane, alpha, white) {
    const sp = Sprites.get(type, team, frame), s = LY.scale;
    const dx = Math.round(X(x) - sp.ax * s), dy = Math.round(groundY(lane) - sp.ay * s);
    if (alpha !== undefined) g.globalAlpha = alpha;
    g.drawImage(sp.c, dx, dy, sp.w * s, sp.h * s);
    if (white) { g.globalAlpha = 0.6 * (alpha === undefined ? 1 : alpha); g.drawImage(Sprites.white(sp), dx, dy, sp.w * s, sp.h * s); }
    g.globalAlpha = 1;
  }
  function frameOf(u) {
    if (u.atk) return u.atkT < HIT_AT ? 'wind' : 'strike';
    if (u.hitT > 0.06) return 'hit';
    if (u.team === 'e' && u.moving) return 'walk' + (Math.floor(u.walk) % 4);
    const ph = Math.floor((S.time + u.seed) * 2.4) % 9;
    return ph === 8 ? 'idle2' : (ph % 4 < 2 ? 'idle0' : 'idle1');
  }
  function shadow(x, lane) {
    const s = LY.scale, cx = Math.round(X(x)), cy = Math.round(groundY(lane));
    g.fillStyle = 'rgba(12,28,22,0.35)'; g.fillRect(cx - 11 * s, cy - s, 22 * s, 2 * s); g.fillRect(cx - 8 * s, cy - 2 * s, 16 * s, 4 * s);
  }
  function hpBar(u) {
    if (u.hp >= u.maxhp) return;
    const s = LY.scale, w = 18 * s, h = Math.max(2, 2 * s);
    const x = Math.round(X(u.x) - w / 2), y = Math.round(groundY(u.lane) - 47 * s);
    g.fillStyle = '#191a31'; g.fillRect(x - s, y - s, w + 2 * s, h + 2 * s);
    g.fillStyle = '#3a2030'; g.fillRect(x, y, w, h);
    g.fillStyle = u.team === 'p' ? '#59d39c' : '#e0704f'; g.fillRect(x, y, Math.max(0, Math.round(w * u.hp / u.maxhp)), h);
  }

  function render() {
    if (!S) return;
    layout();
    if (bgDirty) drawBackground();
    const s = LY.scale, T = LY.T;
    g.imageSmoothingEnabled = false;
    g.save();
    if (S.shake > 0) g.translate(Math.round((Math.random() - .5) * 8 * s * S.shake), 0);
    g.drawImage(bg, 0, 0);

    // cracks spread through the wall as it takes damage
    const dmg = 1 - S.base / BASE_HP, wallR = X(0);
    if (dmg > 0.05) {
      g.fillStyle = '#191a31';
      const n = Math.floor(dmg * 14), R = rng(5), cs = Math.max(1, Math.round(T / 24));
      for (let i = 0; i < n; i++) { let x = wallR - T * (0.1 + R() * 0.4), y = laneTop(0) + R() * S.lanes * T; for (let k = 0; k < 6; k++) { g.fillRect(Math.round(x), Math.round(y), cs, cs * 2); x += (R() - .5) * cs * 3; y += cs * 2; } }
    }

    // a locked lane (final battle, before it opens)
    for (let l = S.active; l < S.lanes; l++) {
      const y0 = laneTop(l);
      g.fillStyle = 'rgba(14,15,32,0.6)'; g.fillRect(X(0), y0, COLS * T, T);
      for (let c = 0; c < COLS; c++) {
        const x = Math.round(X(c + 0.5)), yb = Math.round(y0 + T * 0.8), k = Math.max(1, Math.round(T / 24));
        g.fillStyle = '#191a31'; g.fillRect(x - 5 * k, yb - 12 * k, 10 * k, 13 * k);
        g.fillStyle = '#7a5434'; g.fillRect(x - 4 * k, yb - 10 * k, 3 * k, 10 * k); g.fillRect(x + k, yb - 10 * k, 3 * k, 10 * k);
        g.fillStyle = '#a07a52'; g.fillRect(x - 4 * k, yb - 11 * k, 3 * k, k); g.fillRect(x + k, yb - 11 * k, 3 * k, k);
        g.fillStyle = '#5c3d29'; g.fillRect(x - 5 * k, yb - 6 * k, 10 * k, 2 * k);
      }
    }
    if (S.laneFlash > 0) { g.fillStyle = `rgba(154,230,214,${0.35 * S.laneFlash / 1.6})`; g.fillRect(X(0), laneTop(S.active - 1), COLS * T, T); }

    // placement highlights and preview
    if (selected && live()) {
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 180), ok = canAfford(selected), k = Math.max(1, Math.round(T / 24));
      for (let l = 0; l < S.active; l++) for (let c = 0; c < S.cols; c++) {
        if (!tileFree(l, c)) continue;
        const x = Math.round(X(c)), y = Math.round(laneTop(l));
        g.fillStyle = `rgba(244,197,66,${(ok ? 0.08 : 0.03) + 0.08 * pulse})`; g.fillRect(x + k, y + k, T - 2 * k, T - 2 * k);
        g.strokeStyle = `rgba(255,236,160,${ok ? 0.35 + 0.35 * pulse : 0.2})`; g.lineWidth = k; g.strokeRect(x + k * 1.5, y + k * 1.5, T - 3 * k, T - 3 * k);
      }
      if (hover && hover.col >= 0 && hover.col < S.cols && hover.lane >= 0 && hover.lane < S.active) {
        const x = Math.round(X(hover.col)), y = Math.round(laneTop(hover.lane));
        if (tileFree(hover.lane, hover.col)) {
          g.fillStyle = ok ? 'rgba(255,240,180,0.3)' : 'rgba(196,71,58,0.3)'; g.fillRect(x, y, T, T);
          drawSprite(selected, 'p', 'idle0', hover.col + 0.5, hover.lane, ok ? 0.65 : 0.3);
        } else { g.fillStyle = 'rgba(196,71,58,0.3)'; g.fillRect(x, y, T, T); }
      }
    }

    const all = S.defenders.concat(S.enemies).sort((a, b) => a.lane - b.lane || a.x - b.x);
    for (const u of all) shadow(u.x, u.lane);
    for (const c of S.corpses) {
      const fr = c.t < 0.18 ? 'hit' : 'die', a = c.t < 0.18 ? 1 : Math.max(0, 1 - (c.t - 0.45) / 0.75);
      drawSprite(c.type, c.team, fr, c.x, c.lane, Math.min(1, a), c.t < 0.1);
    }
    for (const u of all) {
      const fresh = u.team === 'p' && u.spawnT < 0.25;
      drawSprite(u.type, u.team, frameOf(u), u.x, u.lane, fresh ? 0.4 + u.spawnT * 2.4 : undefined, u.hitT > 0.12);
    }
    for (const u of all) hpBar(u);

    for (const a of S.arrows) {
      const x = Math.round(X(a.x)), y = Math.round(groundY(a.lane) - 16 * s);
      g.fillStyle = '#191a31'; g.fillRect(x - 7 * s, y - s, 14 * s, 3 * s);
      g.fillStyle = a.team === 'p' ? '#b27e4b' : '#7c5936'; g.fillRect(x - 6 * s, y, 12 * s, s);
      g.fillStyle = '#d6e1e5'; g.fillRect(a.dir > 0 ? x + 5 * s : x - 7 * s, y - s, 2 * s, 3 * s);
      g.fillStyle = a.team === 'p' ? '#f2e5bd' : '#a1512c'; g.fillRect(a.dir > 0 ? x - 6 * s : x + 4 * s, y - s, 2 * s, s); g.fillRect(a.dir > 0 ? x - 6 * s : x + 4 * s, y + s, 2 * s, s);
    }
    for (const f of S.fx) {
      g.globalAlpha = Math.max(0, 1 - f.t / f.life); g.fillStyle = f.c;
      g.fillRect(Math.round(X(f.x) / s) * s, Math.round((groundY(f.lane) - f.y * T) / s) * s, 2 * s, 2 * s);
    }
    g.globalAlpha = 1;
    g.restore();
  }

  // ------------------------------------------------------------------ HUD & UI
  const hud = { gold: $('#hudGold'), pay: $('#hudPay'), payBar: $('#payBar'), base: $('#hudBase'), baseBar: $('#baseBar'), wave: $('#hudWave'), sub: $('#hudWaveSub') };
  const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  function updateHud() {
    if (!S) return;
    setText(hud.gold, String(S.gold));
    const on = live();
    setText(hud.pay, on ? `+${INCOME} in ${(INCOME_EVERY - S.incomeT).toFixed(1)}s` : '—');
    hud.payBar.style.width = (on ? S.incomeT / INCOME_EVERY * 100 : 0) + '%';
    setText(hud.base, String(S.base));
    hud.baseBar.style.width = (S.base / BASE_HP * 100) + '%';
    hud.baseBar.classList.toggle('low', S.base <= 35);
    const n = S.L.waves.length;
    if (S.phase === 'setup') { setText(hud.wave, `Wave 1 of ${n}`); setText(hud.sub, `Horde arrives in ${Math.ceil(S.timer)}s`); }
    else if (S.phase === 'break') { setText(hud.wave, `Wave ${S.waveIdx + 2} of ${n}`); setText(hud.sub, `Next wave in ${Math.ceil(S.timer)}s`); }
    else if (S.phase === 'wave') { setText(hud.wave, `Wave ${S.waveIdx + 1} of ${n}`); setText(hud.sub, `${S.queue.length + S.enemies.length} foes remain`); }
    else if (S.phase === 'won') { setText(hud.wave, `Wave ${n} of ${n}`); setText(hud.sub, 'Victory!'); }
    else setText(hud.sub, 'The wall has fallen');
    for (const card of tray.children) {
      const type = card.dataset.type, c = CLS[type];
      card.classList.toggle('poor', S.gold < c.cost);
      card.classList.toggle('sel', selected === type);
      card.querySelector('.cool').style.height = (S.cool[type] / c.cool * 100) + '%';
    }
    if (!live() && S.endT > 1.2 && overlay.classList.contains('hidden') && !manual) showEnd();
  }

  let lastPop = 0;
  function goldPop() {
    if (manual) return;
    sfx('coin');
    const now = performance.now(); if (now - lastPop < 200) return; lastPop = now;
    const r = hud.gold.getBoundingClientRect(), el = document.createElement('div');
    el.className = 'gold-pop'; el.textContent = '+' + INCOME;
    el.style.left = (r.right + 4) + 'px'; el.style.top = (r.top - 4) + 'px';
    document.body.appendChild(el); setTimeout(() => el.remove(), 950);
  }
  function hudShake() { if (manual) return; const el = $('.hud-base'); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

  let bannerTimer = null;
  function banner(title, sub, secs) {
    const el = $('#banner');
    if (manual) { el.classList.add('hidden'); return; }
    el.innerHTML = `<span>${title}</span>` + (sub ? `<small>${sub}</small>` : '');
    el.classList.remove('hidden');
    clearTimeout(bannerTimer); bannerTimer = setTimeout(() => el.classList.add('hidden'), secs * 1000);
  }

  const tray = $('#tray');
  function buildTray() {
    tray.innerHTML = '';
    S.L.cards.forEach((type, i) => {
      const c = CLS[type], btn = document.createElement('button');
      btn.className = 'card'; btn.dataset.type = type;
      btn.innerHTML = `<span class="key">${i + 1}</span><span class="art"><canvas width="64" height="56"></canvas><span class="cool"></span></span>
        <span class="nm">${c.name}</span><span class="cost"><i class="coin"></i>${c.cost}</span>`;
      const pc = btn.querySelector('canvas').getContext('2d'), sp = Sprites.get(type, 'p', 'idle0');
      pc.imageSmoothingEnabled = false; pc.drawImage(sp.c, 32 - sp.ax, 2, sp.w, sp.h);
      btn.addEventListener('click', () => selectCard(type));
      tray.appendChild(btn);
    });
  }
  function selectCard(type) {
    if (!live()) return;
    if (selected === type) { selected = null; sfx('click'); return; }
    selected = type;
    if (!canAfford(type)) deny(type); else sfx('select');
  }
  function deny(type) {
    sfx('deny');
    const card = tray.querySelector(`[data-type="${type}"]`);
    if (card) { card.classList.remove('deny'); void card.offsetWidth; card.classList.add('deny'); }
  }

  // pointer: hover/press previews the unit on a tile, release places it
  function tileAt(ev) {
    const r = cv.getBoundingClientRect();
    const x = (ev.clientX - r.left) * (cv.width / r.width), y = (ev.clientY - r.top) * (cv.height / r.height);
    return { col: Math.floor((x - LY.x0) / LY.T), lane: Math.floor((y - LY.y0) / LY.T) };
  }
  let pressing = false;
  cv.addEventListener('pointerdown', ev => { if (!S || !selected) return; pressing = true; hover = tileAt(ev); try { cv.setPointerCapture(ev.pointerId); } catch (e) {} });
  cv.addEventListener('pointermove', ev => { if (!S || !selected) return; if (ev.pointerType === 'mouse' || pressing) hover = tileAt(ev); });
  cv.addEventListener('pointerup', ev => {
    if (!S || !selected || !pressing) return; pressing = false;
    const t = tileAt(ev);
    if (tileFree(t.lane, t.col)) {
      if (place(selected, t.lane, t.col)) { if (!ev.shiftKey) selected = null; }
      else deny(selected);
    }
    if (ev.pointerType !== 'mouse') hover = null;
  });
  cv.addEventListener('pointercancel', () => { pressing = false; hover = null; });
  cv.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') hover = null; });
  window.addEventListener('keydown', ev => {
    if (!S) return;
    if (ev.key === 'Escape') selected = null;
    const n = parseInt(ev.key, 10);
    if (n >= 1 && n <= S.L.cards.length) selectCard(S.L.cards[n - 1]);
    if (ev.key === ' ') { ev.preventDefault(); toggleSpeed(); }
  });

  // ------------------------------------------------------------------ screens
  const overlay = $('#overlay');
  function show(id) { ['#home', '#game', '#victory'].forEach(s => $(s).classList.toggle('hidden', s !== id)); }

  function startLevel(i) {
    levelIndex = i;
    newBattle(i);
    show('#game');
    overlay.classList.add('hidden');
    $('#hudLevel').textContent = `Battle ${i + 1} of ${LEVELS.length}`;
    $('#hudName').textContent = S.L.name;
    buildTray();
    bgDirty = true; LY = null;
    layout();
    banner(S.L.name, `${S.L.startLanes || S.lanes} lanes · ${S.cols} deployment columns`, 3);
    const tip = $('#tip');
    tip.textContent = S.L.tip; tip.classList.remove('hidden');
    clearTimeout(startLevel.tt); startLevel.tt = setTimeout(() => tip.classList.add('hidden'), i === 0 ? 25000 : 10000);
  }

  function showEnd() {
    const won = S.phase === 'won', btns = $('#ovButtons');
    btns.innerHTML = '';
    const add = (label, fn, alt) => { const b = document.createElement('button'); b.className = 'btn' + (alt ? ' alt' : ''); b.textContent = label; b.onclick = () => { sfx('click'); fn(); }; btns.appendChild(b); };
    if (won) {
      if (levelIndex === LEVELS.length - 1) { show('#victory'); S = null; return; }
      $('#ovTitle').textContent = 'The rank held!';
      $('#ovText').textContent = `${S.L.name} is won, with the wall at ${S.base} of ${BASE_HP}. Next: ${LEVELS[levelIndex + 1].name}.`;
      add('Next battle', () => startLevel(levelIndex + 1));
      add('Home', goHome, true);
    } else {
      $('#ovTitle').textContent = 'The line broke';
      $('#ovText').textContent = 'The horde reached the wall. Rebuild your rank and try again.';
      add('Retry', () => startLevel(levelIndex));
      add('Home', goHome, true);
    }
    overlay.classList.remove('hidden');
  }

  function goHome() { S = null; overlay.classList.add('hidden'); show('#home'); }
  function toggleSpeed() { speed = speed === 1 ? 2 : 1; const b = $('#speedBtn'); b.textContent = speed + '×'; b.classList.toggle('on', speed === 2); sfx('click'); }
  function syncMute() { const m = !!(window.Sfx && Sfx.muted), b = $('#muteBtn'); b.classList.toggle('off', m); b.title = m ? 'Sound off' : 'Sound on'; }

  $('#playBtn').addEventListener('click', () => { sfx('click'); startLevel(0); });
  $('#homeBtn').addEventListener('click', () => { sfx('click'); goHome(); });
  $('#quitBtn').addEventListener('click', () => { sfx('click'); goHome(); });
  $('#speedBtn').addEventListener('click', toggleSpeed);
  $('#muteBtn').addEventListener('click', () => { Sfx.setMuted(!Sfx.muted); syncMute(); sfx('click'); });
  syncMute();

  // parades on the home and victory screens
  function parade(canvas, t, victory) {
    const c = canvas.getContext('2d'); c.imageSmoothingEnabled = false;
    const W = canvas.width, Hh = canvas.height;
    c.clearRect(0, 0, W, Hh);
    c.fillStyle = '#3d7d57'; c.fillRect(0, Hh - 16, W, 16); c.fillStyle = '#56a06f'; for (let x = 0; x < W; x += 10) c.fillRect(x + (x / 10 % 3) * 2, Hh - 15, 2, 2);
    c.fillStyle = '#2c5a43'; c.fillRect(0, Hh - 6, W, 6);
    const fr = i => { const ph = Math.floor(t * 2.4 + i * 1.3) % 9; return ph === 8 ? 'idle2' : ph % 4 < 2 ? 'idle0' : 'idle1'; };
    const put = (k, team, f, x) => { const sp = Sprites.get(k, team, f); c.drawImage(sp.c, Math.round(x - sp.ax * 2), Hh - 10 - sp.ay * 2, sp.w * 2, sp.h * 2); };
    const ours = victory ? ['spear', 'archer', 'knight', 'knight', 'spear', 'archer', 'knight'] : ['spear', 'archer', 'knight'];
    ours.forEach((k, i) => put(k, 'p', fr(i), 60 + i * (victory ? 90 : 110)));
    if (!victory) ['knight', 'archer', 'spear'].forEach((k, i) => put(k, 'e', 'walk' + (Math.floor(t * 7 + i) % 4), 430 + i * 110));
  }

  // ------------------------------------------------------------------ loop
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (S && !manual && !$('#game').classList.contains('hidden')) step(dt * speed);
    if (S && !$('#game').classList.contains('hidden')) { render(); updateHud(); }
    if (!$('#home').classList.contains('hidden')) parade($('#homeArt'), now / 1000, false);
    if (!$('#victory').classList.contains('hidden')) parade($('#winArt'), now / 1000, true);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.addEventListener('resize', () => { bgDirty = true; });

  // test / automation hooks
  window.HTR = {
    CLS, COLS, LEVELS, TUNE,
    get state() { return S; },
    startLevel, place, step, render, showEnd, tileFree, canAfford,
    setManual(v) { manual = v; },
    select(t) { selected = t; }, hover(lane, col) { hover = { lane, col }; }
  };
})();
