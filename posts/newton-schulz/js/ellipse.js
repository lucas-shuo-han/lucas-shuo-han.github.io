import { C, p, fmt, makeCanvas, shell, el, button, slider } from './common.js';

const mount = document.getElementById('widget-ellipse');
if (mount) {
  const ui = shell(mount, 'SVD ellipse: global rescale vs. Newton–Schulz');
  const s = { s1: 1.3, s2: 0.5, theta: 0.5, mode: 'ns', k: 0 };

  const modeNS = button(ui.presets, 'Newton–Schulz', () => setMode('ns'), 'active');
  const modeXav = button(ui.presets, 'Global rescale only', () => setMode('global'), 'btn-gold');
  function setMode(m) { s.mode = m; s.k = 0; modeNS.classList.toggle('active', m === 'ns'); modeXav.classList.toggle('active', m === 'global'); update(); }

  const cv = makeCanvas(ui.body, 0.56, draw);
  const controls = el('div', 'widget-controls'); ui.body.appendChild(controls);
  const sl1 = slider(controls, 'σ₁', 0.1, 2.5, 0.01, s.s1, (v) => { s.s1 = v; s.k = 0; update(); });
  const sl2 = slider(controls, 'σ₂', 0.1, 2.5, 0.01, s.s2, (v) => { s.s2 = v; s.k = 0; update(); });
  slider(controls, 'rotation', 0, 3.14, 0.01, s.theta, (v) => { s.theta = v; update(); });
  const stepBtns = el('div', 'control-group'); controls.appendChild(stepBtns);
  button(stepBtns, '+1 step', () => { s.k = Math.min(s.k + 1, 8); update(); });
  button(stepBtns, 'Reset', () => { s.k = 0; update(); });
  const readout = el('div', 'widget-readout'); ui.body.appendChild(readout);
  ui.hint.textContent = 'Try it: press “+1 step” a few times in each mode. A global rescale keeps the ellipse’s shape; Newton–Schulz pulls each half-axis to 1 on its own. Then drag σ₁ past 1.73 (√3) or 2.24 (√5) and step again: Part 2 explains what happens.';

  function current() {
    if (s.mode === 'global') {
      const rms = Math.sqrt((s.s1 * s.s1 + s.s2 * s.s2) / 2);
      return s.k === 0 ? [s.s1, s.s2] : [s.s1 / rms, s.s2 / rms];
    }
    let a = s.s1, b = s.s2;
    for (let i = 0; i < s.k; i++) { a = p(a); b = p(b); }
    return [a, b];
  }
  function update() {
    const [a, b] = current();
    const tag = (x) => (Math.abs(x) > 4 ? ' (exploding)' : x < 0 ? ' (sign flipped)' : '');
    readout.textContent = `step ${s.k} · ${s.mode === 'ns' ? 'σ ← p(σ) = 1.5σ − 0.5σ³' : 'divide by RMS of σ (one global number)'} · σ₁ = ${fmt(a)}${tag(a)} · σ₂ = ${fmt(b)}${tag(b)}`;
    cv.redraw();
  }
  function draw(ctx, w, h) {
    const [a, b] = current();
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 5.6;
    ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
    for (let g = -3; g <= 3; g++) {
      ctx.beginPath(); ctx.moveTo(cx + g * R, 0); ctx.lineTo(cx + g * R, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, cy + g * R); ctx.lineTo(w, cy + g * R); ctx.stroke();
    }
    // unit circle (target)
    ctx.setLineDash([5, 5]); ctx.strokeStyle = C.muted; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke(); ctx.setLineDash([]);
    // ellipse = U diag(a,b) Vᵀ applied to the unit circle; U = rot(θ + 0.7), V = rot(θ)
    const phi = s.theta + 0.7, cl = (x) => Math.max(-2.8, Math.min(2.8, x));
    const A = cl(a), B = cl(b);
    const big = Math.abs(a) > 4 || Math.abs(b) > 4, flipped = a < 0 || b < 0;
    const col = big ? C.red : flipped ? C.gold : C.teal;
    ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.beginPath();
    for (let i = 0; i <= 200; i++) {
      const t = (2 * Math.PI * i) / 200;
      const u = A * Math.cos(t), v = B * Math.sin(t);
      const x = Math.cos(phi) * u - Math.sin(phi) * v, y = Math.sin(phi) * u + Math.cos(phi) * v;
      i ? ctx.lineTo(cx + x * R, cy - y * R) : ctx.moveTo(cx + x * R, cy - y * R);
    }
    ctx.stroke();
    // half-axes
    const axis = (len, ang, c, label) => {
      ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.lineTo(cx + len * R * Math.cos(ang), cy - len * R * Math.sin(ang)); ctx.stroke();
      ctx.fillStyle = c; ctx.font = '12px "JetBrains Mono", monospace';
      ctx.fillText(label, cx + len * R * Math.cos(ang) + 6, cy - len * R * Math.sin(ang) - 6);
    };
    axis(A, phi, C.white, 'σ₁');
    axis(B, phi + Math.PI / 2, C.white, 'σ₂');
    ctx.fillStyle = C.muted; ctx.font = '11px Inter, sans-serif';
    ctx.fillText('dashed: unit circle (orthogonal target)', 12, h - 12);
  }
  update();
}
