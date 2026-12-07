/* Hold the Rank — level and wave definitions.
   Lanes are numbered from the top (0). Every spawn entry: { t, lane, type }. */
(function () {
  'use strict';
  // S(time, lanes, type, count, gapBetweenRepeats, staggerPerLane)
  function S(t, lanes, type, n, gap, stagger) {
    n = n || 1; gap = gap || 6; stagger = stagger || 0;
    const out = [];
    lanes.forEach((lane, i) => { for (let k = 0; k < n; k++) out.push({ t: t + k * gap + i * stagger, lane, type }); });
    return out;
  }
  const W = (...g) => g.flat().sort((a, b) => a.t - b.t);
  const range = (a, b) => { const r = []; for (let i = a; i <= b; i++) r.push(i); return r; };

  const LEVELS = [
    {
      name: 'First Stand', lanes: 5, cols: 2, cards: ['knight', 'archer'], setup: 12, brk: 5,
      tip: 'Put a Knight at the front of a lane and an Archer behind it. One soldier per tile.',
      waves: [
        W(S(0, [2], 'knight', 2, 11), S(6, [1, 3], 'knight', 1, 0, 2)),
        W(S(0, [0, 4], 'knight', 2, 11, 2), S(8, [1, 3], 'knight', 1, 0, 2), S(22, [2], 'knight'))
      ]
    },
    {
      name: 'Split Pressure', lanes: 6, cols: 3, cards: ['knight', 'archer'], setup: 12, brk: 5,
      tip: 'Enemy archers shoot from range. Knights shrug off arrows, so keep them in front.',
      waves: [
        W(S(0, [0, 1, 2], 'knight', 1, 0, 1.2), S(5, [0, 1, 2], 'archer', 1, 0, 1.2), S(14, [1], 'knight')),
        W(S(0, [3, 4, 5], 'knight', 1, 0, 1.2), S(5, [3, 4, 5], 'archer', 1, 0, 1.2), S(13, [3, 5], 'knight')),
        W(S(0, [0, 1, 2], 'knight', 1, 0, 1.2), S(5, [0, 1, 2], 'archer', 1, 0, 1.2), S(16, [0, 2], 'knight', 1, 0, 2), S(18, [4], 'archer')),
        W(S(0, [3, 4, 5], 'knight', 1, 0, 1.2), S(5, [3, 4, 5], 'archer', 1, 0, 1.2), S(15, [3, 5], 'knight', 1, 0, 3), S(22, [1], 'knight'))
      ]
    },
    {
      name: 'The Spear Line', lanes: 7, toughness: 1.05, cols: 4, cards: ['knight', 'archer', 'spear'], setup: 14, brk: 5,
      tip: 'Spearmen strike two tiles ahead, right past your own Knights.',
      waves: [
        W(S(0, [2, 3, 4], 'knight', 1, 0, 1), S(5, [2, 3, 4], 'spear', 1, 0, 1), S(10, [0, 6], 'knight')),
        W(S(0, [2, 3, 4], 'knight', 2, 8, 0.8), S(4, [2, 3, 4], 'spear', 1, 0, 0.8), S(8, [1, 5], 'archer'),
          S(14, [0, 6], 'knight'), S(17, [2, 4], 'spear')),
        W(S(0, [2, 3, 4], 'knight', 2, 8, 0.6), S(4, [2, 3, 4], 'spear', 2, 9, 0.6), S(7, [2, 3, 4], 'archer', 1, 0, 0.6),
          S(10, [0, 1, 5, 6], 'knight', 1, 0, 1.5), S(20, [0, 6], 'spear'))
      ]
    },
    {
      name: 'Thin Line', lanes: 8, toughness: 1.12, cols: 5, cards: ['knight', 'archer', 'spear'], setup: 14, brk: 5,
      tip: 'Attacks roll across the lanes. Fill gaps fast when a soldier falls.',
      waves: [
        W(...range(0, 7).map(l => S(l * 2.5, [l], 'knight')), ...[1, 3, 5, 7].map(l => S(l * 2.5 + 4, [l], 'archer'))),
        W(S(0, [0, 1], 'knight', 1, 0, 0.6), S(3, [0, 1], 'spear', 1, 0, 0.6),
          S(7, [6, 7], 'knight', 1, 0, 0.6), S(10, [6, 7], 'spear', 1, 0, 0.6),
          S(14, [3, 4], 'knight', 2, 6, 0.6), S(17, [3, 4], 'spear', 1, 0, 0.6),
          S(21, [2, 5], 'archer', 1, 0, 0.6), S(23, [2, 5], 'knight', 1, 0, 0.6)),
        W(...range(0, 7).map(l => S((7 - l) * 2, [l], 'knight')), ...range(0, 7).map(l => S((7 - l) * 2 + 3, [l], 'spear')),
          S(10, [1, 3, 5, 7], 'archer', 1, 0, 1)),
        W(S(0, [0, 1, 2, 3], 'knight', 2, 7, 0.5), S(3, [0, 1, 2, 3], 'spear', 1, 0, 0.5),
          S(14, [4, 5, 6, 7], 'knight', 2, 7, 0.5), S(17, [4, 5, 6, 7], 'spear', 1, 0, 0.5),
          S(24, range(0, 7), 'archer', 1, 0, 0.4))
      ]
    },
    {
      name: 'The Last Rank', lanes: 10, toughness: 1.1, startLanes: 9, cols: 6, cards: ['knight', 'archer', 'spear'], setup: 20, brk: 5,
      openAfterWave: 1, openBreak: 8,
      tip: 'Hold the line. Halfway through, a tenth lane opens below.',
      waves: [
        W(S(0, range(0, 8), 'knight', 1, 0, 0.7), S(7, [1, 3, 5, 7], 'archer', 1, 0, 0.5), S(11, [2, 4, 6], 'spear', 1, 0, 0.5)),
        W(S(0, [0, 1, 2, 3], 'knight', 2, 7, 0.7), S(3, [0, 1, 2, 3], 'spear', 1, 0, 0.7),
          S(12, [5, 6, 7, 8], 'knight', 2, 7, 0.7), S(15, [5, 6, 7, 8], 'spear', 1, 0, 0.7), S(18, [4], 'archer', 2, 5)),
        W(S(0, [9], 'knight', 2, 6), S(2, [6, 7, 8, 9], 'knight', 1, 0, 0.6), S(6, [6, 7, 8, 9], 'spear', 1, 0, 0.6),
          S(11, range(0, 4), 'knight', 1, 0, 0.6), S(15, range(0, 4), 'archer', 1, 0, 0.6), S(18, range(0, 4), 'spear', 1, 0, 0.6)),
        W(S(0, range(0, 9), 'knight', 2, 9), S(3, range(0, 9), 'spear', 2, 10), S(6, range(0, 9), 'archer'), S(20, [3, 4, 5, 6], 'knight'), S(24, [0, 2, 7, 9], 'spear'))
      ]
    }
  ];
  // a brisker march: every wave unfolds faster
  const PACE = 0.72;
  LEVELS.forEach(L => L.waves.forEach(w => w.forEach(e => { e.t = +(e.t * PACE).toFixed(2); })));
  window.LEVELS = LEVELS;
})();
