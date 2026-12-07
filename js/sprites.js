/* Hold the Rank — procedural pixel-art sprites.
   Every sprite is drawn right-facing in strict side profile on a small grid,
   outlined in dark navy, then mirrored for the enemy horde (left-facing). */
(function () {
  'use strict';
  const SW = 48, SH = 40;           // native sprite canvas
  const AX = 17.5, AY = 38;         // anchor: feet centre (right-facing)
  const OUT = '#1a1b33';

  const PAL = {
    p: { // player: blue & teal cloth, pale steel, cream accents
      cloth: '#2f6aa3', clothD: '#1e4677', clothL: '#4d8fc8',
      hood: ['#1f6a66', '#2f9a90', '#52c2b3', '#9ae6d6'],
      plume: '#33a196', plumeD: '#20716b', plumeL: '#7fe0cf',
      steel: ['#5d6b78', '#9fb0ba', '#d3dde0', '#f5f8f7'],
      cream: '#f2e5bd', creamD: '#cdb688', skin: '#f1c497', skinD: '#d1966a', blush: '#ec9e86',
      leather: '#7a5236', leatherD: '#4f331f', wood: '#a06c3d', woodD: '#6b4424',
      boot: '#33293f', bootL: '#504265', hose: '#273859',
      shieldA: '#2d67a2', shieldB: '#f2e5bd', shieldEdge: '#d3dde0',
      trim: '#f2e5bd', string: '#efe9d6', glove: '#9fb0ba', fletch: '#f2e5bd', fletch2: '#33a196',
      band: '#cdb688', rivet: '#f5f8f7', tassel: '#33a196', tasselD: '#20716b'
    },
    e: { // enemy: muted plum & rust cloth, tarnished steel, battered gear
      cloth: '#6a3858', clothD: '#43213a', clothL: '#8a5277',
      hood: ['#64301b', '#9a4b2b', '#c06e45', '#dca07a'],
      plume: '#9a4b2b', plumeD: '#64301b', plumeL: '#c06e45',
      steel: ['#4c4a3f', '#837e69', '#aca58c', '#d3cbb0'],
      cream: '#c4ad84', creamD: '#937e5b', skin: '#d4a17a', skinD: '#a5704c', blush: '#c98468',
      leather: '#5c3d29', leatherD: '#3a2618', wood: '#7a5434', woodD: '#4f341d',
      boot: '#2b2129', bootL: '#45353f', hose: '#3a2236',
      shieldA: '#6a3858', shieldB: '#9a4b2b', shieldEdge: '#837e69',
      trim: '#9a4b2b', string: '#b4a98d', glove: '#5c3d29', fletch: '#c4ad84', fletch2: '#9a4b2b',
      band: '#4c4a3f', rivet: '#aca58c', tassel: '#9a4b2b', tasselD: '#64301b', rust: '#8d4a26'
    }
  };

  function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  // ---------------------------------------------------------------- painter
  function painter(g) {
    const px = (x, y, c) => { if (!c) return; g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), 1, 1); };
    const rc = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    const ln = (x0, y0, x1, y1, c) => {
      x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      for (;;) { px(x0, y0, c); if (x0 === x1 && y0 === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; } }
    };
    // shaded ellipse; ramp = [dark, mid, light, highlight]
    const ell = (cx, cy, rx, ry, ramp, clip) => {
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry, d = nx * nx + ny * ny;
          if (d > 1 || (clip && !clip(x, y))) continue;
          px(x, y, shade(ramp, nx, ny, d));
        }
    };
    return { px, rc, ln, ell, g };
  }
  function shade(ramp, nx, ny, d) {
    const v = -nx * 0.38 - ny * 0.9 - (d > 0.72 ? 0.35 : 0);
    return v > 0.62 ? ramp[3] : v > 0.05 ? ramp[2] : v > -0.55 ? ramp[1] : ramp[0];
  }

  // ---------------------------------------------------------------- body parts
  const STANCE = { idle: [13, 19], w0: [11, 21], w1: [14, 18], w2: [20, 12], w3: [17, 15] };

  function legs(p, P, st) {
    const [a, b] = STANCE[st];
    // back leg (darker) then front leg
    [[a, P.bootL, P.hose, true], [b, P.boot, P.hose, false]].forEach(([x, , hose, back], i) => {
      p.rc(x, 35, 2, 1, back ? P.clothD : hose);
      p.rc(x - 1 + 1, 36, 3, 2, back ? P.boot : P.bootL);
      p.px(x + 3, 37, back ? P.boot : P.bootL);
      p.px(x, 36, back ? P.boot : P.boot);
    });
  }

  function torso(p, P, team, dy, strap) {
    const y = 27 + dy;
    p.rc(13, y, 10, 8 - dy, P.cloth);
    p.rc(13, y, 2, 8 - dy, P.clothD);
    p.rc(21, y + 1, 1, 5, P.clothL);
    p.rc(13, y, 10, 1, P.clothD);                    // neck shadow
    p.rc(13, 31 + dy, 10, 1, P.leather);              // belt
    p.px(19, 31 + dy, P.cream);                       // buckle
    p.px(20, 31 + dy, P.creamD);
    p.rc(13, 34, 10, 1, P.trim);                      // hem trim
    p.px(16, 32 + dy, P.clothD); p.px(16, 33, P.clothD); p.px(18, 29 + dy, P.clothD); p.px(19, 33, P.clothD);
    if (team === 'e') { p.px(14, 34, P.clothD); p.px(18, 34, P.clothD); p.px(21, 34, P.clothD); p.px(15, 29 + dy, P.leather); p.px(16, 29 + dy, P.leather); }
    if (strap) { p.ln(14, y, 21, y + 6, P.leatherD); p.px(18, y + 3, P.creamD); }
  }

  // ---------------------------------------------------------------- KNIGHT
  function knight(p, P, team, pose, f) {
    const E = team === 'e', S = P.steel;
    const dy = pose === 'idle' ? (f ? 1 : 0) : pose.startsWith('w') && pose.length === 2 ? (pose === 'w1' || pose === 'w3' ? -1 : 0) : 0;
    const st = pose.length === 2 && pose[0] === 'w' ? pose : 'idle';
    const hy = dy;
    // plume (behind helmet)
    if (!E) {
      const t = (pose === 'idle' && f) || pose === 'w1' || pose === 'w3' ? 1 : 0;
      p.rc(12, 8 + hy, 8, 3, P.plume); p.rc(13, 7 + hy, 6, 1, P.plumeL); p.rc(9, 10 + hy, 5, 3, P.plume);
      p.rc(8, 12 + hy, 3, 3 + t, P.plumeD); p.rc(12, 10 + hy, 6, 2, P.plumeD); p.px(10, 9 + hy, P.plumeL);
      p.px(14, 8 + hy, P.plumeL); p.px(7, 14 + hy + t, P.plumeD); p.px(16, 9 + hy, P.plumeL);
    } else {
      p.rc(12, 9 + hy, 6, 2, P.plume); p.rc(10, 10 + hy, 3, 2, P.plumeD); p.px(9, 12 + hy, P.plumeD);
      p.px(14, 8 + hy, P.plumeL); p.px(11, 9 + hy, P.plumeD);
    }
    legs(p, P, st);
    torso(p, P, team, dy, false);
    // great helm
    p.ell(18, 19.6 + hy, 8, 8.1, S, (x, y) => y <= 27 + hy && x <= 25);
    const vy = 19 + hy;
    p.rc(19, vy - 1, 7, 1, S[3]);                     // brow ridge highlight
    p.rc(20, vy, 6, 1, OUT);                           // single visor slit
    p.rc(21, vy + 1, 5, 1, S[0]);
    p.px(22, vy + 4, OUT); p.px(24, vy + 4, OUT);      // breaths
    p.rc(11, 25 + hy, 14, 1, E ? S[0] : P.band);       // rivet band
    [12, 15, 18, 21, 24].forEach(x => p.px(x, 25 + hy, P.rivet));
    p.ln(17, 12 + hy, 17, 17 + hy, S[2]);              // ridge
    if (E) { p.px(14, 15 + hy, S[0]); p.px(15, 16 + hy, S[0]); p.px(13, 21 + hy, P.rust); p.px(12, 22 + hy, P.rust); p.px(21, 13 + hy, P.rust); p.ln(15, 22 + hy, 17, 21 + hy, S[0]); }
    // shield (heater, face shown) in front
    const sy = 22;
    for (let y = sy; y <= 36; y++) {
      const w = y <= 31 ? 9 : Math.max(1, 9 - (y - 31) * 2), x0 = 26 - Math.floor(w / 2);
      for (let x = x0; x < x0 + w; x++) {
        const edge = x === x0 || x === x0 + w - 1 || y === sy;
        let c;
        if (edge) c = y === sy ? S[3] : P.shieldEdge;
        else if (!E) c = (((x - 23) >> 1) + ((y - 23) >> 1)) % 2 ? P.shieldA : P.shieldB;
        else c = Math.abs((x - 22) - (y - 22) * 0.6) < 1.6 ? P.shieldB : P.shieldA;
        p.px(x, y, c);
      }
    }
    p.px(26, 27, S[2]); p.px(26, 28, S[0]); p.px(25, 27, S[3]);
    if (E) { p.g.clearRect(29, 22, 2, 1); p.g.clearRect(30, 23, 1, 1); p.ln(24, 30, 25, 33, P.clothD); p.px(23, 24, S[2]); p.px(29, 26, S[2]); p.px(28, 33, P.clothD); }
    else { p.px(24, 24, '#ffffff'); }
    // sword
    const blade = (pts, chip) => {
      pts.forEach(([x, y, c]) => p.px(x, y, c));
      if (chip) p.g.clearRect(chip[0], chip[1], 1, 1);
    };
    const hand = (x, y) => { p.rc(x, y, 2, 2, P.glove); p.px(x, y, E ? P.leatherD : S[3]); };
    if (pose === 'wind') {
      // raised high over the helm
      const pts = []; for (let i = 0; i < 8; i++) { pts.push([22 - i, 9 - i, S[3]]); pts.push([23 - i, 9 - i, S[2]]); }
      blade(pts, E ? [18, 5] : [19, 6]);
      p.px(14, 1, S[3]);
      p.rc(21, 10, 4, 1, P.creamD); p.px(24, 11, P.leather); p.px(25, 12, P.cream);
      hand(23, 11);
    } else if (pose === 'strike') {
      p.rc(30, 25, 2, 1, P.leather); p.px(29, 25, P.cream);
      p.rc(32, 23, 1, 5, P.creamD);
      for (let x = 33; x <= 44; x++) { p.px(x, 24, S[3]); p.px(x, 25, S[2]); p.px(x, 26, S[1]); }
      p.px(45, 25, S[3]);
      p.g.clearRect(45, 24, 1, 1); p.g.clearRect(45, 26, 1, 1);
      if (E) { p.g.clearRect(39, 24, 1, 1); p.g.clearRect(42, 26, 1, 1); } else p.px(40, 26, S[0]);
      hand(30, 25);
    } else {
      p.px(31, 26, P.cream); p.rc(31, 23, 1, 3, P.leather);
      p.rc(29, 22, 5, 1, P.creamD);
      const pts = [];
      for (let i = 0; i < 10; i++) { const x = 31 + Math.floor(i / 4); pts.push([x, 21 - i, S[3]], [x + 1, 21 - i, S[2]]); }
      pts.push([33, 11, S[3]]);
      blade(pts, E ? [33, 15] : [32, 17]);
      hand(30, 24);
    }
  }

  // ---------------------------------------------------------------- ARCHER
  function archer(p, P, team, pose, f) {
    const E = team === 'e', S = P.steel, H = P.hood;
    const walk = pose.length === 2 && pose[0] === 'w';
    const dy = pose === 'idle' ? (f ? 1 : 0) : walk ? (pose === 'w1' || pose === 'w3' ? -1 : 0) : 0;
    const st = walk ? pose : 'idle';
    const hy = dy;
    // quiver on back
    p.rc(10, 22 + hy, 3, 10, P.leather); p.rc(10, 22 + hy, 1, 10, P.leatherD); p.px(11, 26 + hy, P.creamD); p.px(11, 29 + hy, P.creamD);
    p.px(10, 20 + hy, P.fletch); p.px(11, 19 + hy, P.fletch2); p.px(12, 20 + hy, P.fletch); p.px(11, 21 + hy, P.wood); p.px(12, 21 + hy, P.wood); p.px(13, 19 + hy, P.fletch2);
    // liripipe tail
    p.rc(9, 14 + hy, 2, 7, H[0]); p.px(9, 21 + hy, H[0]); if (E) { p.px(8, 21 + hy, H[0]); p.g.clearRect(10, 20 + hy, 1, 1); }
    legs(p, P, st);
    torso(p, P, team, dy, true);
    // hood
    const opening = (x, y) => x >= 19 && ((x + 0.5 - 23.6) / 4) ** 2 + ((y + 0.5 - 20.8 - hy) / 4.6) ** 2 <= 1;
    p.ell(18, 20 + hy, 7.8, 7.8, H, (x, y) => y <= 27 + hy);
    p.rc(11, 12 + hy, 3, 2, H[1]); p.px(10, 13 + hy, H[1]); p.px(10, 14 + hy, H[0]); p.px(12, 11 + hy, H[2]);
    // trim around face opening + face
    for (let y = 12 + hy; y <= 27 + hy; y++) for (let x = 17; x <= 26; x++) {
      if (opening(x, y)) continue;
      const near = opening(x + 1, y) || opening(x - 1, y) || opening(x, y + 1) || opening(x, y - 1);
      if (near && ((x + 0.5 - 18) / 7.8) ** 2 + ((y + 0.5 - 20 - hy) / 7.8) ** 2 <= 1) p.px(x, y, P.trim);
    }
    for (let y = 12 + hy; y <= 27 + hy; y++) for (let x = 19; x <= 27; x++) if (opening(x, y)) p.px(x, y, P.skin);
    p.rc(20, 16 + hy, 6, 1, P.skinD);                 // hood shadow
    p.px(23, 19 + hy, OUT); p.px(23, 20 + hy, OUT);   // one eye
    p.px(25, 22 + hy, P.blush); p.px(26, 20 + hy, P.skin); // nose tip
    if (E) { p.px(21, 24 + hy, P.skinD); p.px(22, 24 + hy, P.skinD); p.px(14, 16 + hy, H[0]); p.px(15, 17 + hy, H[0]); }
    // bow
    const amp = pose === 'wind' ? 5 : 4, bx = pose === 'strike' ? 29 : 28;
    for (let y = 14; y <= 34; y++) {
      const t = (y - 14) / 20, s = Math.sin(Math.PI * t), x = bx + Math.round(amp * s);
      p.px(x, y, P.wood); if (s > 0.55) p.px(x + 1, y, P.woodD);
    }
    p.px(bx - 1, 13, P.woodD); p.px(bx - 1, 35, P.woodD); p.px(bx, 14, P.cream); p.px(bx, 34, P.cream);
    if (E) { p.px(bx + 2, 18, P.woodD); p.px(bx + 3, 29, P.woodD); }
    const gx = bx + amp;
    if (pose === 'wind') {
      p.ln(bx, 14, 22, 24, P.string); p.ln(22, 24, bx, 34, P.string);
      for (let x = 22; x <= 36; x++) p.px(x, 24, P.wood);
      p.px(37, 24, S[3]); p.px(36, 23, S[2]); p.px(36, 25, S[1]);
      p.px(23, 23, P.fletch); p.px(24, 23, P.fletch2); p.px(23, 25, P.fletch); p.px(24, 25, P.fletch2);
      p.rc(20, 24, 2, 2, E ? P.glove : P.skin);
    } else if (pose === 'strike') {
      p.ln(bx, 14, bx, 34, P.string); p.px(bx - 1, 23, P.string); p.px(bx - 1, 25, P.string);
      p.rc(19, 22, 2, 2, E ? P.glove : P.skin); p.px(19, 21, E ? P.glove : P.skin);
    } else {
      p.ln(bx, 14, bx, 34, P.string);
      p.rc(22, 29 + dy, 2, 2, E ? P.glove : P.skin);
    }
    p.rc(gx - 1, 23, 2, 3, E ? P.glove : P.skin); p.px(gx, 25, E ? P.leatherD : P.skinD);
  }

  // ---------------------------------------------------------------- SPEARMAN
  function spearman(p, P, team, pose, f) {
    const E = team === 'e', S = P.steel;
    const walk = pose.length === 2 && pose[0] === 'w';
    const dy = pose === 'idle' ? (f ? 1 : 0) : walk ? (pose === 'w1' || pose === 'w3' ? -1 : 0) : 0;
    const st = walk ? pose : 'idle';
    const hy = dy;
    // mail aventail behind the head
    for (let y = 20; y <= 28; y++) for (let x = 10; x <= 16; x++) p.px(x, y + hy, (x + y) % 2 ? S[1] : S[0]);
    legs(p, P, st);
    torso(p, P, team, dy, false);
    // face
    p.ell(19.5, 23.5 + hy, 6, 4.6, [P.skinD, P.skin, P.skin, P.skin], (x, y) => x >= 15 && y >= 20 + hy);
    p.rc(15, 27 + hy, 8, 1, P.skinD);
    p.px(22, 23 + hy, OUT); p.px(22, 24 + hy, OUT);
    if (E) { p.px(19, 26 + hy, P.skinD); p.px(21, 26 + hy, P.skinD); p.px(23, 26 + hy, P.skinD); }
    else p.px(23, 25 + hy, P.blush);
    // pointed helmet (conical, with nasal)
    for (let y = 9; y <= 21; y++) {
      const half = Math.min(8.2, (y - 9) * 0.7 + 0.7);
      for (let x = Math.ceil(17.5 - half); x < 17.5 + half; x++) {
        const nx = (x + 0.5 - 17.5) / 8.2, ny = (y - 16) / 6;
        p.px(x, y + hy, shade(S, nx, ny, Math.abs(nx) > 0.82 ? 0.9 : 0.3));
      }
    }
    p.px(17, 8 + hy, S[3]); p.px(17, 7 + hy, S[2]);
    p.rc(10, 20 + hy, 16, 2, E ? S[0] : P.band);
    [11, 14, 17, 20, 23].forEach(x => p.px(x, 20 + hy, P.rivet));
    p.ln(17, 10 + hy, 17, 19 + hy, S[2]); p.px(16, 12 + hy, S[3]);
    p.rc(24, 22 + hy, 1, 4, S[1]); p.px(24, 22 + hy, S[2]);
    if (E) { p.px(14, 14 + hy, S[0]); p.px(20, 17 + hy, P.rust); p.px(21, 18 + hy, P.rust); p.px(13, 18 + hy, P.rust); }
    // spear
    const hand = (x, y) => { p.rc(x, y, 2, 2, E ? P.glove : P.skin); p.px(x + 1, y + 1, E ? P.leatherD : P.skinD); };
    const head = (x, y, dir) => { // dir 'up' or 'right'
      if (dir === 'up') {
        p.px(x, y, S[3]); p.rc(x - 1, y + 1, 3, 3, S[2]); p.px(x + 1, y + 1, S[1]); p.px(x + 1, y + 2, S[1]); p.px(x + 1, y + 3, S[1]);
        p.px(x - 1, y + 1, S[3]); p.px(x, y + 4, S[1]); p.px(x, y + 5, S[0]);
        if (E) p.g.clearRect(x - 1, y + 3, 1, 1);
      } else {
        p.px(x + 5, y, S[3]); p.rc(x + 2, y - 1, 3, 3, S[2]); p.px(x + 2, y + 1, S[1]); p.px(x + 3, y + 1, S[1]); p.px(x + 4, y + 1, S[1]);
        p.px(x + 2, y - 1, S[3]); p.px(x + 1, y, S[1]); p.px(x, y, S[0]);
        if (E) p.g.clearRect(x + 4, y - 1, 1, 1);
      }
    };
    if (pose === 'wind') {
      for (let x = 4; x <= 34; x++) p.px(x, 27, x % 7 === 0 ? P.woodD : P.wood);
      head(34, 27, 'right');
      p.px(33, 28, P.tassel); p.px(32, 29, P.tasselD);
      hand(19, 26); hand(25, 26);
    } else if (pose === 'strike') {
      for (let x = 12; x <= 41; x++) p.px(x, 26, x % 7 === 0 ? P.woodD : P.wood);
      head(41, 26, 'right');
      p.px(40, 27, P.tassel); p.px(39, 28, P.tasselD);
      hand(27, 25); hand(33, 25);
    } else {
      for (let y = 5; y <= 37; y++) p.px(29, y, y % 7 === 0 ? P.woodD : P.wood);
      head(29, 0, 'up');
      p.px(28, 6, P.tassel); p.px(27, 7, P.tassel); p.px(27, 8, P.tasselD); if (!E) p.px(28, 8, P.tasselD); else p.px(26, 9, P.tasselD);
      hand(28, 26 + dy);
    }
  }

  const DRAW = { knight, archer, spear: spearman };

  // ---------------------------------------------------------------- post-processing
  function outline(c) {
    const g = c.getContext('2d'), w = c.width, h = c.height;
    const im = g.getImageData(0, 0, w, h), d = im.data, src = new Uint8ClampedArray(d);
    const a = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : src[(y * w + x) * 4 + 3];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (src[i + 3]) continue;
      if (a(x + 1, y) || a(x - 1, y) || a(x, y + 1) || a(x, y - 1)) { d[i] = 0x1a; d[i + 1] = 0x1b; d[i + 2] = 0x33; d[i + 3] = 255; }
    }
    g.putImageData(im, 0, 0);
    return c;
  }
  function flip(src) { const c = mk(src.width, src.height), g = c.getContext('2d'); g.translate(src.width, 0); g.scale(-1, 1); g.drawImage(src, 0, 0); return c; }
  function rotateBack(src) { // lie down, falling backwards (head toward back) — still a side profile
    const c = mk(src.height, src.width), g = c.getContext('2d');
    g.translate(0, src.width); g.rotate(-Math.PI / 2); g.drawImage(src, 0, 0); return c;
  }
  function flash(src) { const c = mk(src.width, src.height), g = c.getContext('2d'); g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return c; }

  function render(cls, team, pose, f, ox, oy) {
    const c = mk(SW, SH), g = c.getContext('2d');
    g.translate(ox || 0, oy || 0);
    DRAW[cls](painter(g), PAL[team], team, pose, f);
    return outline(c);
  }

  // ---------------------------------------------------------------- cache
  const cache = {};
  function get(cls, team, frame) {
    const key = cls + team + frame;
    if (cache[key]) return cache[key];
    let c;
    if (frame === 'idle0' || frame === 'idle1') c = render(cls, 'p' === team ? 'p' : 'e', 'idle', +frame[4]);
    else if (/^walk\d$/.test(frame)) c = render(cls, team, 'w' + frame[4], 0);
    else if (frame === 'wind' || frame === 'strike') c = render(cls, team, frame, 0);
    else if (frame === 'hit') c = render(cls, team, 'idle', 0, -1, 1);
    else if (frame === 'die') c = rotateBack(render(cls, team, 'idle', 0, 0, 0));
    if (team === 'e') c = flip(c);
    const ax = frame === 'die' ? (team === 'e' ? SH - 23 : 23) : (team === 'e' ? SW - AX : AX);
    const ay = frame === 'die' ? SW - 8 : AY;
    const s = { c, ax, ay, w: c.width, h: c.height, white: null };
    cache[key] = s;
    return s;
  }
  function white(s) { return s.white || (s.white = flash(s.c)); }

  window.Sprites = { get, white, SW, SH, OUT, PAL };
})();
