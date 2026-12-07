/* Hold the Rank — procedural pixel-art sprites (v2, higher detail).
   Every sprite is drawn right-facing, in strict side profile, on a 64×56 grid,
   outlined in dark navy, then mirrored for the enemy horde (left-facing).
   Expressions: calm · blink · shout · hurt. */
(function () {
  'use strict';
  const SW = 64, SH = 56;
  const AX = 26, AY = 54;                 // anchor: feet centre (right-facing)
  const OUT = '#191a31';

  const PAL = {
    p: { // player: blue & teal cloth, pale steel, cream accents
      cloth: ['#173a66', '#235592', '#2f6fb3', '#4d93d6'],
      team: ['#165652', '#23807a', '#33a69c', '#6dd6c6', '#b9f4e8'],
      steel: ['#3c4858', '#6b7d8e', '#a3b4bf', '#d6e1e5', '#ffffff'],
      cream: ['#a88f60', '#d4bd8a', '#f2e5bd', '#fff8e2'],
      skin: ['#b8714c', '#e09d72', '#f5c79c', '#ffe1c2'],
      hair: ['#4a2b1a', '#7a4a29', '#a8693b'],
      beard: ['#7a3c16', '#b0602a', '#dc8a3f'],
      leather: ['#3d2616', '#603e28', '#86603e', '#a98159'],
      wood: ['#573820', '#875a33', '#b27e4b', '#d8a874'],
      boot: ['#211a2b', '#382d47', '#56486c'],
      hose: '#283655', hoseD: '#1c2640',
      glow: '#a6fff2', glowD: '#4fbfb2',
      fieldA: ['#235592', '#2f6fb3', '#4d93d6'], fieldB: ['#d4bd8a', '#f2e5bd', '#fff8e2'],
      band: ['#8a7148', '#c9ad73', '#efd9a0'],
      gem: '#6dd6c6', blush: '#f08f84', scar: null, string: '#f4efdf',
      fletch: ['#f2e5bd', '#33a69c', '#4d93d6']
    },
    e: { // enemy: muted plum & rust cloth, tarnished steel, battered gear
      cloth: ['#33152a', '#51243f', '#6d3858', '#8b5576'],
      team: ['#4c2210', '#77381c', '#a1512c', '#c7784a', '#e3a67c'],
      steel: ['#2c2b26', '#535047', '#7c7866', '#a49e86', '#cbc3a6'],
      cream: ['#6b5c43', '#948061', '#c0aa82', '#d9c7a0'],
      skin: ['#8a573b', '#b07650', '#d09a72', '#e6b993'],
      hair: ['#141116', '#2a2129', '#463944'],
      beard: ['#141116', '#2a2129', '#463944'],
      leather: ['#2a1a10', '#44301f', '#61452c', '#7d5d3e'],
      wood: ['#3b2817', '#5b3e24', '#7c5936', '#9b7951'],
      boot: ['#191317', '#2d232a', '#453741'],
      hose: '#3a2236', hoseD: '#28172a',
      glow: '#ff8d4d', glowD: '#b4502a',
      fieldA: ['#51243f', '#6d3858', '#8b5576'], fieldB: ['#77381c', '#a1512c', '#c7784a'],
      band: ['#2c2b26', '#46443b', '#625e51'],
      gem: '#6e2a1c', blush: null, scar: '#e9c3a0', string: '#b5aa8e',
      fletch: ['#c0aa82', '#a1512c', '#6d3858'], rust: '#8f4a25', rustL: '#b06434'
    }
  };

  function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  const R5 = r => r.length >= 5 ? r : [r[0], r[1], r[2], r[3] || r[2], r[3] || r[2]];

  // ---------------------------------------------------------------- painter
  function painter(g) {
    const px = (x, y, c) => { if (!c) return; g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), 1, 1); };
    const rc = (x, y, w, h, c) => { if (!c || w <= 0 || h <= 0) return; g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };
    const clr = (x, y, w, h) => g.clearRect(x, y, w || 1, h || 1);
    const ln = (x0, y0, x1, y1, c) => {
      x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      for (;;) { px(x0, y0, c); if (x0 === x1 && y0 === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; } }
    };
    const ell = (cx, cy, rx, ry, ramp, clip) => {
      ramp = R5(ramp);
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry, d = nx * nx + ny * ny;
          if (d > 1 || (clip && !clip(x, y))) continue;
          px(x, y, shade(ramp, nx, ny, d));
        }
    };
    return { px, rc, clr, ln, ell, g };
  }
  function shade(r, nx, ny, d) {
    const v = -nx * 0.42 - ny * 0.86 - (d > 0.8 ? 0.4 : 0);
    return v > 0.78 ? r[4] : v > 0.3 ? r[3] : v > -0.18 ? r[2] : v > -0.62 ? r[1] : r[0];
  }

  // ---------------------------------------------------------------- shared body parts
  const STEPS = {
    idle: [[20, 0], [28, 0]],
    w0: [[17, 0], [31, 0]], w1: [[23, -1], [27, 0]],
    w2: [[31, 0], [17, 0]], w3: [[27, 0], [23, -1]]
  };
  function legs(p, P, st) {
    const [[bx, bl], [fx, fl]] = STEPS[st] || STEPS.idle;
    boot(p, P, bx, bl, true); boot(p, P, fx, fl, false);
  }
  function boot(p, P, x, lift, back) {
    const B = P.boot, L = P.leather, y = lift;
    p.rc(x + 1, 47 + y, 3, 3, back ? P.hoseD : P.hose);
    p.rc(x, 49 + y, 5, 1, back ? L[0] : L[2]);               // cuff
    p.rc(x, 50 + y, 5, 2, back ? B[0] : B[1]);
    p.rc(x, 52 + y, 6, 1, back ? B[0] : B[1]);
    p.rc(x, 53 + y, 6, 1, B[0]);                               // sole
    if (!back) { p.px(x + 1, 50 + y, B[2]); p.px(x + 2, 50 + y, B[2]); p.px(x + 4, 52 + y, B[2]); p.px(x + 1, 49 + y, L[3]); }
  }

  function torso(p, P, E, kind, dy) {
    const C = P.cloth, S = P.steel, L = P.leather, y0 = 39 + dy;
    for (let y = y0; y <= 49; y++) {
      const ins = y === 49 ? 1 : 0;
      for (let x = 19 + ins; x <= 32 - ins; x++) p.px(x, y, x <= 19 ? C[0] : x <= 21 ? C[1] : x >= 31 ? C[3] : C[2]);
    }
    const belt = 45 + dy;
    if (kind === 'knight') {                                    // cuirass
      for (let y = y0; y < belt; y++) for (let x = 19; x <= 32; x++) p.px(x, y, x <= 20 ? S[1] : x >= 29 ? S[3] : S[2]);
      p.ln(30, y0 + 1, 30, belt - 2, S[4]); p.rc(19, belt - 1, 14, 1, S[1]);
      p.px(24, y0 + 2, S[3]); p.px(25, y0 + 2, S[3]);
    } else if (kind === 'spear') {                              // quilted gambeson
      for (let y = y0 + 1; y < belt; y++) for (let x = 21; x <= 31; x += 3) p.px(x, y, C[1]);
      for (let x = 20; x <= 31; x += 2) p.px(x, y0 + 3, C[1]);
    } else {                                                     // archer tunic + strap
      p.ln(20, y0, 31, y0 + 6, L[1]); p.ln(20, y0 + 1, 31, y0 + 7, L[2]);
      p.rc(25, y0 + 3, 2, 2, P.cream[2]);
    }
    p.rc(19, belt, 14, 2, L[1]); p.rc(19, belt, 14, 1, L[2]);   // belt
    p.rc(28, belt, 3, 2, P.cream[2]); p.px(29, belt + 1, L[0]); p.px(28, belt, P.cream[3]);
    for (let y = belt + 2; y <= 49; y++) { p.px(23, y, C[1]); p.px(27, y, C[1]); }
    p.rc(20, 49, 12, 1, kind === 'knight' ? P.team[2] : P.cream[1]); // hem trim
    if (E) { p.clr(22, 49); p.clr(26, 49); p.px(21, 48, C[0]); p.px(29, 42 + dy, L[2]); p.px(30, 42 + dy, L[2]); p.px(29, 43 + dy, L[1]); } // tears & patch
  }

  function hand(p, P, x, y, glove) {
    const c = glove ? (glove === 'steel' ? P.steel : P.leather) : P.skin;
    p.rc(x, y, 3, 3, c[1]); p.px(x + 1, y, c[2]); p.px(x + 2, y, c[2]); p.px(x, y + 2, c[0]);
  }
  function sleeve(p, P, x0, y0, x1, y1) { const C = P.cloth; p.ln(x0, y0, x1, y1, C[2]); p.ln(x0, y0 + 1, x1, y1 + 1, C[1]); p.ln(x0, y0 - 1, x1, y1 - 1, C[3]); }

  // eye helpers for open-faced classes
  function eye(p, P, E, x, y, ex) {
    if (ex === 'blink') { p.rc(x, y + 2, 2, 1, OUT); return; }
    if (ex === 'hurt') { p.px(x, y, OUT); p.px(x + 1, y + 1, OUT); p.px(x, y + 2, OUT); return; }
    p.rc(x, y, 2, 3, OUT); p.px(x + 1, y, '#ffffff');
    if (ex === 'shout') p.px(x + 1, y + 1, E ? '#ff8d4d' : '#ffffff');
  }

  // ---------------------------------------------------------------- KNIGHT
  function knight(p, P, E, pose, ex, dy, st, f) {
    const S = P.steel, T = P.team, C = P.cloth, hy = dy;
    // cape (behind)
    for (let y = 39 + dy; y <= 51; y++) {
      const t = (y - 39) / 12, x0 = Math.round(19 - t * 6.5 - (f && y > 46 ? 1 : 0));
      for (let x = x0; x <= 21; x++) p.px(x, y, E ? (x === x0 ? C[0] : C[1]) : (x === x0 ? T[0] : x < x0 + 2 ? T[1] : T[2]));
    }
    if (E) { p.clr(13 - f, 51); p.clr(15, 51); p.clr(14, 50); p.clr(17, 51); } else { p.px(17, 44, T[3]); p.px(16, 46, T[3]); }
    // plume
    if (!E) {
      p.ell(24, 15 + hy, 6.5, 3.4, T); p.ell(17, 16.5 + hy, 5.2, 3.4, T); p.ell(12, 20.5 + hy, 3.6, 4, T);
      p.ell(9.5 - f, 26 + hy, 2.6, 3.2, T);
      p.ln(28, 14 + hy, 18, 15 + hy, T[1]); p.ln(19, 18 + hy, 13, 21 + hy, T[1]); p.ln(12, 23 + hy, 10 - f, 27 + hy, T[1]);
      p.ln(20, 13 + hy, 26, 12 + hy, T[4]); p.px(14, 15 + hy, T[4]); p.px(10, 20 + hy, T[3]);
    } else {
      p.ell(24, 16 + hy, 4.2, 2.6, T); p.ell(19, 17 + hy, 3.2, 2.4, T);
      p.ln(17, 18 + hy, 13, 23 + hy + f, T[1]); p.px(12, 24 + hy + f, T[0]); p.px(22, 14 + hy, T[3]);
    }
    legs(p, P, st);
    torso(p, P, E, 'knight', dy);
    // great helm
    const cy = 29 + hy;
    p.ell(26, cy, 11.5, 12, S, (x, y) => y <= 40 + hy && x <= 37);
    p.ln(31, 19 + hy, 31, 38 + hy, S[1]); p.ln(32, 20 + hy, 32, 38 + hy, S[3]);       // faceplate seam
    p.rc(31, 26 + hy, 7, 1, S[4]);                                                     // brow ridge
    p.rc(31, 27 + hy, 7, 1, OUT); p.rc(32, 28 + hy, 6, 1, OUT);                         // visor slit
    p.rc(32, 29 + hy, 6, 1, S[1]);
    const gl = ex === 'hurt' ? null : ex === 'blink' ? P.glowD : P.glow;               // eye glint in the dark
    p.px(35, 27 + hy, gl); if (ex === 'shout') { p.px(36, 27 + hy, P.glow); p.px(35, 28 + hy, P.glowD); }
    [[33, 32], [35, 32], [34, 34], [36, 34], [33, 36], [35, 36]].forEach(([x, y]) => { p.px(x, y + hy, OUT); p.px(x, y + 1 + hy, S[3]); });
    p.rc(15, 37 + hy, 22, 2, P.band[1]); p.rc(16, 37 + hy, 20, 1, P.band[2]);           // rivet band
    for (let x = 17; x <= 35; x += 4) { p.px(x, 37 + hy, S[4]); p.px(x, 38 + hy, P.band[0]); }
    p.rc(19, 21 + hy, 2, 4, S[4]); p.px(21, 20 + hy, S[4]); p.px(18, 26 + hy, S[3]);    // specular
    if (E) {
      [[21, 23], [26, 33], [18, 30], [28, 21]].forEach(([x, y]) => { p.px(x, y + hy, S[0]); p.px(x + 1, y + 1 + hy, S[3]); });
      p.ln(27, 19 + hy, 29, 24 + hy, S[0]);
      p.ln(19, 39 + hy, 19, 41 + hy, P.rust); p.ln(23, 39 + hy, 23, 40 + hy, P.rust); p.px(31, 39 + hy, P.rust);
      p.px(16, 28 + hy, P.rust); p.px(17, 29 + hy, P.rustL);
    }
    // shield (face shown, held at the front)
    for (let y = 35; y <= 53; y++) {
      const w = y <= 45 ? 14 : Math.max(2, 14 - (y - 45) * 2), x0 = Math.round(37.5 - w / 2);
      for (let x = x0; x < x0 + w; x++) {
        const edge = x === x0 || x === x0 + w - 1 || y === 35 || (y > 45 && (x === x0 + 1 || x === x0 + w - 2));
        let c;
        if (edge) c = (y === 35 || x < 37) ? S[3] : S[1];
        else {
          const sheen = (x - 31) - (y - 35) * 0.7, k = sheen > 3 && sheen < 6 ? 2 : sheen < -3 ? 0 : 1;
          if (!E) c = ((Math.floor((x - 31) / 3) + Math.floor((y - 36) / 3)) % 2 ? P.fieldA : P.fieldB)[k];
          else c = Math.abs((y - 37) - Math.abs(x - 37.5) * 0.85) < 1.6 ? P.fieldB[k] : P.fieldA[k];
        }
        p.px(x, y, c);
      }
    }
    [[32, 36], [43, 36], [32, 44], [43, 44]].forEach(([x, y]) => p.px(x, y, S[4]));
    p.ell(37.5, 42, 2.2, 2.2, S);
    if (E) {
      p.clr(42, 35, 3, 1); p.clr(44, 36); p.px(42, 36, S[1]);
      p.ln(33, 39, 35, 44, C[0]); p.ln(35, 44, 34, 48, C[0]); p.ln(41, 47, 39, 50, C[0]);
      p.ln(40, 39, 45, 33, P.wood[2]); p.ln(40, 40, 45, 34, P.wood[1]);                // arrow stuck in the shield
      p.px(46, 32, P.fletch[0]); p.px(47, 33, P.fletch[1]); p.px(46, 33, P.fletch[1]); p.px(45, 32, P.fletch[0]);
    } else { p.px(33, 37, '#ffffff'); p.px(34, 37, P.fieldB[2]); }
    // sword
    const blade = (pts) => pts.forEach(([x, y, c]) => p.px(x, y, c));
    if (pose === 'wind') {
      const pts = [];
      for (let i = 0; i < 14; i++) { pts.push([33 - i, 12 - i, S[4]], [34 - i, 12 - i, S[3]], [34 - i, 13 - i, S[2]]); }
      blade(pts); if (E) p.clr(26, 6); else p.clr(27, 7);
      p.ln(31, 15, 36, 10, P.band[2]); p.ln(32, 16, 37, 11, P.band[1]);
      p.ln(35, 14, 37, 16, P.leather[1]); p.px(38, 17, P.gem);
      hand(p, P, 35, 14, 'steel');
    } else if (pose === 'strike') {
      p.rc(44, 42, 3, 2, P.leather[1]); p.px(43, 42, P.gem);
      p.rc(47, 38, 2, 8, P.band[1]); p.px(47, 38, P.band[2]);
      for (let x = 49; x <= 61; x++) { p.px(x, 41, S[4]); p.px(x, 42, S[3]); p.px(x, 43, S[2]); }
      for (let x = 50; x <= 57; x++) p.px(x, 42, S[1]);
      p.px(62, 42, S[4]); p.clr(62, 41); p.clr(62, 43);
      if (E) { p.clr(55, 41); p.clr(58, 43); p.px(52, 43, P.rust); } else p.clr(56, 43);
      hand(p, P, 44, 41, 'steel');
    } else {
      p.rc(46, 38, 2, 4, P.leather[1]); p.px(46, 38, P.leather[3]);
      p.rc(43, 37, 8, 1, P.band[1]); p.px(43, 37, P.band[2]); p.px(50, 36, P.band[1]); p.px(43, 36, P.band[1]);
      for (let y = 18; y <= 36; y++) { p.px(46, y, S[4]); p.px(47, y, S[3]); p.px(48, y, S[2]); }
      for (let y = 22; y <= 34; y++) p.px(47, y, S[1]);
      p.px(47, 17, S[4]); p.px(46, 17, S[3]); p.clr(48, 17);
      p.px(47, 42, P.gem); p.px(46, 42, P.leather[0]);
      if (E) { p.clr(48, 24); p.clr(46, 29); p.px(48, 31, P.rust); } else p.clr(48, 26);
      hand(p, P, 45, 39, 'steel');
    }
  }

  // ---------------------------------------------------------------- ARCHER
  function archer(p, P, E, pose, ex, dy, st, f) {
    const H = P.team, L = P.leather, W = P.wood, K = P.skin, hy = dy;
    // long hood tail (liripipe)
    for (let i = 0; i < 16; i++) {
      const y = 24 + i + hy, x = Math.round(14 - i * 0.4 - (f && i > 8 ? 1 : 0)), w = i < 6 ? 3 : i < 12 ? 2 : 1;
      p.rc(x, y, w, 1, i % 5 === 0 ? H[0] : H[1]);
    }
    if (E) p.clr(8 - f, 39 + hy);
    // quiver
    for (let y = 31; y <= 46; y++) { const x = Math.round(13 + (y - 31) * 0.25); p.rc(x, y + hy, 4, 1, L[1]); p.px(x, y + hy, L[0]); p.px(x + 3, y + hy, L[2]); }
    p.rc(14, 34 + hy, 4, 1, L[3]); p.rc(16, 43 + hy, 4, 1, L[3]);
    [[12, 27, 0], [15, 26, 1], [17, 28, 2]].forEach(([x, y, k]) => { p.rc(x, y + hy, 2, 3, P.fletch[k]); p.px(x, y + hy, P.fletch[(k + 1) % 3]); p.px(x + 1, y + 3 + hy, W[1]); });
    legs(p, P, st);
    torso(p, P, E, 'archer', dy);
    // hood
    p.ell(26, 29 + hy, 11.5, 11.5, H, (x, y) => y <= 40 + hy);
    p.ell(17, 20 + hy, 4.2, 3.2, H); p.px(13, 17 + hy, H[2]); p.px(12, 16 + hy, H[3]); p.px(14, 18 + hy, H[2]);
    for (let x = 17; x <= 34; x++) { const y = 39 + hy + ((x % 4) === 0 ? 1 : 0); p.px(x, y, H[1]); p.px(x, 40 + hy, x % 4 === 0 ? H[0] : H[1]); } // shoulder mantle
    p.ln(18, 26 + hy, 21, 34 + hy, H[1]);                                              // cloth fold
    const open = (x, y) => x >= 27 && ((x + 0.5 - 33.5) / 6.3) ** 2 + ((y + 0.5 - 30.5 - hy) / 7.6) ** 2 <= 1;
    const trimC = P.cream[E ? 1 : 2];
    for (let y = 20 + hy; y <= 40 + hy; y++) for (let x = 25; x <= 40; x++) {
      if (open(x, y)) continue;
      if ((open(x + 1, y) || open(x - 1, y) || open(x, y + 1) || open(x, y - 1)) && ((x + 0.5 - 26) / 11.5) ** 2 + ((y + 0.5 - 29 - hy) / 11.5) ** 2 <= 1) p.px(x, y, trimC);
    }
    for (let y = 20 + hy; y <= 40 + hy; y++) for (let x = 27; x <= 40; x++) if (open(x, y)) p.px(x, y, x <= 29 || y <= 25 + hy ? K[1] : K[2]);
    p.px(37, 31 + hy, K[3]); p.px(38, 31 + hy, K[3]);                                     // cheek light
    // hair fringe
    const Hh = P.hair;
    for (let x = 28; x <= 39; x++) if (open(x, 24 + hy)) { p.px(x, 23 + hy, Hh[1]); p.px(x, 24 + hy, Hh[1]); if (x % 3 === 1) p.px(x, 25 + hy, Hh[0]); if (x % 3 === 0) p.px(x, 23 + hy, Hh[2]); }
    p.px(31, 26 + hy, Hh[1]); p.px(37, 26 + hy, Hh[1]);
    // brow, eye, nose, mouth
    if (E) { p.px(34, 26 + hy, Hh[0]); p.px(35, 27 + hy, Hh[0]); p.px(36, 27 + hy, Hh[0]); p.px(37, 28 + hy, Hh[0]); }
    else p.rc(34, 27 + hy, 4, 1, Hh[0]);
    eye(p, P, E, 35, 28 + hy, ex);
    p.px(40, 31 + hy, K[2]); p.px(40, 32 + hy, K[1]);
    if (ex === 'shout') { p.rc(37, 34 + hy, 2, 2, OUT); p.px(37, 35 + hy, '#c2504c'); }
    else if (ex === 'hurt') { p.px(36, 35 + hy, K[0]); p.px(37, 34 + hy, K[0]); p.px(38, 35 + hy, K[0]); }
    else if (E) { p.rc(36, 35 + hy, 3, 1, K[0]); p.px(36, 34 + hy, K[0]); }
    else { p.px(37, 35 + hy, K[0]); p.px(38, 34 + hy, K[0]); }
    if (P.blush) { p.rc(34, 32 + hy, 2, 1, P.blush); p.px(36, 31 + hy, K[1]); p.px(38, 32 + hy, K[1]); }
    if (P.scar) p.ln(33, 29 + hy, 37, 33 + hy, P.scar);
    if (!E) { p.ln(18, 18 + hy, 13, 10 + hy, P.cream[2]); p.ln(17, 18 + hy, 12, 11 + hy, P.cream[1]); p.px(12, 9 + hy, P.cream[3]); p.px(14, 12 + hy, P.cream[0]); } // feather
    // bow
    const amp = pose === 'wind' ? 7 : 5, bx = 41;
    const bowX = y => { const t = (y - 23) / 30; let x = bx + Math.round(amp * Math.sin(Math.PI * t)); if (t < 0.08 || t > 0.92) x += 1; return x; };
    for (let y = 23; y <= 53; y++) { const x = bowX(y); p.px(x, y, y < 38 ? W[3] : W[2]); p.px(x + 1, y, W[1]); }
    p.px(bowX(23) + 1, 22, W[1]); p.px(bowX(53) + 1, 54, W[1]);
    p.rc(bowX(38) - 1, 36, 3, 5, L[2]); p.px(bowX(38) - 1, 36, L[3]);
    if (E) { p.px(bowX(28) + 1, 28, W[0]); p.px(bowX(47), 47, W[0]); }
    const top = [bowX(23), 23], bot = [bowX(53), 53];
    if (pose === 'wind') {
      p.ln(top[0], top[1], 31, 38, P.string); p.ln(31, 38, bot[0], bot[1], P.string);
      for (let x = 31; x <= 53; x++) p.px(x, 38, W[2]);
      p.px(54, 38, P.steel[4]); p.px(53, 37, P.steel[3]); p.px(53, 39, P.steel[2]); p.px(55, 38, P.steel[3]);
      p.rc(31, 37, 3, 1, P.fletch[0]); p.rc(31, 39, 3, 1, P.fletch[1]);
      sleeve(p, P, 28, 41, 44, 39); hand(p, P, bowX(38) - 1, 37, E ? 'leather' : null);
      sleeve(p, P, 24, 42, 29, 39); hand(p, P, 29, 37, E ? 'leather' : null);
    } else if (pose === 'strike') {
      p.ln(top[0], top[1], bx + 1, 38, P.string); p.ln(bx + 1, 38, bot[0], bot[1], P.string);
      sleeve(p, P, 28, 41, 44, 39); hand(p, P, bowX(38) - 1, 37, E ? 'leather' : null);
      hand(p, P, 22, 35, E ? 'leather' : null); p.px(21, 34, K[2]); p.px(23, 34, K[2]);
    } else {
      p.ln(top[0], top[1], bot[0], bot[1], P.string);
      sleeve(p, P, 28, 41 + dy, 43, 40); hand(p, P, bowX(38) - 1, 38, E ? 'leather' : null);
    }
  }

  // ---------------------------------------------------------------- SPEARMAN
  function spearman(p, P, E, pose, ex, dy, st, f) {
    const S = P.steel, K = P.skin, W = P.wood, T = P.team, hy = dy;
    // mail aventail behind the head
    for (let y = 29; y <= 43; y++) for (let x = 15; x <= 24; x++) {
      if (y >= 42 && (x + y) % 3 === 0) continue;
      p.px(x, y + hy, (x + y) % 2 ? S[2] : S[1]);
    }
    legs(p, P, st);
    torso(p, P, E, 'spear', dy);
    p.ell(24, 40 + dy, 4.5, 3, S);                                                      // pauldron
    // face
    p.ell(30.5, 35.5 + hy, 8.5, 6.5, K, (x) => x >= 23);
    p.rc(31, 31 + hy, 6, 1, K[0]);                                                      // shade under the brim
    // pointed helmet (spangenhelm with nasal)
    for (let y = 12; y <= 30; y++) {
      const half = Math.min(12.2, (y - 12) * 0.72 + 0.8);
      for (let x = Math.ceil(25.5 - half); x < 25.5 + half; x++) {
        const nx = (x + 0.5 - 25.5) / 12.2, ny = (y - 23) / 9;
        p.px(x, y + hy, shade(S, nx, ny, Math.abs(nx) > 0.85 ? 0.9 : 0.3));
      }
    }
    p.px(25, 11 + hy, S[4]); p.px(25, 10 + hy, S[3]);
    p.ln(25, 12 + hy, 25, 28 + hy, S[3]); p.ln(21, 28 + hy, 24, 15 + hy, S[1]); p.ln(30, 28 + hy, 27, 15 + hy, S[1]);
    p.rc(13, 29 + hy, 26, 2, P.band[1]); p.rc(13, 29 + hy, 26, 1, P.band[2]);
    for (let x = 15; x <= 37; x += 4) { p.px(x, 29 + hy, S[4]); p.px(x, 30 + hy, P.band[0]); }
    p.rc(36, 31 + hy, 2, 5, S[2]); p.px(36, 31 + hy, S[4]); p.px(37, 35 + hy, S[1]);    // nasal
    p.px(22, 17 + hy, S[4]); p.px(22, 18 + hy, S[4]); p.px(23, 16 + hy, S[3]);
    if (E) { p.px(19, 21 + hy, S[0]); p.px(20, 22 + hy, S[3]); p.px(29, 24 + hy, P.rust); p.px(30, 25 + hy, P.rust); p.px(17, 27 + hy, P.rustL); }
    // face details
    eye(p, P, E, 33, 32 + hy, ex);
    if (E) { p.px(32, 31 + hy, P.hair[0]); p.px(33, 31 + hy, P.hair[0]); }
    p.rc(38, 33 + hy, 2, 2, K[2]); p.px(39, 34 + hy, K[1]); p.px(38, 33 + hy, K[3]);   // nose
    const B = P.beard;
    if (!E) {                                                                           // a proud ginger moustache
      p.rc(32, 36 + hy, 7, 1, B[1]); p.rc(31, 37 + hy, 3, 1, B[1]); p.px(30, 38 + hy, B[0]); p.px(38, 37 + hy, B[0]);
      p.rc(34, 36 + hy, 3, 1, B[2]);
      if (ex === 'shout') { p.rc(35, 38 + hy, 3, 2, OUT); p.px(36, 39 + hy, '#c2504c'); }
      else if (ex === 'hurt') { p.px(35, 39 + hy, K[0]); p.px(36, 38 + hy, K[0]); p.px(37, 39 + hy, K[0]); }
      p.px(36, 31 + hy, K[0]);
      if (P.blush) p.px(31, 34 + hy, P.blush);
    } else {                                                                            // scraggly beard, scar, gritted teeth
      for (let y = 37; y <= 42; y++) for (let x = 25; x <= 37 - (y - 37); x++) if ((x * 7 + y * 3) % 5 !== 0) p.px(x, y + hy, (x + y) % 3 ? B[1] : B[0]);
      p.px(31, 43 + hy, B[1]); p.px(28, 43 + hy, B[0]);
      if (ex === 'shout') { p.rc(34, 37 + hy, 3, 2, OUT); p.px(35, 37 + hy, P.cream[3]); }
      else { p.rc(34, 37 + hy, 3, 1, P.cream[2]); p.px(35, 37 + hy, OUT); }
      p.ln(31, 30 + hy, 35, 36 + hy, P.scar);
    }
    // spear
    const head = (x, y, dir) => {
      if (dir === 'up') {
        const rows = [[0, 1], [-1, 2], [-1, 3], [-2, 3], [-2, 3], [-1, 2], [-1, 2], [0, 1]];
        rows.forEach(([a, w], i) => { for (let k = 0; k < w + 1 - a; k++) { const xx = x + a + k; p.px(xx, y + i, xx <= x ? S[4] : xx === x + 1 ? S[3] : S[2]); } });
        p.rc(x, y + 8, 2, 2, S[1]); p.rc(x, y + 10, 2, 1, P.leather[2]);
        if (E) p.clr(x + 2, y + 3);
      } else {
        const cols = [[0, 1], [-1, 2], [-1, 3], [-2, 3], [-2, 3], [-1, 2], [-1, 2], [0, 1]];
        cols.forEach(([a, w], i) => { for (let k = 0; k < w + 1 - a; k++) { const yy = y + a + k; p.px(x + 10 - i, yy, yy <= y ? S[4] : yy === y + 1 ? S[3] : S[2]); } });
        p.rc(x, y, 2, 2, S[1]); p.rc(x - 1, y, 1, 2, P.leather[2]);
        if (E) p.clr(x + 7, y + 2);
      }
    };
    const pennant = (sx, sy) => {                                                       // streams backwards from the shaft
      for (let r = 0; r < 7; r++) {
        const len = 10 - Math.abs(r - 3) * 2 - (r > 3 ? 1 : 0);
        for (let i = 0; i < len; i++) {
          const x = sx - 1 - i, y = sy + r + (i > 4 && f ? 1 : 0);
          if (E && (i === 4 && r === 2 || i === 7 && r === 4)) continue;
          p.px(x, y, !E && r === 3 ? P.cream[2] : r < 3 ? T[3] : T[2]);
        }
      }
    };
    if (pose === 'wind') {
      for (let x = 4; x <= 51; x++) { p.px(x, 42, W[2]); p.px(x, 43, x % 8 === 0 ? W[0] : W[1]); }
      head(52, 42, 'right');
      sleeve(p, P, 27, 41, 30, 41); hand(p, P, 29, 41, E ? 'leather' : null);
      sleeve(p, P, 29, 42, 37, 41); hand(p, P, 37, 41, E ? 'leather' : null);
    } else if (pose === 'strike') {
      for (let x = 16; x <= 53; x++) { p.px(x, 41, W[2]); p.px(x, 42, x % 8 === 0 ? W[0] : W[1]); }
      head(54, 41, 'right');
      sleeve(p, P, 28, 41, 40, 40); hand(p, P, 40, 40, E ? 'leather' : null); hand(p, P, 47, 40, E ? 'leather' : null);
    } else {
      for (let y = 10; y <= 53; y++) { p.px(46, y, W[2]); p.px(47, y, y % 8 === 0 ? W[0] : W[1]); }
      p.rc(46, 22, 2, 1, P.leather[2]);
      head(46, 0, 'up');
      pennant(46, 11);
      sleeve(p, P, 28, 41 + dy, 44, 42); hand(p, P, 44, 41, E ? 'leather' : null);
    }
  }

  const DRAW = { knight, archer, spear: spearman };

  // after-outline flourishes (motion smears etc.)
  function post(g, cls, pose) {
    g.fillStyle = 'rgba(255,255,255,0.55)';
    if (cls === 'knight' && pose === 'strike') { for (let i = 0; i < 10; i++) { const a = -1.2 + i * 0.13; g.fillRect(Math.round(44 + Math.cos(a) * 15), Math.round(42 + Math.sin(a) * 15), 1, 1); } }
    if (cls === 'spear' && pose === 'strike') { g.fillRect(8, 39, 6, 1); g.fillRect(4, 44, 8, 1); g.fillRect(10, 47, 5, 1); }
    if (cls === 'archer' && pose === 'strike') { g.fillRect(44, 30, 1, 3); g.fillRect(44, 45, 1, 3); g.fillRect(40, 37, 1, 2); }
  }

  // ---------------------------------------------------------------- post-processing
  function outline(c) {
    const g = c.getContext('2d'), w = c.width, h = c.height;
    const im = g.getImageData(0, 0, w, h), d = im.data, src = new Uint8ClampedArray(d);
    const a = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : src[(y * w + x) * 4 + 3];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (src[i + 3]) continue;
      if (a(x + 1, y) || a(x - 1, y) || a(x, y + 1) || a(x, y - 1)) { d[i] = 0x19; d[i + 1] = 0x1a; d[i + 2] = 0x31; d[i + 3] = 255; }
    }
    g.putImageData(im, 0, 0);
    return c;
  }
  function flip(src) { const c = mk(src.width, src.height), g = c.getContext('2d'); g.translate(src.width, 0); g.scale(-1, 1); g.drawImage(src, 0, 0); return c; }
  function rotateBack(src) { const c = mk(src.height, src.width), g = c.getContext('2d'); g.translate(0, src.width); g.rotate(-Math.PI / 2); g.drawImage(src, 0, 0); return c; }
  function flash(src) { const c = mk(src.width, src.height), g = c.getContext('2d'); g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return c; }

  // frame name -> pose, expression, body bob, stance, flutter
  const FRAMES = {
    idle0: ['idle', 'calm', 0, 'idle', 0], idle1: ['idle', 'calm', 1, 'idle', 1], idle2: ['idle', 'blink', 0, 'idle', 0],
    walk0: ['idle', 'calm', 0, 'w0', 0], walk1: ['idle', 'calm', -1, 'w1', 1], walk2: ['idle', 'calm', 0, 'w2', 0], walk3: ['idle', 'calm', -1, 'w3', 1],
    wind: ['wind', 'calm', 1, 'idle', 0], strike: ['strike', 'shout', 0, 'idle', 1], hit: ['idle', 'hurt', 0, 'idle', 0]
  };
  function render(cls, team, frame) {
    const c = mk(SW, SH), g = c.getContext('2d');
    const [pose, ex, dy, st, f] = FRAMES[frame];
    if (frame === 'hit') g.translate(-1, 1);
    DRAW[cls](painter(g), PAL[team], team === 'e', pose, ex, dy, st, f);
    outline(c);
    if (frame !== 'hit') { g.setTransform(1, 0, 0, 1, 0, 0); post(g, cls, pose); }
    return c;
  }

  // ---------------------------------------------------------------- cache
  const cache = {};
  function get(cls, team, frame) {
    const key = cls + team + frame;
    if (cache[key]) return cache[key];
    let c = frame === 'die' ? rotateBack(render(cls, team, 'hit')) : render(cls, team, frame);
    if (team === 'e') c = flip(c);
    let ax, ay;
    if (frame === 'die') { ax = team === 'e' ? SH - 33 : 33; ay = SW - 7; }
    else { ax = team === 'e' ? SW - AX : AX; ay = AY; }
    const s = { c, ax, ay, w: c.width, h: c.height, white: null };
    cache[key] = s;
    return s;
  }
  function white(s) { return s.white || (s.white = flash(s.c)); }

  window.Sprites = { get, white, SW, SH, OUT, PAL };
})();
