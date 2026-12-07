/* Hold the Rank — game engine, rendering and UI. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);

  // ------------------------------------------------------------------ rules
  const COLS = 12;                 // battlefield width in tiles (same every level)
  const ML = 0.75, MR = 0.55;      // wall margin (left) and horde entry margin (right), in tiles
  const START_GOLD = 100, INCOME = 10, INCOME_EVERY = 3, BASE_HP = 100;
  const CLS = {
    knight: { name: 'Knight', cost: 50, hp: 300, arrowMul: 0.45, dmg: 24, cd: 1.0, range: { p: 0.95, e: 0.85 }, speed: 0.45, leak: 15 },
    archer: { name: 'Archer', cost: 45, hp: 80, dmg: 15, cd: 1.35, range: { p: 6.5, e: 4.2 }, speed: 0.45, leak: 10, ranged: true },
    spear:  { name: 'Spear',  cost: 65, hp: 150, dmg: 22, cd: 1.15, range: { p: 1.95, e: 1.95 }, speed: 0.45, leak: 12 }
  };
  const TUNE = { enemyHp: 0.7, restHeal: 0.05 };            // the horde is a touch less sturdy than the drilled defenders
  const ATK_DUR = 0.42, HIT_AT = 0.22, ARROW_SPEED = 9, GAP = 0.55;

  // ------------------------------------------------------------------ state
  let S = null;                    // current battle
  let levelIndex = 0;
  let selected = null;             // selected card type
  let hoverCol = -1;
  let uid = 1;
  let manual = false;              // tests drive the simulation by hand

  function newBattle(i) {
    const L = LEVELS[i];
    S = {
      li: i, L, lanes: L.lanes, active: L.startLanes || L.lanes, cols: L.cols,
      gold: START_GOLD, incomeT: 0, base: BASE_HP,
      phase: 'setup', timer: L.setup, waveIdx: -1, waveT: 0, queue: [], spawnedInWave: 0,
      columns: new Array(L.cols).fill(null),
      defenders: [], enemies: [], arrows: [], fx: [], corpses: [],
      time: 0, endT: 0, shake: 0, laneFlash: 0, log: []
    };
    selected = null; hoverCol = -1;
  }

  // ------------------------------------------------------------------ units
  function makeUnit(team, type, lane, x, col) {
    const c = CLS[type], hp = Math.round(c.hp * (team === 'e' ? TUNE.enemyHp * (S.L.toughness || 1) : 1));
    return { id: uid++, team, type, lane, x, col, hp, maxhp: hp, cd: 0.3 + Math.random() * 0.4, atk: null, atkT: 0,
      hitT: 0, moving: false, walk: Math.random() * 4, seed: Math.random() * 3, spawnT: 0 };
  }

  function columnFree(col) { return col >= 0 && col < S.cols && !S.columns[col]; }

  function deploy(type, col) {
    if (!S || (S.phase !== 'setup' && S.phase !== 'wave' && S.phase !== 'break')) return false;
    if (!S.L.cards.includes(type) || !columnFree(col) || S.gold < CLS[type].cost) return false;
    S.gold -= CLS[type].cost;
    const squad = { type, col, members: [] };
    for (let lane = 0; lane < S.active; lane++) {
      const u = makeUnit('p', type, lane, col + 0.5, col);
      u.squad = squad; squad.members.push(u); S.defenders.push(u);
      puff(u.x, lane, '#f2e5bd', 5);
    }
    S.columns[col] = squad;
    S.log.push({ t: S.time, ev: 'deploy', type, col, count: squad.members.length });
    return true;
  }

  function openLane() {
    const lane = S.active; // the new bottom lane
    S.active++;
    S.laneFlash = 1.6;
    // every surviving squad column gains a matching defender in the new row
    S.columns.forEach(sq => {
      if (!sq) return;
      const u = makeUnit('p', sq.type, lane, sq.col + 0.5, sq.col);
      u.squad = sq; sq.members.push(u); S.defenders.push(u);
      puff(u.x, lane, '#9ae6d6', 7);
    });
    bgDirty = true;
    banner('A tenth lane opens!', 'Every standing squad sends one more soldier.', 3);
    S.log.push({ t: S.time, ev: 'openLane', lanes: S.active });
  }

  function spawnEnemy(type, lane) {
    const u = makeUnit('e', type, lane, COLS + 0.35, -1);
    S.enemies.push(u);
  }

  function damage(u, dmg) {
    if (u.hp <= 0) return;
    u.hp -= dmg; u.hitT = 0.2;
    spark(u.x + (u.team === 'p' ? 0.15 : -0.15), u.lane);
    if (u.hp <= 0) kill(u);
  }

  function kill(u) {
    if (u.team === 'p') {
      S.defenders.splice(S.defenders.indexOf(u), 1);
      const sq = u.squad;
      sq.members.splice(sq.members.indexOf(u), 1);
      if (!sq.members.length && S.columns[sq.col] === sq) S.columns[sq.col] = null; // column can be refilled
    } else {
      S.enemies.splice(S.enemies.indexOf(u), 1);
    }
    S.corpses.push({ type: u.type, team: u.team, x: u.x, lane: u.lane, t: 0 });
  }

  // nearest target ahead within range, in the same lane only
  function findTarget(u) {
    const r = CLS[u.type].range[u.team];
    let best = null, bd = Infinity;
    const foes = u.team === 'p' ? S.enemies : S.defenders;
    for (const f of foes) {
      if (f.lane !== u.lane || f.hp <= 0) continue;
      const d = u.team === 'p' ? f.x - u.x : u.x - f.x;
      // enemy spearmen close in when alone; their reach is for striking past an ally in front
      if (u.team === 'e' && u.type === 'spear' && d > 0.95 && !u.blocked) continue;
      if (d >= -0.1 && d <= r && d < bd) { bd = d; best = f; }
    }
    return best;
  }

  function updateFighter(u, dt) {
    u.cd -= dt; u.hitT = Math.max(0, u.hitT - dt); u.spawnT += dt;
    if (u.atk) {
      const prev = u.atkT; u.atkT += dt;
      if (prev < HIT_AT && u.atkT >= HIT_AT) {
        const t = u.atk;
        if (CLS[u.type].ranged) {
          if (t.hp > 0) S.arrows.push({ x: u.x + (u.team === 'p' ? 0.3 : -0.3), lane: u.lane, dir: u.team === 'p' ? 1 : -1, target: t, dmg: CLS[u.type].dmg, team: u.team, dist: 0 });
        } else if (t.hp > 0 && Math.abs(t.x - u.x) <= CLS[u.type].range[u.team] + 0.3) damage(t, CLS[u.type].dmg);
      }
      if (u.atkT >= ATK_DUR) u.atk = null;
      return true;
    }
    const t = findTarget(u);
    if (t) {
      if (u.cd <= 0) { u.atk = t; u.atkT = 0; u.cd = CLS[u.type].cd; }
      return true;
    }
    return false;
  }

  function step(dt) {
    if (!S) return;
    S.time += dt;
    S.shake = Math.max(0, S.shake - dt);
    S.laneFlash = Math.max(0, S.laneFlash - dt);
    fxUpdate(dt);
    if (S.phase === 'won' || S.phase === 'lost') { S.endT += dt; return; }

    // economy
    S.incomeT += dt;
    while (S.incomeT >= INCOME_EVERY) { S.incomeT -= INCOME_EVERY; S.gold += INCOME; goldPop(); }

    // wave flow
    const waves = S.L.waves;
    if (S.phase === 'setup' || S.phase === 'break') {
      S.timer -= dt;
      if (S.timer <= 0) startWave(S.waveIdx + 1);
    } else if (S.phase === 'wave') {
      S.waveT += dt;
      while (S.queue.length && S.queue[0].t <= S.waveT) { const e = S.queue.shift(); if (e.lane < S.active) spawnEnemy(e.type, e.lane); }
      if (!S.queue.length && !S.enemies.length) {
        if (S.waveIdx >= waves.length - 1) { S.phase = 'won'; S.endT = 0; S.log.push({ t: S.time, ev: 'won' }); }
        else {
          S.phase = 'break';
          const opening = S.L.openAfterWave === S.waveIdx;
          S.timer = opening ? S.L.openBreak : S.L.brk;
          if (opening) openLane();
          else banner('Wave cleared', 'Rebuild your rank', 2);
        }
      }
    }

    // between waves the rank catches its breath
    if (S.phase === 'break') for (const d of S.defenders) d.hp = Math.min(d.maxhp, d.hp + d.maxhp * TUNE.restHeal * dt);
    // defenders: never move — they only attack in their own lane
    for (const d of S.defenders.slice()) if (d.hp > 0) updateFighter(d, dt);

    // enemies: advance left, stop when a defender is in reach
    const byLane = {};
    for (const e of S.enemies) (byLane[e.lane] = byLane[e.lane] || []).push(e);
    for (const lane in byLane) byLane[lane].sort((a, b) => a.x - b.x);
    for (const e of S.enemies.slice()) {
      if (e.hp <= 0) continue;
      const list0 = byLane[e.lane], i0 = list0.indexOf(e);
      e.blocked = false;
      for (let j = i0 - 1; j >= 0; j--) { const a = list0[j]; if (a.hp <= 0 || a.type === 'archer') continue; e.blocked = e.x - a.x <= GAP + 0.05; break; }
      const engaged = updateFighter(e, dt);
      e.moving = false;
      if (engaged) continue;
      let nx = e.x - CLS[e.type].speed * dt;
      const list = byLane[e.lane];
      const i = list.indexOf(e);
      for (let j = i - 1; j >= 0; j--) {          // queue behind allies (archers can be passed)
        const a = list[j];
        if (a.hp <= 0 || a.type === 'archer') continue;
        nx = Math.max(nx, Math.min(e.x, a.x + GAP)); break;
      }
      if (nx < e.x) { e.walk += (e.x - nx) * 9; e.x = nx; e.moving = true; }
      if (e.x < 0) {                                 // reached the wall
        S.base = Math.max(0, S.base - CLS[e.type].leak);
        S.enemies.splice(S.enemies.indexOf(e), 1);
        puff(0, e.lane, '#c9b9a0', 10); S.shake = 0.3; hudShake();
      }
    }

    // arrows
    for (const a of S.arrows.slice()) {
      const mv = ARROW_SPEED * dt; a.x += a.dir * mv; a.dist += mv;
      let hit = null;
      if (a.target.hp > 0 && (a.dir > 0 ? a.x >= a.target.x - 0.1 : a.x <= a.target.x + 0.1)) hit = a.target;
      else if (a.target.hp <= 0) {
        const foes = a.team === 'p' ? S.enemies : S.defenders;
        hit = foes.find(f => f.lane === a.lane && f.hp > 0 && Math.abs(f.x - a.x) < 0.2) || null;
      }
      if (hit) { damage(hit, a.dmg * (CLS[hit.type].arrowMul || 1)); S.arrows.splice(S.arrows.indexOf(a), 1); } // broad shields turn most arrows
      else if (a.dist > 9 || a.x < -1 || a.x > COLS + 1) S.arrows.splice(S.arrows.indexOf(a), 1);
    }

    if (S.base <= 0 && S.phase !== 'lost') { S.phase = 'lost'; S.endT = 0; S.log.push({ t: S.time, ev: 'lost' }); }
  }

  function startWave(i) {
    S.phase = 'wave'; S.waveIdx = i; S.waveT = 0;
    S.queue = S.L.waves[i].map(e => Object.assign({}, e));
    const last = i === S.L.waves.length - 1;
    banner(last ? 'Final wave!' : 'Wave ' + (i + 1), last && S.li === 4 ? 'Knights, archers and spearmen — together' : 'The horde advances', 2);
  }

  // ------------------------------------------------------------------ effects
  function puff(x, lane, color, n) { for (let i = 0; i < n; i++) S.fx.push({ k: 'p', x: x + (Math.random() - .5) * .5, lane, y: Math.random() * 0.4, vx: (Math.random() - .5) * 1.2, vy: Math.random() * 0.8 + .3, t: 0, life: .5 + Math.random() * .3, c: color }); }
  function spark(x, lane) { for (let i = 0; i < 4; i++) S.fx.push({ k: 'p', x, lane, y: 0.45 + Math.random() * .2, vx: (Math.random() - .5) * 2.5, vy: Math.random() * 1.5, t: 0, life: .25, c: i % 2 ? '#fff6c8' : '#f4c542' }); }
  function fxUpdate(dt) {
    for (const f of S.fx) { f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt; f.vy -= 2.2 * dt; }
    S.fx = S.fx.filter(f => f.t < f.life);
    for (const c of S.corpses) c.t += dt;
    S.corpses = S.corpses.filter(c => c.t < 1.2);
  }

  // ------------------------------------------------------------------ layout & rendering
  const cv = $('#board'), g = cv.getContext('2d');
  let LY = null, bg = null, bgDirty = true;

  function layout() {
    const r = cv.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 3);
    const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; bgDirty = true; }
    const lanes = S ? S.lanes : 5;
    const tileW = W / (COLS + ML + MR), laneH = H / lanes;
    const fit = Math.min(laneH / 30, tileW / 23);
    // whole-pixel scaling where possible; half steps keep small 10-lane boards readable
    const scale = Math.max(1, fit >= 3 ? Math.floor(fit) : Math.floor(fit * 2) / 2);
    const nLY = { W, H, tileW, laneH, x0: ML * tileW, scale, dpr, lanes };
    if (!LY || LY.W !== W || LY.H !== H || LY.lanes !== lanes) bgDirty = true;
    LY = nLY;
  }
  const X = x => LY.x0 + x * LY.tileW;
  const groundY = lane => (lane + 0.84) * LY.laneH;

  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  function drawBackground() {
    bg = bg || document.createElement('canvas');
    bg.width = LY.W; bg.height = LY.H;
    const b = bg.getContext('2d'), s = LY.scale, R = rng(7 + S.li);
    b.imageSmoothingEnabled = false;
    // lanes of grass
    for (let l = 0; l < S.lanes; l++) {
      const y0 = Math.round(l * LY.laneH), y1 = Math.round((l + 1) * LY.laneH);
      b.fillStyle = l % 2 ? '#3d7a5d' : '#438461';
      b.fillRect(0, y0, LY.W, y1 - y0);
      // quiet pixel tufts
      const n = Math.floor(LY.W * (y1 - y0) / (s * s * 260));
      for (let i = 0; i < n; i++) {
        const x = Math.floor(R() * LY.W / s) * s, y = y0 + Math.floor(R() * (y1 - y0 - 2 * s) / s) * s;
        b.fillStyle = R() < .5 ? '#4f9470' : '#356b51';
        b.fillRect(x, y, s, s * 2); if (R() < .4) b.fillRect(x + s, y + s, s, s);
      }
      if (R() < 0.9) for (let i = 0; i < 3; i++) { // tiny flowers
        const x = Math.floor((LY.x0 + R() * COLS * LY.tileW) / s) * s, y = y0 + Math.floor(R() * (y1 - y0 - 3 * s) / s) * s;
        b.fillStyle = ['#f2e5bd', '#e8a8c0', '#f4c542'][i]; b.fillRect(x, y, s, s);
      }
    }
    // deployment columns tint
    const dx0 = Math.round(X(0)), dx1 = Math.round(X(S.cols));
    b.fillStyle = 'rgba(70,140,230,0.20)'; b.fillRect(dx0, 0, dx1 - dx0, LY.H);
    b.fillStyle = 'rgba(160,210,255,0.55)'; b.fillRect(dx1 - s, 0, s, LY.H);
    for (let y = 0; y < LY.H; y += 6 * s) { b.fillStyle = 'rgba(242,229,189,0.75)'; b.fillRect(dx1 - s, y, s, 3 * s); }
    // grid
    b.fillStyle = 'rgba(20,35,32,0.35)';
    for (let c = 0; c <= COLS; c++) b.fillRect(Math.round(X(c)), 0, Math.max(1, s >> 1 || 1), LY.H);
    for (let l = 1; l < S.lanes; l++) b.fillRect(LY.x0, Math.round(l * LY.laneH), COLS * LY.tileW, Math.max(1, s >> 1 || 1));
    // the wall (base) on the left
    const ww = Math.round(LY.x0);
    b.fillStyle = '#6d7488'; b.fillRect(0, 0, ww, LY.H);
    const bh = 6 * s, bw = 12 * s;
    for (let y = 0, r = 0; y < LY.H; y += bh, r++) for (let x = (r % 2) * -bw / 2; x < ww; x += bw) {
      b.fillStyle = (Math.floor(x / bw) + r) % 3 ? '#8a91a3' : '#7a8195'; b.fillRect(x + s, y + s, bw - s, bh - s);
      b.fillStyle = '#a6adbd'; b.fillRect(x + s, y + s, bw - s, s);
    }
    b.fillStyle = '#1a1b33'; b.fillRect(ww - s * 2, 0, s * 2, LY.H);
    for (let l = 0; l < S.lanes; l++) { // banner per lane
      const y = Math.round(l * LY.laneH + LY.laneH * .18), bx = Math.round(ww * .3);
      b.fillStyle = '#1a1b33'; b.fillRect(bx - s, y - s, 6 * s, 9 * s);
      b.fillStyle = '#2f6aa3'; b.fillRect(bx, y, 4 * s, 7 * s);
      b.fillStyle = '#f2e5bd'; b.fillRect(bx + s, y + 2 * s, 2 * s, 2 * s);
    }
    // horde entry on the right
    const rx = Math.round(X(COLS));
    const grd = b.createLinearGradient(rx, 0, LY.W, 0);
    grd.addColorStop(0, 'rgba(26,27,51,0)'); grd.addColorStop(1, 'rgba(26,27,51,0.65)');
    b.fillStyle = grd; b.fillRect(rx, 0, LY.W - rx, LY.H);
    bgDirty = false;
  }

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
    return 'idle' + (Math.floor((S.time + u.seed) * 1.7) % 2);
  }

  function shadow(x, lane) {
    const s = LY.scale;
    g.fillStyle = 'rgba(16,30,28,0.35)';
    const cx = Math.round(X(x)), cy = Math.round(groundY(lane));
    g.fillRect(cx - 8 * s, cy - s, 16 * s, 2 * s); g.fillRect(cx - 6 * s, cy - 2 * s, 12 * s, 4 * s);
  }

  function hpBar(u) {
    if (u.hp >= u.maxhp) return;
    const s = LY.scale, w = 14 * s, h = Math.max(2, 2 * s);
    const x = Math.round(X(u.x) - w / 2), y = Math.round(groundY(u.lane) - 34 * s);
    g.fillStyle = '#1a1b33'; g.fillRect(x - s, y - s, w + 2 * s, h + 2 * s);
    g.fillStyle = '#3a2030'; g.fillRect(x, y, w, h);
    g.fillStyle = u.team === 'p' ? '#59d39c' : '#e0704f';
    g.fillRect(x, y, Math.max(0, Math.round(w * u.hp / u.maxhp)), h);
  }

  function render() {
    if (!S) return;
    layout();
    if (bgDirty) drawBackground();
    const s = LY.scale;
    g.imageSmoothingEnabled = false;
    g.save();
    if (S.shake > 0) g.translate(Math.round((Math.random() - .5) * 6 * s * S.shake), 0);
    g.drawImage(bg, 0, 0);

    // locked lane (Level 5, before it opens)
    for (let l = S.active; l < S.lanes; l++) {
      const y0 = Math.round(l * LY.laneH), h = Math.round(LY.laneH);
      g.fillStyle = 'rgba(14,15,32,0.62)'; g.fillRect(LY.x0, y0, COLS * LY.tileW, h);
      for (let c = 0; c < COLS; c++) { // barricade stakes
        const x = Math.round(X(c + 0.5)), yb = y0 + h - 3 * s;
        g.fillStyle = '#1a1b33'; g.fillRect(x - 4 * s, yb - 10 * s, 8 * s, 11 * s);
        g.fillStyle = '#7a5434'; g.fillRect(x - 3 * s, yb - 8 * s, 2 * s, 8 * s); g.fillRect(x + s, yb - 8 * s, 2 * s, 8 * s);
        g.fillStyle = '#a07a52'; g.fillRect(x - 3 * s, yb - 9 * s, 2 * s, s); g.fillRect(x + s, yb - 9 * s, 2 * s, s);
        g.fillStyle = '#5c3d29'; g.fillRect(x - 4 * s, yb - 5 * s, 8 * s, 2 * s);
      }
    }
    if (S.laneFlash > 0) {
      const l = S.active - 1;
      g.fillStyle = `rgba(154,230,214,${0.35 * S.laneFlash / 1.6})`;
      g.fillRect(LY.x0, Math.round(l * LY.laneH), COLS * LY.tileW, Math.round(LY.laneH));
    }

    // deployment highlights and squad preview
    if (selected && S.phase !== 'won' && S.phase !== 'lost') {
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 180);
      for (let c = 0; c < S.cols; c++) {
        const x0 = Math.round(X(c)), w = Math.round(LY.tileW);
        if (columnFree(c)) {
          g.fillStyle = `rgba(244,197,66,${0.10 + 0.10 * pulse})`; g.fillRect(x0, 0, w, S.active * LY.laneH);
          g.fillStyle = `rgba(255,236,160,${0.55 + 0.4 * pulse})`;
          g.fillRect(x0, 0, 2 * s, S.active * LY.laneH); g.fillRect(x0 + w - 2 * s, 0, 2 * s, S.active * LY.laneH);
        } else {
          g.fillStyle = 'rgba(14,15,32,0.25)'; g.fillRect(x0, 0, w, S.active * LY.laneH);
        }
      }
      if (hoverCol >= 0 && hoverCol < S.cols) {
        const x0 = Math.round(X(hoverCol)), w = Math.round(LY.tileW);
        if (columnFree(hoverCol)) {
          const ok = S.gold >= CLS[selected].cost;
          g.fillStyle = ok ? 'rgba(255,240,180,0.22)' : 'rgba(196,71,58,0.25)'; g.fillRect(x0, 0, w, S.active * LY.laneH);
          for (let l = 0; l < S.active; l++) drawSprite(selected, 'p', 'idle0', hoverCol + 0.5, l, ok ? 0.6 : 0.3);
        } else { g.fillStyle = 'rgba(196,71,58,0.28)'; g.fillRect(x0, 0, w, S.active * LY.laneH); }
      }
    }

    // units, lane by lane (top to bottom) so lower lanes overlap correctly
    const all = [];
    for (const d of S.defenders) all.push(d);
    for (const e of S.enemies) all.push(e);
    all.sort((a, b) => a.lane - b.lane || a.x - b.x);
    for (const u of all) shadow(u.x, u.lane);
    for (const c of S.corpses) {
      const fr = c.t < 0.18 ? 'hit' : 'die';
      const a = c.t < 0.18 ? 1 : Math.max(0, 1 - (c.t - 0.45) / 0.75);
      drawSprite(c.type, c.team, fr, c.x, c.lane, Math.min(1, a), c.t < 0.1);
    }
    for (const u of all) {
      const fresh = u.team === 'p' && u.spawnT < 0.25;
      drawSprite(u.type, u.team, frameOf(u), u.x, u.lane, fresh ? 0.4 + u.spawnT * 2.4 : undefined, u.hitT > 0.12);
    }
    for (const u of all) hpBar(u);

    // arrows
    for (const a of S.arrows) {
      const x = Math.round(X(a.x)), y = Math.round(groundY(a.lane) - 14 * s);
      g.fillStyle = '#1a1b33'; g.fillRect(x - 6 * s, y - s, 12 * s, 3 * s);
      g.fillStyle = a.team === 'p' ? '#a06c3d' : '#7a5434'; g.fillRect(x - 5 * s, y, 10 * s, s);
      g.fillStyle = '#d3dde0'; g.fillRect(a.dir > 0 ? x + 4 * s : x - 5 * s, y, s, s);
      g.fillStyle = a.team === 'p' ? '#f2e5bd' : '#9a4b2b'; g.fillRect(a.dir > 0 ? x - 5 * s : x + 3 * s, y - s, 2 * s, s); g.fillRect(a.dir > 0 ? x - 5 * s : x + 3 * s, y + s, 2 * s, s);
    }
    // particles
    for (const f of S.fx) {
      g.globalAlpha = Math.max(0, 1 - f.t / f.life);
      g.fillStyle = f.c;
      const sz = 2 * s;
      g.fillRect(Math.round(X(f.x) / s) * s, Math.round((groundY(f.lane) - f.y * LY.laneH) / s) * s, sz, sz);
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
    const left = INCOME_EVERY - S.incomeT;
    const live = S.phase !== 'won' && S.phase !== 'lost';
    setText(hud.pay, live ? `+${INCOME} in ${left.toFixed(1)}s` : '—');
    hud.payBar.style.width = (live ? (S.incomeT / INCOME_EVERY) * 100 : 0) + '%';
    setText(hud.base, String(S.base));
    hud.baseBar.style.width = (S.base / BASE_HP * 100) + '%';
    hud.baseBar.classList.toggle('low', S.base <= 35);
    const n = S.L.waves.length;
    if (S.phase === 'setup') { setText(hud.wave, `Wave 1/${n}`); setText(hud.sub, `Enemies arrive in ${Math.ceil(S.timer)}s`); }
    else if (S.phase === 'break') { setText(hud.wave, `Wave ${S.waveIdx + 2}/${n}`); setText(hud.sub, `Next wave in ${Math.ceil(S.timer)}s`); }
    else if (S.phase === 'wave') { setText(hud.wave, `Wave ${S.waveIdx + 1}/${n}`); setText(hud.sub, `${S.queue.length + S.enemies.length} foes remain`); }
    else if (S.phase === 'won') { setText(hud.wave, `Wave ${n}/${n}`); setText(hud.sub, 'Victory!'); }
    else { setText(hud.sub, 'The wall has fallen'); }
    // cards
    for (const card of tray.children) {
      const type = card.dataset.type, c = CLS[type];
      setText(card.querySelector('.cnt'), '×' + S.active);
      card.classList.toggle('poor', S.gold < c.cost);
      card.classList.toggle('full', !S.columns.some(x => !x));
      card.classList.toggle('sel', selected === type);
    }
    // end of battle
    if ((S.phase === 'won' || S.phase === 'lost') && S.endT > 1.1 && overlay.classList.contains('hidden') && !manual) showEnd();
  }

  let lastPop = 0;
  function goldPop() {
    if (manual) return;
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
    el.innerHTML = title + (sub ? `<small>${sub}</small>` : '');
    el.classList.remove('hidden');
    clearTimeout(bannerTimer); bannerTimer = setTimeout(() => el.classList.add('hidden'), secs * 1000);
  }

  const tray = $('#tray');
  function buildTray() {
    tray.innerHTML = '';
    for (const type of S.L.cards) {
      const c = CLS[type], btn = document.createElement('button');
      btn.className = 'card'; btn.dataset.type = type;
      btn.innerHTML = `<canvas width="96" height="80"></canvas><span class="nm">${c.name} Squad</span>
        <span class="meta"><span class="cnt">×${S.active}</span><span class="cost"><i class="coin"></i>${c.cost}</span></span>`;
      const pc = btn.querySelector('canvas').getContext('2d'); pc.imageSmoothingEnabled = false;
      const sp = Sprites.get(type, 'p', 'idle0');
      pc.drawImage(sp.c, Math.round(48 - sp.ax * 2), 80 - 4 - sp.ay * 2, sp.w * 2, sp.h * 2);
      btn.addEventListener('click', () => {
        if (S.phase === 'won' || S.phase === 'lost') return;
        if (selected === type) { selected = null; return; }
        if (S.gold < c.cost) { btn.classList.remove('deny'); void btn.offsetWidth; btn.classList.add('deny'); }
        selected = type;
      });
      tray.appendChild(btn);
    }
  }

  // pointer input on the board: hover/press previews the squad, release places it
  function colAt(ev) {
    const r = cv.getBoundingClientRect();
    const x = (ev.clientX - r.left) * (cv.width / r.width), y = (ev.clientY - r.top) * (cv.height / r.height);
    if (y < 0 || y > S.active * LY.laneH) return -1;
    const c = Math.floor((x - LY.x0) / LY.tileW);
    return c >= 0 && c < S.cols ? c : -1;
  }
  let pressing = false;
  cv.addEventListener('pointerdown', ev => { if (!S || !selected) return; pressing = true; hoverCol = colAt(ev); try { cv.setPointerCapture(ev.pointerId); } catch (e) {} });
  cv.addEventListener('pointermove', ev => { if (!S || !selected) return; if (ev.pointerType === 'mouse' || pressing) hoverCol = colAt(ev); });
  cv.addEventListener('pointerup', ev => {
    if (!S || !selected || !pressing) return; pressing = false;
    const c = colAt(ev);
    if (c >= 0 && columnFree(c)) {
      if (deploy(selected, c)) { selected = null; }
      else { const card = tray.querySelector(`[data-type="${selected}"]`); if (card) { card.classList.remove('deny'); void card.offsetWidth; card.classList.add('deny'); } }
    }
    if (ev.pointerType !== 'mouse') hoverCol = -1;
  });
  cv.addEventListener('pointercancel', () => { pressing = false; hoverCol = -1; });
  cv.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') hoverCol = -1; });
  window.addEventListener('keydown', ev => {
    if (!S) return;
    if (ev.key === 'Escape') selected = null;
    const n = parseInt(ev.key, 10);
    if (n >= 1 && n <= S.L.cards.length) { const t = S.L.cards[n - 1]; selected = selected === t ? null : t; }
  });

  // ------------------------------------------------------------------ screens
  const overlay = $('#overlay');
  function show(id) { ['#home', '#game', '#victory'].forEach(s => $(s).classList.toggle('hidden', s !== id)); }

  function startLevel(i) {
    levelIndex = i;
    newBattle(i);
    show('#game');
    overlay.classList.add('hidden');
    $('#hudLevel').textContent = `Level ${i + 1} of ${LEVELS.length}`;
    $('#hudName').textContent = S.L.name;
    buildTray();
    bgDirty = true; LY = null;
    layout();
    banner(`Level ${i + 1}: ${S.L.name}`, `${S.L.startLanes || S.lanes} lanes · ${S.cols} deployment columns`, 3.2);
    const tip = $('#tip');
    tip.textContent = S.L.tip; tip.classList.remove('hidden');
    clearTimeout(startLevel.tt); startLevel.tt = setTimeout(() => tip.classList.add('hidden'), i === 0 ? 30000 : 12000);
  }

  function showEnd() {
    const won = S.phase === 'won';
    const btns = $('#ovButtons'); btns.innerHTML = '';
    const add = (label, fn, alt) => { const b = document.createElement('button'); b.className = 'btn' + (alt ? ' alt' : ''); b.textContent = label; b.onclick = fn; btns.appendChild(b); };
    if (won) {
      if (levelIndex === LEVELS.length - 1) { show('#victory'); S = null; return; }
      $('#ovTitle').textContent = 'Rank held!';
      $('#ovText').textContent = `${S.L.name} is won with the wall at ${S.base}/${BASE_HP}. Next: ${LEVELS[levelIndex + 1].name}.`;
      add('Next level', () => startLevel(levelIndex + 1));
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

  $('#playBtn').addEventListener('click', () => startLevel(0));
  $('#homeBtn').addEventListener('click', goHome);
  $('#quitBtn').addEventListener('click', goHome);

  // decorative parades on the home and victory screens
  function parade(canvas, t, victory) {
    const c = canvas.getContext('2d'); c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = '#3d7a5d'; c.fillRect(0, 80, 400, 16); c.fillStyle = '#4f9470'; for (let x = 0; x < 400; x += 14) c.fillRect(x + ((x / 14) % 3) * 3, 82, 2, 2);
    const fr = i => 'idle' + (Math.floor(t * 1.7 + i * .6) % 2);
    const team = [['spear', 30], ['archer', 78], ['knight', 128]];
    team.forEach(([k, x], i) => { const sp = Sprites.get(k, 'p', fr(i)); c.drawImage(sp.c, Math.round(x - sp.ax * 2), 84 - sp.ay * 2, sp.w * 2, sp.h * 2); });
    if (!victory) {
      const foe = [['knight', 272], ['archer', 322], ['spear', 370]];
      foe.forEach(([k, x], i) => { const sp = Sprites.get(k, 'e', 'walk' + (Math.floor(t * 6 + i) % 4)); c.drawImage(sp.c, Math.round(x - sp.ax * 2), 84 - sp.ay * 2, sp.w * 2, sp.h * 2); });
    } else {
      const more = [['knight', 190], ['spear', 240], ['archer', 288], ['knight', 340]];
      more.forEach(([k, x], i) => { const sp = Sprites.get(k, 'p', fr(i + 3)); c.drawImage(sp.c, Math.round(x - sp.ax * 2), 84 - sp.ay * 2, sp.w * 2, sp.h * 2); });
    }
  }

  // ------------------------------------------------------------------ loop
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (S && !manual && $('#game').offsetParent !== null) step(dt);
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
    startLevel, deploy, step, render, showEnd,
    setManual(v) { manual = v; },
    select(t) { selected = t; }, hover(c) { hoverCol = c; }
  };
})();
