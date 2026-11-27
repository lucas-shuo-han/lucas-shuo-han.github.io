import { C, p, SQ3, SQ5, fmt, fate, flips, edges, makeCanvas, shell, el, button, slider, checkbox, frame, drawAxes, plotFn } from './common.js';

const mount = document.getElementById('widget-gap');
if (mount) {
  const ui = shell(mount, 'Inside the gap: stripe microscope + folded cobweb');
  const B = edges(10);
  const s = { x0: 2.2, zoom: 1, fold: 0, foldTarget: 0, stair: false };
  const presets = [['2.0', 2.0], ['b₁ ≈ 2.148', B[0]], ['2.2', 2.2], ['b₂ ≈ 2.221', B[1]], ['2.23', 2.23]];
  for (const [l, v] of presets) button(ui.presets, l, () => { s.x0 = v; update(); });

  ui.body.appendChild(el('div', 'control-group', 'Every start in [0, 2.4], coloured by where it ends (click to pick a start):'));
  const band = makeCanvas(ui.body, 0.12, drawBand);
  band.canvas.style.cursor = 'crosshair';
  band.canvas.addEventListener('click', (ev) => {
    const r = band.canvas.getBoundingClientRect(); const [L, R] = view();
    s.x0 = L + ((ev.clientX - r.left) / r.width) * (R - L); update();
  });
  const c1 = el('div', 'widget-controls'); ui.body.appendChild(c1);
  slider(c1, 'zoom toward √5 (log)', 0, 3, 0.01, 0, (v) => { s.zoom = Math.pow(10, v); band.redraw(); zoomLabel.textContent = s.zoom.toFixed(s.zoom < 10 ? 1 : 0) + '×'; }, 2);
  const zoomLabel = el('span', 'control-value', '1.0×'); c1.appendChild(zoomLabel);

  const cob = makeCanvas(ui.body, 0.58, drawCob);
  const c2 = el('div', 'widget-controls'); ui.body.appendChild(c2);
  const foldBtn = button(c2, 'Fold the negative half up (show |p(x)|)', () => { s.foldTarget = s.foldTarget ? 0 : 1; foldBtn.classList.toggle('btn-violet', true); foldBtn.classList.toggle('active', !!s.foldTarget); animate(); });
  checkbox(c2, 'Show edge staircase b₁, b₂, b₃, …', false, (c) => { s.stair = c; cob.redraw(); });
  const readout = el('div', 'widget-readout'); ui.body.appendChild(readout);
  ui.hint.textContent = 'Try it: zoom the band toward √5 and count the alternating gold/teal stripes; each is about 1/6 the width of the one before. Then fold the curve: the jumpy signed path becomes a clean staircase of sizes, and you only need to count flips.';

  function view() { return [SQ5 - SQ5 / s.zoom, SQ5 + (2.4 - SQ5) / s.zoom]; }
  function animate() {
    const step = () => {
      const d = s.foldTarget - s.fold; if (Math.abs(d) < 0.02) { s.fold = s.foldTarget; cob.redraw(); return; }
      s.fold += Math.sign(d) * 0.06; cob.redraw(); setTimeout(step, 16);
    };
    setTimeout(step, 16);
  }
  function update() {
    const n = flips(s.x0), f = fate(s.x0);
    const xs = [s.x0]; for (let i = 0; i < 6; i++) xs.push(p(xs[i]));
    const end = { teal: '+1', gold: '−1', red: 'explodes', violet: '0 (an edge) or the ±√5 cycle' }[f];
    readout.textContent = `x₀ = ${s.x0.toFixed(5)} · path ${xs.slice(0, 5).map((v) => fmt(v, 3)).join(' → ')} · flips before |x| < √3: ${isFinite(n) ? n : '∞'} (${isFinite(n) ? (n % 2 ? 'odd' : 'even') : '—'}) · ends at ${end} · edges b₁…b₄ = ${B.slice(0, 4).map((b) => b.toFixed(4)).join(', ')}`;
    band.redraw(); cob.redraw();
  }

  function drawBand(ctx, w, h) {
    const [L, R] = view(), padL = 8, padR = 8, top = 6, bot = h - 18;
    const W = w - padL - padR;
    for (let i = 0; i < W; i++) {
      const x = L + ((i + 0.5) / W) * (R - L);
      ctx.fillStyle = C[fate(x)]; ctx.fillRect(padL + i, top, 1.2, bot - top);
    }
    const X = (x) => padL + ((x - L) / (R - L)) * W;
    ctx.font = '10px "JetBrains Mono", monospace'; ctx.textAlign = 'center'; ctx.fillStyle = C.text;
    const marks = [[SQ3, '√3'], [SQ5, '√5'], ...B.slice(0, 6).map((b, i) => [b, 'b' + (i + 1)])];
    let lastX = -99;
    for (const [x, lab] of marks.sort((a, b) => a[0] - b[0])) {
      if (x < L || x > R) continue;
      const px = X(x); ctx.strokeStyle = C.violet; ctx.beginPath(); ctx.moveTo(px, top); ctx.lineTo(px, bot + 3); ctx.stroke();
      if (px - lastX > 22) { ctx.fillText(lab, px, bot + 5); lastX = px; }
    }
    if (s.x0 >= L && s.x0 <= R) { ctx.fillStyle = C.white; ctx.beginPath(); ctx.moveTo(X(s.x0), top + 2); ctx.lineTo(X(s.x0) - 5, top - 4); ctx.lineTo(X(s.x0) + 5, top - 4); ctx.fill(); ctx.fillRect(X(s.x0) - 0.75, top, 1.5, bot - top); }
  }

  function drawCob(ctx, w, h) {
    const t = s.fold;
    const f = frame(w, h, -2.45 * (1 - t) + 0 * t, 2.45, -2.45 * (1 - t) - 0.15 * t, 2.45);
    drawAxes(ctx, f, w, h, {
      xticks: [[-2, '−2'], [-1, '−1'], [1, '1'], [SQ3, '√3'], [SQ5, '√5']].filter((k) => k[0] >= f.x0),
      yticks: [[-2, '−2'], [-1, '−1'], [1, '1'], [SQ3, '√3'], [2, '2']].filter((k) => k[0] >= f.y0),
      xlabel: t > 0.5 ? 'size |x|' : 'x', ylabel: t > 0.5 ? '|p(x)|' : 'p(x)',
    });
    ctx.save(); ctx.beginPath(); ctx.rect(f.pad.l, f.pad.t, w - f.pad.l - f.pad.r, h - f.pad.t - f.pad.b); ctx.clip();
    plotFn(ctx, f, (x) => x, C.muted, 1, [4, 4]);
    plotFn(ctx, f, (x) => (1 - t) * p(x) + t * Math.abs(p(x)), C.white, 2);
    // √3 level line
    ctx.setLineDash([3, 4]); ctx.strokeStyle = C.violet; ctx.beginPath(); ctx.moveTo(f.sx(f.x0), f.sy(SQ3)); ctx.lineTo(f.sx(f.x1), f.sy(SQ3)); ctx.stroke(); ctx.setLineDash([]);
    // trajectory: signed when unfolded, sizes when folded
    const col = C[fate(s.x0)];
    const xs = [s.x0]; for (let i = 0; i < 12; i++) xs.push(p(xs[i]));
    const vals = xs.map((v) => (t > 0.5 ? Math.abs(v) : v));
    ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(f.sx(vals[0]), f.sy(0));
    for (let i = 0; i < vals.length - 1; i++) { ctx.lineTo(f.sx(vals[i]), f.sy(vals[i + 1])); ctx.lineTo(f.sx(vals[i + 1]), f.sy(vals[i + 1])); }
    ctx.stroke();
    if (s.stair && t > 0.5) {
      ctx.strokeStyle = C.violet; ctx.lineWidth = 1.5; ctx.beginPath();
      let prev = SQ3; ctx.moveTo(f.sx(SQ3), f.sy(SQ3));
      for (const b of B.slice(0, 8)) { ctx.lineTo(f.sx(b), f.sy(prev)); ctx.lineTo(f.sx(b), f.sy(b)); prev = b; }
      ctx.stroke();
      ctx.fillStyle = C.violet; for (const b of B.slice(0, 3)) { ctx.beginPath(); ctx.arc(f.sx(b), f.sy(f.y0 > -0.5 ? 0 : 0), 3, 0, 7); ctx.fill(); }
    }
    ctx.restore();
    const n = flips(s.x0);
    ctx.fillStyle = col; ctx.font = '12px "JetBrains Mono", monospace';
    ctx.textAlign = 'right'; ctx.fillText(`flips: ${isFinite(n) ? n : '∞'} → ${isFinite(n) ? (n % 2 ? 'odd, ends at −1' : 'even, ends at +1') : 'never gets inside √3'}`, w - f.pad.r - 8, f.pad.t + 16); ctx.textAlign = 'left';
  }
  update();
}
