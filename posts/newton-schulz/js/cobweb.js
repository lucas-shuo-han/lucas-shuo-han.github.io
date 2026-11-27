import { C, p, SQ3, SQ5, fmt, fate, makeCanvas, shell, el, button, slider, frame, drawAxes, plotFn } from './common.js';

const mount = document.getElementById('widget-cobweb');
if (mount) {
  const ui = shell(mount, 'Cobweb explorer: iterate p(x) = 1.5x − 0.5x³');
  const s = { x0: 0.3, shown: 12, timer: null };
  const presets = [['0.1', 0.1], ['0.3', 0.3], ['0.5', 0.5], ['1.3', 1.3], ['1.5', 1.5], ['1.8', 1.8], ['√3', SQ3], ['2.0', 2.0], ['2.2', 2.2], ['√5', SQ5], ['2.3', 2.3], ['3.0', 3.0]];
  for (const [label, v] of presets) button(ui.presets, label, () => { setX(v); });

  const cv = makeCanvas(ui.body, 0.62, draw);
  const controls = el('div', 'widget-controls'); ui.body.appendChild(controls);
  const sx = slider(controls, 'start x₀', 0, 3, 0.001, s.x0, (v) => { s.x0 = v; s.shown = 12; stop(); update(); }, 3);
  const g = el('div', 'control-group'); controls.appendChild(g);
  button(g, 'Step', () => { stop(); s.shown = Math.min(s.shown + 1, 40); update(); });
  button(g, 'Play', play);
  button(g, 'Clear', () => { stop(); s.shown = 0; update(); });
  const readout = el('div', 'widget-readout'); ui.body.appendChild(readout);
  ui.hint.textContent = 'Try it: drag x₀ slowly from 1.5 to 1.8 and watch the first step cross below the axis at √3; then try √5 (a closed square) and nudge right to 2.3 (it explodes). Colour = where the start ends: teal +1, gold −1, red explodes, violet stuck at 0 or on the √5 cycle.';

  function setX(v) { s.x0 = v; sx.set(v); s.shown = 0; play(); }
  function stop() { if (s.timer) clearInterval(s.timer); s.timer = null; }
  function play() { stop(); s.shown = 0; update(); s.timer = setInterval(() => { s.shown++; update(); if (s.shown >= 14) stop(); }, 380); }

  function orbit(n) { const xs = [s.x0]; for (let i = 0; i < n; i++) xs.push(p(xs[xs.length - 1])); return xs; }
  function update() {
    const xs = orbit(Math.max(s.shown, 6));
    const fac = Math.abs((3 - s.x0 * s.x0) / 2);
    readout.textContent = `x: ${xs.slice(0, 9).map((v) => fmt(v)).join(' → ')}${xs.length > 9 ? ' → …' : ''}   ·   first-step size factor |3 − x₀²|/2 = ${fmt(fac)}   ·   ends: ${({ teal: '+1', gold: '−1', red: 'explodes', violet: Math.abs(s.x0 - SQ5) < 1e-9 ? '±√5 cycle' : '0' })[fate(s.x0)]}`;
    cv.redraw();
  }
  function draw(ctx, w, h) {
    const f = frame(w, h, -2.6, 2.6, -2.6, 2.6);
    drawAxes(ctx, f, w, h, {
      xticks: [[-2, '−2'], [-1, '−1'], [1, '1'], [SQ3, '√3'], [2, '2'], [SQ5, '√5']],
      yticks: [[-2, '−2'], [-1, '−1'], [1, '1'], [2, '2']], xlabel: 'x', ylabel: 'p(x)',
    });
    ctx.save(); ctx.beginPath(); ctx.rect(f.pad.l, f.pad.t, w - f.pad.l - f.pad.r, h - f.pad.t - f.pad.b); ctx.clip();
    plotFn(ctx, f, (x) => x, C.muted, 1, [4, 4]);
    plotFn(ctx, f, p, C.white, 2);
    for (const fp of [-1, 0, 1]) { ctx.fillStyle = fp === 0 ? C.violet : C.teal; ctx.beginPath(); ctx.arc(f.sx(fp), f.sy(fp), 4, 0, 7); ctx.fill(); }
    const col = C[fate(s.x0)];
    const xs = orbit(s.shown);
    ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.beginPath();
    ctx.moveTo(f.sx(xs[0]), f.sy(0));
    for (let i = 0; i < xs.length - 1; i++) {
      const a = xs[i], b = xs[i + 1];
      if (Math.abs(a) > 30) break;
      ctx.lineTo(f.sx(a), f.sy(b));   // vertical to curve
      ctx.lineTo(f.sx(b), f.sy(b));   // horizontal to diagonal
    }
    ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(f.sx(s.x0), f.sy(0), 5, 0, 7); ctx.fill();
    ctx.restore();
  }
  update();
}
