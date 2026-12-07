/* Hold the Rank — synthesized sound effects (Web Audio, no audio files). */
(function () {
  'use strict';
  let ctx = null, master = null, muted = false;
  const last = {};
  try { muted = localStorage.getItem('htr-muted') === '1'; } catch (e) {}

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.55; master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  // unlock audio on the first user gesture
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, ensure, { once: false, passive: true }));

  let noiseBuf = null;
  function noise() {
    if (noiseBuf) return noiseBuf;
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }
  function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
  function tone(type, f0, f1, t, a, dec, vol, dest) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + a + dec);
    env(g, t, a, vol, dec); o.connect(g); g.connect(dest || master); o.start(t); o.stop(t + a + dec + 0.05);
  }
  function hiss(t, dec, vol, ftype, f0, f1, q) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise(); f.type = ftype; f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dec); f.Q.value = q || 1;
    env(g, t, 0.004, vol, dec); s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dec + 0.05);
  }

  const SFX = {
    clang() { const t = ctx.currentTime; const b = 900 + Math.random() * 500; [1, 2.76, 5.4].forEach((m, i) => tone('triangle', b * m, null, t, 0.002, 0.18 - i * 0.04, 0.14 / (i + 1))); hiss(t, 0.06, 0.25, 'highpass', 3000); },
    thud() { const t = ctx.currentTime; tone('sine', 140, 60, t, 0.004, 0.12, 0.35); hiss(t, 0.05, 0.15, 'lowpass', 900); },
    bow() { const t = ctx.currentTime; tone('triangle', 520 + Math.random() * 80, 180, t, 0.002, 0.12, 0.16); hiss(t, 0.08, 0.12, 'bandpass', 2500, 900, 2); },
    arrowHit() { const t = ctx.currentTime; tone('square', 220, 90, t, 0.001, 0.05, 0.08); hiss(t, 0.04, 0.12, 'bandpass', 1500, null, 3); },
    thrust() { const t = ctx.currentTime; hiss(t, 0.14, 0.22, 'bandpass', 600, 2400, 1.5); tone('sine', 180, 110, t + 0.08, 0.003, 0.08, 0.18); },
    place() { const t = ctx.currentTime; tone('sine', 110, 55, t, 0.003, 0.16, 0.45); hiss(t, 0.1, 0.18, 'lowpass', 700); tone('triangle', 392, null, t + 0.03, 0.005, 0.12, 0.08); tone('triangle', 587, null, t + 0.07, 0.005, 0.14, 0.07); },
    coin() { const t = ctx.currentTime; tone('square', 988, null, t, 0.002, 0.06, 0.05); tone('square', 1319, null, t + 0.06, 0.002, 0.12, 0.05); },
    select() { const t = ctx.currentTime; tone('triangle', 660, 880, t, 0.003, 0.07, 0.09); },
    deny() { const t = ctx.currentTime; tone('square', 160, 120, t, 0.003, 0.14, 0.08); },
    foeDie() { const t = ctx.currentTime; tone('sawtooth', 200, 70, t, 0.004, 0.22, 0.09); hiss(t, 0.18, 0.12, 'lowpass', 1200, 300); },
    allyDie() { const t = ctx.currentTime; tone('triangle', 440, 330, t, 0.004, 0.15, 0.1); tone('triangle', 330, 220, t + 0.12, 0.004, 0.22, 0.1); },
    wall() { const t = ctx.currentTime; tone('sine', 70, 35, t, 0.005, 0.45, 0.6); hiss(t, 0.35, 0.3, 'lowpass', 500, 120); },
    horn() { const t = ctx.currentTime; [0, 0.32].forEach((d, i) => { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(i ? 220 : 165, t + d); o.frequency.linearRampToValueAtTime(i ? 233 : 175, t + d + 0.08); f.type = 'lowpass'; f.frequency.value = 900; env(g, t + d, 0.06, 0.16, i ? 0.7 : 0.28); o.connect(f); f.connect(g); g.connect(master); o.start(t + d); o.stop(t + d + 1); }); },
    open() { const t = ctx.currentTime; [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, null, t + i * 0.08, 0.005, 0.35, 0.08)); },
    win() { const t = ctx.currentTime; [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone('square', f, null, t + i * 0.11, 0.005, i === 6 ? 0.6 : 0.12, 0.06)); },
    lose() { const t = ctx.currentTime; [392, 370, 311, 262].forEach((f, i) => tone('triangle', f, f * 0.98, t + i * 0.22, 0.01, 0.3, 0.12)); tone('sine', 65, 40, t + 0.9, 0.01, 0.9, 0.35); },
    click() { const t = ctx.currentTime; tone('square', 520, 380, t, 0.001, 0.04, 0.05); }
  };
  // minimum gap between repeats of the same sound (busy battles stay pleasant)
  const GAP = { clang: 0.07, thud: 0.07, bow: 0.06, arrowHit: 0.06, thrust: 0.08, coin: 0.12, foeDie: 0.08, allyDie: 0.15 };

  function play(name) {
    if (muted || !SFX[name]) return;
    if (!ensure() || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (GAP[name] && last[name] && now - last[name] < GAP[name]) return;
    last[name] = now;
    try { SFX[name](); } catch (e) {}
  }
  function setMuted(v) {
    muted = v;
    try { localStorage.setItem('htr-muted', v ? '1' : '0'); } catch (e) {}
    if (master) master.gain.value = v ? 0 : 0.55;
  }
  window.Sfx = { play, setMuted, get muted() { return muted; } };
})();
