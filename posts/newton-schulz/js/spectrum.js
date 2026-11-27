import { C, p, SQ3, SQ5, fmt, fate, makeCanvas, shell, el, button, slider, checkbox } from './common.js';

const mount = document.getElementById('widget-matrix');
if (mount) {
  const ui = shell(mount, 'Many singular values at once: raw vs. Frobenius-normalized');
  const s = { base: [2.9, 1.8, 0.4, 0.3], zero: false, norm: false, k: 0, timer: null };

  const rawBtn = button(ui.presets, 'Iterate raw W', () => setNorm(false), 'btn-gold active');
  const normBtn = button(ui.presets, 'Divide by ‖W‖_F first', () => setNorm(true));
  button(ui.presets, 'Example 2.9, 1.8, 0.4, 0.3', () => { s.base = [2.9, 1.8, 0.4, 0.3]; reset(); });
  button(ui.presets, 'Random', () => { s.base = Array.from({ length: 5 }, () => +(Math.random() * 3.2 + 0.05).toFixed(2)).sort((a, b) => b - a); reset(); });
  function setNorm(v) { s.norm = v; rawBtn.classList.toggle('active', !v); normBtn.classList.toggle('active', v); reset(); }

  const cv = makeCanvas(ui.body, 0.36, draw);
  const controls = el('div', 'widget-controls'); ui.body.appendChild(controls);
  const sk = slider(controls, 'steps k', 0, 10, 1, 0, (v) => { s.k = v; update(); }, 0);
  const g = el('div', 'control-group'); controls.appendChild(g);
  button(g, 'Play', play);
  checkbox(controls, 'Include an exact zero singular value', false, (c) => { s.zero = c; reset(); });
  const readout = el('div', 'widget-readout'); ui.body.appendChild(readout);
  ui.hint.textContent = 'Try it: play the raw iteration: 2.9 (beyond √5) explodes and 1.8 (in the first gold stripe) ends at −1, a reversed direction. Switch to “Divide by ‖W‖_F first”: every value starts in (0, 1] and climbs to +1; an exact zero stays at 0.';

  function reset() { stop(); s.k = 0; sk.set(0); update(); }
  function stop() { if (s.timer) clearInterval(s.timer); s.timer = null; }
  function play() { stop(); s.k = 0; update(); s.timer = setInterval(() => { s.k++; sk.set(s.k); update(); if (s.k >= 10) stop(); }, 500); }
  function sigmas() { return s.zero ? [...s.base, 0] : [...s.base]; }
  const frob = () => Math.sqrt(sigmas().reduce((t, x) => t + x * x, 0));
  function at(k) {
    const F = frob(); let v = sigmas().map((x) => (s.norm ? x / F : x));
    for (let i = 0; i < k; i++) v = v.map((x) => (Math.abs(x) > 1e6 ? x : p(x)));
    return v;
  }
  function update() {
    const v = at(s.k);
    readout.textContent = `σ = [${sigmas().join(', ')}] · σ_max = ${Math.max(...sigmas()).toFixed(2)} · ‖W‖_F = √Σσ² = ${frob().toFixed(3)} · step ${s.k}: [${v.map((x) => (Math.abs(x) > 1e4 ? (x > 0 ? '+∞' : '−∞') : fmt(x, 3))).join(', ')}]`;
    cv.redraw();
  }
  function draw(ctx, w, h) {
    const L = -3.2, R = 3.2, pad = 24, X = (x) => pad + ((x - L) / (R - L)) * (w - 2 * pad);
    const bandTop = h * 0.5, bandH = 14;
    // fate background along the line (start value → colour)
    for (let px = pad; px < w - pad; px++) {
      const x = L + ((px - pad) / (w - 2 * pad)) * (R - L);
      ctx.fillStyle = C[fate(x)]; ctx.globalAlpha = 0.55; ctx.fillRect(px, bandTop, 1.2, bandH);
    }
    ctx.globalAlpha = 1;
    ctx.font = '10px "JetBrains Mono", monospace'; ctx.fillStyle = C.text; ctx.textAlign = 'center';
    for (const [x, l] of [[-SQ5, '−√5'], [-SQ3, '−√3'], [-1, '−1'], [0, '0'], [1, '1'], [SQ3, '√3'], [SQ5, '√5'], [3, '3']]) {
      ctx.strokeStyle = C.axis; ctx.beginPath(); ctx.moveTo(X(x), bandTop + bandH); ctx.lineTo(X(x), bandTop + bandH + 4); ctx.stroke();
      ctx.fillText(l, X(x), bandTop + bandH + 6);
    }
    ctx.textAlign = 'left'; ctx.fillStyle = C.muted;
    ctx.fillText('background: where a value starting here ends (teal +1, gold −1, red explodes)', pad, h - 12);
    // σ_max vs ‖W‖_F ruler
    const F = frob(), M = Math.max(...sigmas());
    const ruler = (x, label, c, y) => { if (x > R) return; ctx.strokeStyle = c; ctx.beginPath(); ctx.moveTo(X(x), y); ctx.lineTo(X(x), y + 10); ctx.stroke(); ctx.fillStyle = c; ctx.fillText(label, X(x) + 4, y + 2); };
    if (!s.norm) { ruler(M, 'σ_max', C.white, 14); ruler(F, '‖W‖_F', C.violet, 30); }
    // dots
    const v = at(s.k);
    v.forEach((x, i) => {
      const exploded = Math.abs(x) > R, col = exploded ? C.red : Math.abs(x) < 1e-12 ? C.violet : x < 0 ? C.gold : C.teal;
      const xx = Math.max(L + 0.05, Math.min(R - 0.05, x)), y = bandTop - 12 - (i % 3) * 9;
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(X(xx), y, 5, 0, 7); ctx.fill();
      if (exploded) { ctx.fillText(x > 0 ? '→ ∞' : '∞ ←', X(xx) + (x > 0 ? -34 : 8), y - 10); }
    });
  }
  update();
}
