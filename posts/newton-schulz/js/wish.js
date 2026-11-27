import { C, fmt, makeCanvas, shell, el, button, slider, checkbox, frame, drawAxes, plotFn } from './common.js';

const mount = document.getElementById('widget-wish');
if (mount) {
  const ui = shell(mount, '“Two wishes” tuner: p(x) = a·x + b·x³');
  const s = { a: 1.0, b: 0.0, lock: false };

  button(ui.presets, 'a = 1, b = 0', () => set(1, 0));
  button(ui.presets, 'a = 1.2, b = −0.2', () => set(1.2, -0.2));
  button(ui.presets, 'Both wishes: a = 1.5, b = −0.5', () => set(1.5, -0.5));

  const cv = makeCanvas(ui.body, 0.5, draw);
  const controls = el('div', 'widget-controls'); ui.body.appendChild(controls);
  const sa = slider(controls, 'a', 0, 2.5, 0.01, s.a, (v) => { s.a = v; if (s.lock) { s.b = 1 - v; sb.set(s.b); } update(); });
  const sb = slider(controls, 'b', -1.5, 0.5, 0.01, s.b, (v) => { s.b = v; if (s.lock) { s.a = 1 - v; sa.set(s.a); } update(); });
  checkbox(controls, 'Lock wish 1: a + b = 1', false, (c) => { s.lock = c; if (c) { s.b = 1 - s.a; sb.set(s.b); } update(); });
  const readout = el('div', 'widget-readout'); ui.body.appendChild(readout);
  ui.hint.textContent = 'Try it: tick “Lock wish 1” so the curve always passes through (1, 1), then slide a. Only at a = 1.5, b = −0.5 does the tangent at 1 go flat (wish 2), and the error from 1.1 collapses instead of shrinking by a fixed factor.';

  function set(a, b) { s.a = a; s.b = b; sa.set(a); sb.set(b); update(); }
  const P = (x) => s.a * x + s.b * x * x * x;

  function errors() {
    const out = []; let x = 1.1;
    for (let i = 0; i <= 4; i++) { out.push(Math.abs(x - 1)); x = P(x); if (!isFinite(x) || Math.abs(x) > 1e6) { out.push(Infinity); break; } }
    return out;
  }
  function update() {
    const p1 = s.a + s.b, d1 = s.a + 3 * s.b;
    const e = errors();
    readout.textContent = `wish 1: p(1) = a + b = ${fmt(p1)}${Math.abs(p1 - 1) < 1e-9 ? ' ✓' : ''} · wish 2: p′(1) = a + 3b = ${fmt(d1)}${Math.abs(d1) < 1e-9 && Math.abs(p1 - 1) < 1e-9 ? ' ✓' : ''} · |x−1| from 1.1: ${e.map((v) => (isFinite(v) ? v.toExponential(1) : '∞')).join(' → ')}`;
    cv.redraw();
  }
  function draw(ctx, w, h) {
    const plotW = w * 0.66;
    const f = frame(plotW, h, 0, 1.8, 0, 1.8);
    drawAxes(ctx, f, plotW, h, { xticks: [[0, '0'], [0.5, '0.5'], [1, '1'], [1.5, '1.5']], yticks: [[0.5, '0.5'], [1, '1'], [1.5, '1.5']], xlabel: 'x' });
    ctx.save(); ctx.beginPath(); ctx.rect(f.pad.l, f.pad.t, plotW - f.pad.l - f.pad.r, h - f.pad.t - f.pad.b); ctx.clip();
    plotFn(ctx, f, (x) => x, C.muted, 1, [4, 4]);
    plotFn(ctx, f, P, C.teal, 2.5);
    // tangent at x = 1
    const y1 = s.a + s.b, d = s.a + 3 * s.b;
    plotFn(ctx, f, (x) => y1 + d * (x - 1), C.gold, 1.5, [6, 4]);
    ctx.fillStyle = C.violet; ctx.beginPath(); ctx.arc(f.sx(1), f.sy(y1), 4.5, 0, 7); ctx.fill();
    ctx.restore();
    ctx.fillStyle = C.text; ctx.font = '11px Inter, sans-serif';
    ctx.fillText('teal: p(x)   dashed gold: tangent at x = 1   grey: y = x', f.pad.l + 6, f.pad.t + 4);
    // bar chart of errors
    const e = errors(), x0 = plotW + 16, bw = (w - x0 - 16) / 5, base = h - 28, top = 30;
    ctx.fillStyle = C.text; ctx.fillText('|xₖ − 1| from x₀ = 1.1 (log scale)', x0, 16);
    const lg = (v) => Math.max(0, Math.min(1, (Math.log10(Math.max(v, 1e-12)) + 12) / 12));
    for (let i = 0; i < 5; i++) {
      const v = e[i] ?? Infinity, frac = isFinite(v) ? lg(v) : 1;
      const H = (base - top) * frac;
      ctx.fillStyle = isFinite(v) ? C.teal : C.red;
      ctx.fillRect(x0 + i * bw + 4, base - H, bw - 8, H);
      ctx.fillStyle = C.muted; ctx.textAlign = 'center'; ctx.fillText('k=' + i, x0 + i * bw + bw / 2, base + 6); ctx.textAlign = 'left';
    }
  }
  update();
}
