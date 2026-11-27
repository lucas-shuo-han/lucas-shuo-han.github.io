// Shared helpers for the Newton–Schulz widgets.
export const C = {
  bg: '#111111', grid: 'rgba(255,255,255,0.06)', axis: '#4b5563', text: '#9ca3af',
  heading: '#e5e7eb', muted: '#6b7280',
  teal: '#2dd4bf', gold: '#fbbf24', red: '#f87171', violet: '#a78bfa', white: '#e5e7eb',
};
export const SQ3 = Math.sqrt(3), SQ5 = Math.sqrt(5);
export const p = (x) => 1.5 * x - 0.5 * x * x * x;
export const fmt = (x, d = 3) => (Math.abs(x) > 1e4 ? x.toExponential(2) : x.toFixed(d));

// Where does x0 end up? 'teal' (+1), 'gold' (−1), 'red' (explodes), 'violet' (0 or the √5 cycle).
export function fate(x0) {
  if (Math.abs(Math.abs(x0) - SQ5) < 1e-12) return 'violet';
  let x = x0;
  for (let i = 0; i < 400; i++) {
    if (Math.abs(x) > 50) return 'red';
    if (Math.abs(x - 1) < 1e-10) return 'teal';
    if (Math.abs(x + 1) < 1e-10) return 'gold';
    x = p(x);
  }
  if (Math.abs(x) < 1e-6) return 'violet';
  return x > 0 ? 'teal' : 'gold';
}

// Number of sign flips before |x| drops inside √3 (Infinity if it never does).
export function flips(x0) {
  let x = x0, n = 0;
  for (let i = 0; i < 200; i++) {
    if (Math.abs(x) <= SQ3) return n;
    if (Math.abs(x) > 50) return Infinity;
    x = p(x); n++;
  }
  return Infinity;
}

// Stripe edges b1, b2, ... : |p(b_n)| = b_{n-1}, b_0 = √3, b_n in (√3, √5).
export function edges(n) {
  const out = []; let prev = SQ3;
  for (let k = 0; k < n; k++) {
    let lo = SQ3, hi = SQ5;
    for (let i = 0; i < 200; i++) {
      const m = (lo + hi) / 2;
      if (Math.abs(p(m)) < prev) lo = m; else hi = m;
    }
    prev = (lo + hi) / 2; out.push(prev);
  }
  return out;
}

// Retina-aware canvas that redraws on resize. draw(ctx, w, h) gets CSS-pixel sizes.
export function makeCanvas(parent, aspect, draw) {
  const wrap = document.createElement('div');
  wrap.className = 'widget-canvas-wrap';
  const cv = document.createElement('canvas');
  wrap.appendChild(cv); parent.appendChild(wrap);
  const ctx = cv.getContext('2d');
  const state = { w: 0, h: 0 };
  function redraw() {
    const w = wrap.clientWidth || 600, h = Math.round(w * aspect);
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      cv.style.height = h + 'px';
    }
    state.w = w; state.h = h;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h);
    draw(ctx, w, h);
  }
  new ResizeObserver(redraw).observe(wrap);
  return { canvas: cv, wrap, redraw, state };
}

// Linear map helper for plots: data box [x0,x1]×[y0,y1] into pixel box with padding.
export function frame(w, h, x0, x1, y0, y1, pad = { l: 36, r: 14, t: 14, b: 28 }) {
  const sx = (x) => pad.l + ((x - x0) / (x1 - x0)) * (w - pad.l - pad.r);
  const sy = (y) => h - pad.b - ((y - y0) / (y1 - y0)) * (h - pad.t - pad.b);
  const ix = (px) => x0 + ((px - pad.l) / (w - pad.l - pad.r)) * (x1 - x0);
  return { sx, sy, ix, pad, x0, x1, y0, y1 };
}

export function drawAxes(ctx, f, w, h, { xticks = [], yticks = [], xlabel = '', ylabel = '' } = {}) {
  ctx.lineWidth = 1; ctx.font = '11px "JetBrains Mono", monospace'; ctx.fillStyle = C.text;
  ctx.strokeStyle = C.grid;
  for (const t of xticks) { const X = f.sx(t[0]); ctx.beginPath(); ctx.moveTo(X, f.pad.t); ctx.lineTo(X, h - f.pad.b); ctx.stroke(); }
  for (const t of yticks) { const Y = f.sy(t[0]); ctx.beginPath(); ctx.moveTo(f.pad.l, Y); ctx.lineTo(w - f.pad.r, Y); ctx.stroke(); }
  ctx.strokeStyle = C.axis;
  if (f.y0 <= 0 && f.y1 >= 0) { ctx.beginPath(); ctx.moveTo(f.pad.l, f.sy(0)); ctx.lineTo(w - f.pad.r, f.sy(0)); ctx.stroke(); }
  if (f.x0 <= 0 && f.x1 >= 0) { ctx.beginPath(); ctx.moveTo(f.sx(0), f.pad.t); ctx.lineTo(f.sx(0), h - f.pad.b); ctx.stroke(); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (const t of xticks) ctx.fillText(t[1], f.sx(t[0]), h - f.pad.b + 6);
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (const t of yticks) ctx.fillText(t[1], f.pad.l - 6, f.sy(t[0]));
  ctx.fillStyle = C.muted; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
  if (xlabel) ctx.fillText(xlabel, w - f.pad.r, h - f.pad.b - 4);
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  if (ylabel) ctx.fillText(ylabel, f.pad.l + 6, f.pad.t + 2);
}

export function plotFn(ctx, f, fn, color, width = 2, dash = []) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash);
  ctx.beginPath(); const n = 400; let started = false;
  for (let i = 0; i <= n; i++) {
    const x = f.x0 + ((f.x1 - f.x0) * i) / n, y = fn(x);
    const Y = f.sy(Math.max(f.y0 - 10, Math.min(f.y1 + 10, y)));
    if (!started) { ctx.moveTo(f.sx(x), Y); started = true; } else ctx.lineTo(f.sx(x), Y);
  }
  ctx.stroke(); ctx.restore();
}

// Build the standard widget shell inside a mount element.
export function shell(mount, title) {
  mount.innerHTML = '';
  const head = el('div', 'widget-header');
  const t = el('div', 'widget-title'); t.textContent = title; head.appendChild(t);
  const presets = el('div', 'widget-presets'); head.appendChild(presets);
  const body = el('div', 'widget-body');
  const hint = el('div', 'widget-hint');
  mount.append(head, body, hint);
  return { head, presets, body, hint };
}
export function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
export function button(parent, label, onClick, cls = '') { const b = el('button', 'widget-btn ' + cls, label); b.type = 'button'; b.addEventListener('click', onClick); parent.appendChild(b); return b; }
export function slider(parent, label, min, max, step, value, onInput, digits = 2) {
  const g = el('label', 'control-group'); g.append(el('span', null, label));
  const r = document.createElement('input'); r.type = 'range'; r.min = min; r.max = max; r.step = step; r.value = value;
  const v = el('span', 'control-value', Number(value).toFixed(digits));
  r.addEventListener('input', () => { v.textContent = Number(r.value).toFixed(digits); onInput(Number(r.value)); });
  g.append(r, v); parent.appendChild(g);
  return { input: r, set(x) { r.value = x; v.textContent = Number(x).toFixed(digits); } };
}
export function checkbox(parent, label, checked, onChange) {
  const g = el('label', 'control-group'); const c = document.createElement('input'); c.type = 'checkbox'; c.checked = checked;
  c.addEventListener('change', () => onChange(c.checked)); g.append(c, el('span', null, label)); parent.appendChild(g); return c;
}
