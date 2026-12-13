/* CS70 Final Review — app shell (agent integration code).
   Content, planner logic, diagnostic, UI wording: authored by Chat (see Developer Mode → Specs). */
async function BOOT() {
"use strict";
const D = window.DATA, P = window.Planner, EV = window.Evidence;
const MOD = Object.fromEntries(D.modules.map(m => [m.module_id, m]));
const TOPIC = Object.fromEntries(D.dag.topics.map(t => [t.id, t.title]));
const REG = P.parseRegistry(D.specs.module_brief);
const MISSING_EST = P.attachEstimates(REG, D.modules);
if (MISSING_EST.length) console.error("EVAL TIME-06: modules without student_estimated_minutes", MISSING_EST);
const KEY = "cs70-final-review-v1";
const $ = s => document.querySelector(s);
const app = $("#app");
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hasContent = m => m && m.validation_status !== "missing" && !!m.core_content;

/* ---------------- state ---------------- */
const fresh = () => ({ v: 1, onboarded: false, passedTopics: [], synthesisPassed: 0, hoursAvailable: 6, diagnosticChoices: {}, preferences: {},
  completedModules: [], completedExtensions: [], skippedModules: [], spentMin: 0, explorationMode: false, openedAt: {}, history: [], lastCongrats: -1 });
let S; try { S = JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch (e) { S = fresh(); }
S.preferences = {}; // warm-up choices never change the plan (EVAL-001 Diagnostic Contract)
if (!S || S.v !== 1) S = fresh();
// Shell v2 (CD 2026-12-10): students pick topics to study + a synthesis goal; old plans migrate without loss.
if (S.onboarded && !Array.isArray(S.studyTopics)) { S.studyTopics = D.dag.topics.map(t => t.id).filter(t => !S.passedTopics.includes(t)); S.synthesisGoal = Math.max(0, 4 - (S.synthesisPassed || 0)); }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };

function prefsFrom(choices) {
  const w = {}; (D.diagnostic.pairs || []).forEach(p => { const c = choices[p.id]; if (c && p[c]) Object.entries(p[c].weights).forEach(([k, v]) => w[k] = (w[k] || 0) + v); });
  return w;
}
/* Modules whose content is not yet produced are skipped by the planner (never shown as finished work). */
function plannerState() {
  const missing = D.modules.filter(m => !hasContent(m)).map(m => m.module_id);
  // The planner's L1 phase does not consult skippedModules, so a topic whose L1 is not yet written is
  // withheld from planning (planning-only view; the student's real passedTopics are untouched).
  const unwrittenL1 = D.dag.topics.map(t => t.id).filter(t => !hasContent(MOD[`quiz_${t}_l1`]));
  return { ...S, studyTopics: (S.studyTopics || []).filter(t => !unwrittenL1.includes(t)), skippedModules: [...new Set([...(S.skippedModules || []), ...missing])] };
}
const currentPlan = () => P.plan(plannerState(), REG);
const nextId = () => {
  const st = plannerState(), id = P.next(st, REG);
  if (!id || hasContent(MOD[id])) return id;
  const pl = P.plan(st, REG);   // safety: never route a student to an unwritten module
  return pl.core.find(x => hasContent(MOD[x]) && !st.completedModules.includes(x)) ||
         (st.explorationMode ? pl.optional.find(x => hasContent(MOD[x]) && !st.completedModules.includes(x)) : null) || null;
};

/* ---------------- helpers ---------------- */
function typeset(el) { if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([el]).catch(() => {}); else setTimeout(() => typeset(el), 400); }
function runWidgets(el) {
  el.querySelectorAll(".widget script").forEach(old => {
    const s = document.createElement("script");
    [...old.attributes].forEach(a => s.setAttribute(a.name, a.value));
    s.textContent = old.textContent; old.replaceWith(s);
  });
}
let toastT; function toast(t) { const e = $("#toast"); e.textContent = t; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => e.hidden = true, 2600); }
async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg || "Copied"); }
  catch (e) { const t = document.createElement("textarea"); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); toast(msg || "Copied"); } catch (_) { toast("Copy failed — select the text manually"); } t.remove(); }
}
const TYPE_LABEL = { master_quiz: "Topic Review", genesis: "Genesis", capability: "Capability", connection: "Connection", synthesis: "Synthesis Practice", proof: "Formal Proof", challenge: "AI-written challenge" };
const levelName = m => m.module_type === "master_quiz" ? ({ 1: "Level 1 · Core Essentials", 2: "Level 2 · Understanding", 3: "Level 3 · Deep Mastery" }[m.module_id.slice(-1)]) : (TYPE_LABEL[m.module_type] || m.module_type);
const minutes = m => (m.estimated_time && m.estimated_time.core) || m.estimated_minutes_core;
const extMinutes = m => (m.estimated_time && m.estimated_time.extension) || m.estimated_minutes_extension;
const consMin = m => m.student_estimated_minutes; // single time source (EVAL-001 r2)
// Short display title: drop the level suffix ("— L1 Core Essentials", "— Level 2: …") already shown as "L1".
const shortTitle = m => (m.module_type === "master_quiz" && TOPIC[(m.topic_ids || [])[0]]) || m.title.split(" — ")[0];
const lvlShort = m => { const k = (m.module_id.match(/_l(\d)$/) || [])[1]; return m.module_type === "master_quiz" && k ? `L${k} · ` : ""; };
const isDone = id => S.completedModules.includes(id);
function ask(q, yes) {
  const box = $("#celebrate");
  box.innerHTML = `<div class="panel" role="dialog" aria-modal="true"><p>${esc(q)}</p><div class="row" style="justify-content:center"><button class="btn" id="q-no">Cancel</button><button class="btn primary" id="q-yes">Yes</button></div></div>`;
  box.hidden = false;
  $("#q-no").onclick = () => { box.hidden = true; box.innerHTML = ""; };
  $("#q-yes").onclick = () => { box.hidden = true; box.innerHTML = ""; yes(); };
}
function download(name, obj) {
  // The hosting frame blocks file downloads, so exports are offered as copyable text.
  const text = typeof obj === "string" ? obj : JSON.stringify(obj, null, 1);
  const box = $("#celebrate");
  box.innerHTML = `<div class="panel" role="dialog" aria-modal="true" style="max-width:820px;text-align:left"><h2>${esc(name)}</h2><p class="muted small">${Math.round(text.length / 1024)} KB of JSON. Copy it and save it as ${esc(name)}.</p>
    <textarea class="no-math" readonly style="height:240px;font:12px var(--font-mono)">${esc(text.length > 400000 ? text.slice(0, 400000) + " … (truncated in view; Copy gets everything)" : text)}</textarea>
    <div class="row"><button class="btn primary" id="d-copy">Copy</button><button class="btn" id="d-close">Close</button></div></div>`;
  box.hidden = false;
  $("#d-copy").onclick = () => copy(text, "Copied " + name);
  $("#d-close").onclick = () => { box.hidden = true; box.innerHTML = ""; };
}
function downloadFile_unused(name, obj) {
  const blob = new Blob([typeof obj === "string" ? obj : JSON.stringify(obj, null, 1)], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/* ---------------- router ---------------- */
function route() {
  if (leavePlace) { leavePlace(); leavePlace = null; }
  const h = location.hash.replace(/^#\/?/, "");
  const [view, arg] = h.split("/");
  app.className = "page";
  window.scrollTo(0, 0);
  document.body.classList.remove("lesson");
  if (!S.onboarded && !["dev", "library", "m", "settings", "feedback"].includes(view)) return onboarding();
  ({ "": home, wo: workOrder, m: workOrder, plan: planView, journey: planView, library, settings, feedback, dev }[view] || home)(arg);
}
window.addEventListener("hashchange", route);

/* ---------------- onboarding ---------------- */
function onboarding() {
  const sel = new Set(S.studyTopics || []); let goal = S.synthesisGoal == null ? null : S.synthesisGoal;
  app.innerHTML = `<h1>CS70 Final Review</h1><p class="muted">Make the most of the time you have.</p>
    <h3>Which topics do you want to study?</h3>
    ${D.ui.topic_groups.map(([g, ids]) => `<div class="small muted">${esc(g)}</div><div class="chips">${ids.map(t => `<button class="chip" data-t="${t}" aria-pressed="${sel.has(t)}">${esc(TOPIC[t] || t)}</button>`).join("")}</div>`).join("")}
    <div class="row small"><button class="btn quiet" id="all">Select all</button><button class="btn quiet" id="none">Clear</button></div>
    <h3>How many of the 4 synthesis questions are you aiming to pass?</h3><div class="seg" id="syn">${[0, 1, 2, 3, 4].map(n => `<button data-n="${n}" aria-pressed="${goal === n}">${n}</button>`).join("")}</div>
    <div class="row" style="margin-top:24px"><button class="btn primary" id="go">${S.onboarded ? "Update my plan" : "Start studying"}</button></div>`;
  const paint = () => app.querySelectorAll(".chip").forEach(b => b.setAttribute("aria-pressed", sel.has(b.dataset.t)));
  app.querySelectorAll(".chip").forEach(b => b.onclick = () => { sel.has(b.dataset.t) ? sel.delete(b.dataset.t) : sel.add(b.dataset.t); paint(); });
  $("#all").onclick = () => { D.dag.topics.forEach(t => sel.add(t.id)); paint(); };
  $("#none").onclick = () => { sel.clear(); paint(); };
  app.querySelectorAll("#syn button").forEach(b => b.onclick = () => { goal = +b.dataset.n; app.querySelectorAll("#syn button").forEach(x => x.setAttribute("aria-pressed", x === b)); });
  $("#go").onclick = () => {
    const again = S.onboarded;
    Object.assign(S, { studyTopics: [...sel], synthesisGoal: goal || 0, onboarded: true, preferences: {} });
    if (!again) S.onboardedAt = new Date().toISOString();
    save(); EV.log(again ? "plan_edited" : "onboarding_initial", { studyTopics: S.studyTopics, synthesisGoal: S.synthesisGoal });
    const n = nextId(); location.hash = again || !n ? "#/plan" : "#/wo/" + n;
  };
}

/* ---------------- plan & progress ---------------- */
function progress() {
  const rest = currentPlan().core.filter(x => MOD[x] && hasContent(MOD[x]) && !isDone(x));
  const done = S.completedModules.filter(x => MOD[x]);
  return { done, rest, total: done.length + rest.length };
}
const fmtMin = n => n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? " " + (n % 60) + " min" : ""}` : `${n} min`;
// Tiny, quiet progress line (number only on hover / for screen readers).
function tinyBar() {
  const P = progress(); if (!P.total) return "";
  const pct = Math.round(100 * P.done.length / P.total);
  return `<div class="progress-line" role="progressbar" aria-label="${P.done.length} of ${P.total} in your plan" title="${P.done.length} of ${P.total}" aria-valuenow="${pct}" style="height:2px;margin:0 0 12px;opacity:.7"><i style="width:${pct}%"></i></div>`;
}
// Completion path: one small segment per plan item; the item just finished is marked.
function pathStrip(justDone) {
  const P = progress(), cell = (c, op, tip) => `<i title="${esc(tip)}" style="flex:1;min-width:3px;max-width:18px;height:6px;border-radius:3px;background:${c};opacity:${op}"></i>`;
  return `<div aria-label="${P.done.length} of ${P.total} in your plan" style="display:flex;gap:3px;justify-content:center;margin:14px 0">
    ${P.done.map(x => cell("var(--gold)", x === justDone ? 1 : .55, MOD[x].title)).join("")}${P.rest.map(x => cell("var(--line)", 1, MOD[x].title)).join("")}</div>`;
}
function planView() {
  const P = progress(), cur = P.rest[0];
  const left = P.rest.reduce((a, x) => a + consMin(MOD[x]), 0);
  const li = (x, st) => `<li style="list-style:none;margin:6px 0;${st === "done" ? "opacity:.55" : ""}"><span style="display:inline-block;width:1.4em">${st === "done" ? "✓" : st === "cur" ? "▸" : "·"}</span><a href="#/wo/${x}">${esc(shortTitle(MOD[x]))}</a> <span class="muted small">${lvlShort(MOD[x]).replace(" · ","")}</span>${st === "done" ? "" : `<span class="muted small"> · ${consMin(MOD[x])} min</span>`}</li>`;
  app.innerHTML = `<h1>Your plan</h1>${tinyBar()}
    ${cur ? `<div class="row"><a class="btn primary" href="#/wo/${cur}">Continue studying</a><span class="muted small">About ${fmtMin(left)} left</span></div>` : `<p class="prose">You've finished everything in your plan.</p>`}
    <ol style="padding:0;margin-top:20px">${P.done.map(x => li(x, "done")).join("")}${P.rest.map((x, i) => li(x, i ? "" : "cur")).join("")}</ol>
    <p class="muted small" style="margin-top:28px"><a href="#/settings/plan" id="edit">Edit plan</a> · <a href="#/library">Explore the material</a></p>`;
  $("#edit").onclick = e => { e.preventDefault(); onboarding(); };
}

/* ---------------- home ---------------- */
function home() {
  const id = nextId(), m = id && MOD[id];
  app.innerHTML = m ? `${tinyBar()}<div class="card now"><div class="wo-title">${esc(shortTitle(m))}</div>
      <p class="muted small">${lvlShort(m)}${consMin(m)} min</p>
      <div class="row"><a class="btn primary" href="#/wo/${m.module_id}">${S.openedAt[m.module_id] ? "Continue" : "Begin"}</a></div></div>`
    : `${tinyBar()}<div class="card now"><div class="wo-title">You've finished everything in your plan.</div><p class="prose">That's a complete piece of work. Stop here with a clear conscience.</p><a class="btn" href="#/plan">See your plan</a></div>`;
}

/* ---------------- work order ---------------- */
/* r3: ordinary solutions read inline after their problem. Authored <details> whose summary is just "Solution"
   become a labelled inline block; deeper optional material (other summaries) stays folded. */
function unfoldSolutions(root) {
  root.querySelectorAll(".prose details").forEach(d => {
    const sum = d.querySelector(":scope > summary"); if (!sum) return;
    if (!/^\s*(worked\s+)?(solution|answer)s?\b/i.test(sum.textContent) || sum.textContent.trim().length > 60) return;
    const div = document.createElement("div"); div.className = "sol-inline";
    const h = document.createElement("p"); h.className = "sol-h"; h.textContent = sum.textContent.trim(); div.appendChild(h);
    [...d.childNodes].filter(n => n !== sum).forEach(n => div.appendChild(n));
    d.replaceWith(div);
  });
}
/* r3 "Less clicking. More flowing.": block-level fade-in as content enters the viewport (once). Enhancement only:
   content is in the DOM and readable without it; disabled under prefers-reduced-motion or without IntersectionObserver. */
function revealOnScroll(root) {
  if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const blocks = [...root.querySelectorAll(".prose > *, .section-h, .sticky-actions")].filter(e => !e.closest("details") && !e.matches(".sol-inline, .qf") && e.getBoundingClientRect().top > innerHeight * 0.9);
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -4% 0px" });
  blocks.forEach(b => { b.classList.add("reveal"); io.observe(b); });
  const atEnd = () => { if (innerHeight + scrollY >= document.body.scrollHeight - 4) blocks.forEach(b => b.classList.add("in")); };
  addEventListener("scroll", atEnd, { passive: true });
  addEventListener("beforeprint", () => blocks.forEach(b => b.classList.add("in")), { once: true });
}

/* CD r4/r6 Question-first, Scroll-to-reveal (permanent principle), generalized from the Counting L1 reference implementation:
   an answer keeps its place in the page but is invisible until the student has seen its question and then scrolled on
   by >=28vh (24vh on phones) and the answer's top edge has passed 62% of the viewport. Reveals once; reduced motion = instant. */
function questionFirst(root) {
  const pairs = [];
  root.querySelectorAll(".sol-inline").forEach(a => { const q = a.previousElementSibling; if (q) pairs.push({ a, q }); });
  const solH = [...root.querySelectorAll(".section-h")].find(h => h.textContent.trim() === (D.ui.solutions_h || "Solutions"));
  if (solH && solH.nextElementSibling) pairs.push({ a: solH.nextElementSibling, q: solH });
  if (!pairs.length) return;
  pairs.forEach(p => { p.a.classList.add("qf"); p.y0 = null; });
  const need = () => innerHeight * (innerWidth <= 600 ? 0.24 : 0.28);
  const tick = () => pairs.forEach(p => { if (p.a.classList.contains("qf-in")) return;
    const r = p.q.getBoundingClientRect(), vis = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
    if (p.y0 === null && (vis >= r.height * 0.5 || r.bottom < 0)) p.y0 = r.bottom < 0 ? scrollY - need() : scrollY;
    if (p.y0 !== null && scrollY - p.y0 >= need() && p.a.getBoundingClientRect().top <= innerHeight * 0.62) { p.a.classList.add("qf-in"); EV.log && EV.log("answer_revealed", {}); } });
  addEventListener("scroll", tick, { passive: true }); addEventListener("resize", tick); setTimeout(tick, 50);
  addEventListener("beforeprint", () => pairs.forEach(p => p.a.classList.add("qf-in")), { once: true });
}

/* First view leads with a real problem: reference material before it becomes a collapsed section (EVAL-001 P1). */
function leadWithProblem(root) {
  const core = root.querySelector("#core"); if (!core) return;
  const kids = [...core.children];
  const k = kids.findIndex(e => !e.matches("details") && /^\s*(Problem|Exercise|Question)\b/i.test(e.textContent) && /^(P|H\d|BLOCKQUOTE)$/.test(e.tagName));
  if (k < 0) return;
  const lead = kids.slice(0, k).filter(e => !e.matches("details.about"));
  if (lead.length < 3) return;
  const d = document.createElement("details"); d.className = "ref";
  const s = document.createElement("summary"); s.textContent = D.ui.ref_label || "Key tools for this page (reference)"; d.appendChild(s);
  lead[0].before(d); lead.forEach(e => d.appendChild(e));
}
/* Solutions start collapsed so students try first (EVAL-001 P1). Content text is untouched. */
function collapseSolutions(root) {
  const isSol = el => /^(P|H\d)$/.test(el.tagName) && /^\s*(worked\s+)?solutions?\b/i.test(el.textContent) &&
    (el.textContent.trim().length < 90 || /^\s*(worked\s+)?solutions?\b/i.test((el.querySelector("strong,b,em,i") || {}).textContent || ""));
  const isStop = el => /^(H\d|HR|DETAILS)$/.test(el.tagName) || (el.tagName === "P" && /^\s*(Problem|Exercise|Question)\b/i.test(el.textContent) && el.querySelector("strong,b"));
  root.querySelectorAll(".prose, .prose blockquote").forEach(pr => [...pr.children].forEach(el => {
    if (!el.isConnected || el.closest("details") || !isSol(el)) return;
    const d = document.createElement("details"); d.className = "sol";
    const s = document.createElement("summary"); s.textContent = (D.ui.solution_label || "Show solution"); d.appendChild(s);
    let n = el.nextElementSibling; el.replaceWith(d);
    if (el.textContent.trim().length >= 90) d.appendChild(el); // label and solution share one paragraph
    while (n && !isStop(n) && !isSol(n)) { const nx = n.nextElementSibling; d.appendChild(n); n = nx; }
  }));
}

function aiPrompt(m) {
  if (m.standalone_prompt) return m.standalone_prompt;
  return "";
}
/* One page, one scrollbar: the lesson fills the window under the site bar, and the title and the closing actions
   are moved into the lesson document, so they scroll with it. */
const LESSON_CSS = `
.lh,.lf{max-width:720px;margin:0 auto;font:400 16px/1.5 var(--serif);color:var(--muted)}
.lh{padding-top:22px}.lh h1{font:600 22px/1.25 var(--serif);color:var(--ink);margin:14px 0 2px}.lh p{margin:0;font-size:15px}
main .beat.intro:first-of-type{min-height:50svh;padding-top:5svh}
main .tail{height:14svh}
.lf{min-height:38svh;padding:28px 0 40px;border-top:1px solid var(--rule)}
.lf a{color:inherit}.lf .row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.lf .sticky-actions{margin-bottom:26px}
.lf .btn{font:inherit;color:var(--ink);background:none;border:1px solid var(--rule);border-radius:10px;padding:10px 18px;min-height:44px;cursor:pointer;text-decoration:none}
.lf .btn.primary{background:var(--accent);border-color:var(--accent);color:#fff;font-weight:600}
.lf .btn.quiet{border-color:transparent;color:var(--muted);text-decoration:underline;text-underline-offset:3px}
.lf details{margin:.5em 0}.lf summary{cursor:pointer;display:inline-block;list-style:none;text-decoration:underline;text-underline-offset:3px;font-size:15px}
.lf summary::-webkit-details-marker{display:none}
.lf textarea{width:100%;min-height:90px;margin:10px 0;font:inherit;padding:10px;border:1px solid var(--rule);border-radius:10px;background:#fff}
.lf pre{white-space:pre-wrap}
.beat details.hint{background:none;border-color:var(--rule)}.beat details.hint summary{color:var(--muted)}
@media (max-width:600px){.lf .btn.primary{width:100%;text-align:center}}`;
/* Reading position, per lesson: the section, how far into it, and which answers were already revealed. Kept apart from the
   plan/progress record so that frequent scroll saves (or a second tab) can never overwrite completed modules. */
const READ_KEY = "cs70-final-reading-v1";
const readPos = () => { try { return JSON.parse(localStorage.getItem(READ_KEY)) || {}; } catch (e) { return {}; } };
const setPos = (id, v) => { try { const all = readPos(); if (v) all[id] = v; else delete all[id]; localStorage.setItem(READ_KEY, JSON.stringify(all)); } catch (e) {} };
let leavePlace = null; // saves and detaches the open lesson; called before the router tears its frame down
function keepPlace(id, lf, d) {
  const w = lf.contentWindow, beats = [...d.querySelectorAll(".beat")], ans = [...d.querySelectorAll(".ans")], was = readPos()[id];
  let ready = false, timer = 0;
  const store = () => { clearTimeout(timer); timer = 0;
    if (!ready || !lf.isConnected || !w.innerHeight || isDone(id)) return;
    const line = w.innerHeight * 0.3, k = beats.findLastIndex(b => b.getBoundingClientRect().top <= line);
    if (w.scrollY < 80 || k < 0) return setPos(id, null);
    const q = beats[k].getBoundingClientRect();
    setPos(id, { s: beats[k].dataset.id, i: k, f: +((line - q.top) / q.height).toFixed(4), a: ans.flatMap((a, j) => a.classList.contains("shown") ? [j] : []) }); };
  w.addEventListener("scroll", () => { if (!timer) timer = setTimeout(store, 250); }, { passive: true });
  w.addEventListener("pagehide", store);
  leavePlace = () => { store(); ready = false; };
  const mine = leavePlace, t0 = Date.now();
  (function restore() {
    if (!lf.isConnected) return;
    if (!was || isDone(id) || w.scrollY > 40) { ready = leavePlace === mine; return; } // nothing to restore, or the student is already scrolling
    if (!d.documentElement.classList.contains("math-ready") && Date.now() - t0 < 6000) return void setTimeout(restore, 50); // heights settle once the math is set
    (was.a || []).forEach(j => { const a = ans[j]; if (a) { a.classList.add("shown"); a.querySelectorAll(".in-el").forEach(e => e.classList.add("on")); } });
    const b = beats.find(x => x.dataset.id === was.s) || beats[was.i];
    if (b) { const q = b.getBoundingClientRect(); w.scrollTo(0, w.scrollY + q.top + was.f * q.height - w.innerHeight * 0.3); }
    ready = leavePlace === mine;
  })();
}
function lessonShell(m) {
  document.body.classList.add("lesson");
  const lf = $(".lesson-frame"), core = $("#core"), top = document.createElement("header"), end = document.createElement("footer");
  top.className = "lh"; end.className = "lf";
  for (const n of [...app.children]) if (n !== core) (core.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_PRECEDING ? top : end).append(n);
  end.prepend(end.querySelector(".sticky-actions"));
  app.append(top, end); top.hidden = end.hidden = true; // stay findable until the lesson document is parsed
  const mount = () => {
    if (!lf.isConnected) return;
    const d = lf.contentDocument, main = d && d.querySelector("main");
    if (!main || d.readyState === "loading") return void setTimeout(mount, 30);
    const st = d.createElement("style"); st.textContent = LESSON_CSS; d.head.append(st);
    top.hidden = end.hidden = false; main.prepend(top); main.append(end);
    d.addEventListener("click", e => { const a = e.target.closest && e.target.closest('a[href^="#/"]'); if (a) { e.preventDefault(); location.hash = a.getAttribute("href"); } });
    if ($("#celebrate").hidden) lf.contentWindow.focus();
    keepPlace(m.module_id, lf, d);
  };
  mount();
}
function workOrder(id) {
  const m = MOD[id];
  if (!m) { app.innerHTML = `<p>Unknown module.</p><a href="#/">Home</a>`; return; }
  if (!hasContent(m)) {
    app.innerHTML = `<div class="card"><span class="tag">${esc(levelName(m))}</span><div class="wo-title">${esc(m.title)}</div>
      <p class="prose">This module's content is still being written, so it isn't available yet. It won't appear in your plan until it's ready.</p>
      <a class="btn" href="#/">Back to your current task</a></div>`; return;
  }
  app.className = "page wo-page";
  if (!S.openedAt[id]) { S.openedAt[id] = Date.now(); save(); }
  EV.log("module_opened", { module_id: id });
  const done = isDone(id), type = m.module_type, art = type === "genesis";
  const crit = D.ui.completion_criteria.core[type] || "";
  const prompt = aiPrompt(m);
  const sec = (h, html, open) => html ? `<details class="foot" ${open ? "open" : ""}><summary>${h}</summary><div class="prose">${html}</div></details>` : "";
  app.innerHTML = `${tinyBar()}
    <h1 style="margin-top:8px">${esc(shortTitle(m))}</h1>
    <p class="muted small">${levelLine(m)}${lvlShort(m)}${consMin(m)} min${done ? " · ✓" : ""}</p>
    ${m.objective && !m.lesson_page ? `<div class="done-box"><b>Goal.</b> ${esc(m.objective)}</div>` : ""}
    ${m.lesson_page || art ? "" : `<div class="section-h">Core</div>`}
    ${m.lesson_page ? `<div id="core" class="lesson-frame-wrap"><iframe class="lesson-frame" src="${esc(m.lesson_page)}" title="${esc(m.title)}"></iframe></div>` : m.components ? `<div class="prose comps" id="core">${m.components.map(c => `<section class="comp comp-${esc(c.type)}">${c.html}</section>`).join("")}</div>` : `<div class="prose" id="core">${m.core_content}</div>`}
    ${m.exercises && !m.lesson_page ? `<div class="section-h">Exercises</div><div class="prose">${m.exercises}</div>` : ""}
    ${m.solutions && !m.lesson_page ? `<div class="section-h">${esc(D.ui.solutions_h || "Solutions")}</div><div class="prose">${m.solutions}</div>` : ""}
    ${prompt ? `<details class="foot"><summary>Study with your own AI (optional)</summary><p class="muted small">Paste this into ChatGPT, Claude, Gemini or any assistant. It will ask you questions one at a time so that you do most of the explaining.</p>
      <pre class="no-math" id="aip" style="white-space:pre-wrap;max-height:260px;overflow:auto">${esc(prompt)}</pre><button class="btn small" id="cp">Copy prompt</button></details>` : ""}
    ${art ? "" : sec("Sources", m.source_references)}
    <details class="foot" id="rp"><summary>Report a problem</summary><div class="rp"><textarea id="rpt" maxlength="2000" placeholder="What's wrong? (e.g. Problem 3: answer should be 1/4, or the formula doesn't display)"></textarea><input id="rpw" name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true"><div class="row"><button class="btn small" id="rps">Send</button><span class="muted small" id="rpm">Anonymous. No name or email.</span></div></div></details>
    ${m.lesson_page || art ? "" : `<div class="done-box"><b>You're done with Core when…</b> ${m.completion_criteria || `<p>${esc(crit)}</p>`}</div>`}
    <div class="sticky-actions row">${done ? `<a class="btn primary" href="#/">Back to your next step</a>` : `<button class="btn primary" id="complete">${art ? "Done reading" : "Mark core complete"}</button>`}
      <a class="btn quiet" href="#/" id="pause">Pause for now</a></div>
`;
  if (m.lesson_page) lessonShell(m);
  unfoldSolutions(app); runWidgets(app); typeset(app); questionFirst(app); revealOnScroll(app); // r3: answers inline, no forced folding
  const cp = $("#cp"); if (cp) cp.onclick = () => copy(prompt, "Prompt copied — paste it into your AI");
  $("#pause").onclick = () => EV.log("paused", { module_id: id });
  const rp = { t: $("#rpt"), w: $("#rpw"), b: $("#rps"), msg: $("#rpm") }; // held here: lesson pages move these nodes into the lesson document
  rp.b.onclick = async () => { const t = rp.t.value.trim(); if (!t) return toast("Write something first"); const msg = rp.msg; rp.b.disabled = true;
    try { const r = await fetch("report.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "problem", module: id, where: location.hash, text: t, website: rp.w.value }) });
      if (!r.ok) throw new Error(r.status); rp.t.value = ""; msg.textContent = "Sent. Thank you!"; toast("Thanks, report sent"); }
    catch (e) { msg.textContent = "Couldn't send. Please try again later."; } finally { rp.b.disabled = false; } };
  const c = $("#complete"); if (c) c.onclick = () => completeCore(id);
  const x = $("#extdone"); if (x) x.onclick = () => { if (!S.completedExtensions.includes(id)) S.completedExtensions.push(id); save(); EV.log("extension_completed", { module_id: id }); celebrate(id, true); };
}
function completeCore(id) {
  setPos(id, null);
  const mins = Math.max(1, Math.round((Date.now() - (S.openedAt[id] || Date.now())) / 60000));
  const r = P.completeModule(plannerState(), id, Math.min(mins, consMin(MOD[id]) * 3), false, REG);
  S.completedModules = r.state.completedModules; S.spentMin = r.state.spentMin;
  S.history.push({ id, at: new Date().toISOString(), minutes: mins }); save();
  EV.log("core_completed", { module_id: id, minutes: mins });
  EV.log("replan", { next: nextId(), core_remaining: currentPlan().core.length });
  const est = consMin(MOD[id]), nxt = id.replace(/_l([12])$/, (_, k) => "_l" + (+k + 1));
  S.depthDeclined = S.depthDeclined || [];
  const topic = (MOD[id].topic_ids || [])[0];
  const offer = nxt !== id && MOD[nxt] && hasContent(MOD[nxt]) && !isDone(nxt) && mins <= 0.7 * est && !S.depthDeclined.includes(topic) ? nxt : null;
  S.pendingDepth = offer ? { from: id, to: offer } : null; save();
  celebrate(id, false);
}

/* ---------------- celebration ---------------- */
function confetti(canvas) {
  const ctx = canvas.getContext("2d"), W = canvas.width = innerWidth, H = canvas.height = innerHeight;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cols = ["#a86f00", "#1f5fa8", "#f0bb4b", "#8fb8ee", "#3b7d4f"];
  const ps = Array.from({ length: 120 }, () => ({ x: W / 2 + (Math.random() - .5) * 200, y: H / 3, vx: (Math.random() - .5) * 9, vy: -Math.random() * 9 - 3, s: 4 + Math.random() * 5, c: cols[Math.random() * cols.length | 0], r: Math.random() * 6 }));
  let t = 0;
  (function f() { ctx.clearRect(0, 0, W, H); ps.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += .25; p.r += .1; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); }); if (++t < 110) requestAnimationFrame(f); else ctx.clearRect(0, 0, W, H); })();
}
function celebrate(id, ext, offer) {
  const m = MOD[id], n = nextId(), nm = n && MOD[n], box = $("#celebrate");
  const day7 = id === "genesis_07_rest" && !ext;
  box.innerHTML = `<canvas></canvas><div class="panel" role="dialog" aria-modal="true" aria-label="Task complete">
    ${day7 ? `<h2>All of this is good.</h2><p class="prose">You took the time to sit with hard ideas and work through them honestly. Whatever happens on the final, the understanding you built is yours to keep.</p>
      <p class="prose">If something good comes of this — a question that finally clicked, or a result you are proud of — feel free to write and tell us, with no pressure at all.</p>
      <div class="row" style="justify-content:center"><a class="btn" id="c-news" href="#/feedback">Send a note</a></div>`
    : `<h2>One more step forward.</h2>`}
    ${pathStrip(id)}
    ${nm ? `<div class="nextbox"><b>${esc(shortTitle(nm))}</b><div class="small muted">${lvlShort(nm)}${consMin(nm)} min</div></div>` : ""}
    <div class="row" style="justify-content:center">
      ${nm ? `<button class="btn primary" id="c-next">Continue</button>` : ""}
      <button class="btn ${nm ? "quiet" : "primary"}" id="c-stop">${nm ? "Stop for now" : "Done"}</button></div></div>`;
  box.hidden = false; confetti(box.querySelector("canvas"));
  const close = () => { box.hidden = true; box.innerHTML = ""; };
  const c = $("#c-next"); if (c) c.onclick = () => { close(); location.hash = "#/wo/" + n; };
  const nw = $("#c-news"); if (nw) nw.onclick = close;
  $("#c-stop").onclick = () => { close(); location.hash = "#/plan"; route(); };
}

/* ---------------- synthesis questions by level (CD SYNTHESIS-003) ---------------- */
const LEVELS = [
  ["Start Here", "Stop here if you're aiming to pass 1–2. Two questions make a good first round."],
  ["Recommended", "Stop here if you're aiming to pass 3–4."],
  ["Broaden Your Range", "For when you've finished Level 2 and still have time."],
  ["Extra Practice", "Short questions by topic. Pick the topic you want to strengthen."],
  ["Challenge", "AI-written and hard. Not official exam questions."]];
const levelLine = m => m.bank_level ? `Level ${m.bank_level} · ${LEVELS[m.bank_level - 1][0]}${m.bank_level === 5 ? " · AI-written" : ""} · ` : "";
const hm = n => n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ""}`;
function synthLevels() {
  const at = k => D.modules.filter(m => m.bank_level === k).sort((a, b) => a.level_order - b.level_order);
  const all = LEVELS.map((_, i) => at(i + 1)), left = all.findIndex(L => L.some(m => !isDone(m.module_id)));
  const row = m => `<a class="lv-row ${isDone(m.module_id) ? "done" : ""}" href="#/m/${m.module_id}"><span>${esc(m.title)}</span><span class="muted small">${isDone(m.module_id) ? "✓ Done" : (m.attempt_minutes || "~" + consMin(m)) + " min"}</span></a>`;
  return `<h2 id="synth">Synthesis questions</h2><p class="muted small">Work from top to bottom. Levels 1–4 cover all ${D.bank_total} questions in the staff question bank, plus the Fa26 mock final. Some share a page. Times are for your attempt only.</p>
    ${all.map((L, i) => { const t = L.reduce((s, m) => s + (m.attempt_minutes || 0), 0); let g = "";
      return `<details class="lv" name="synth-level" ${i === left ? "open" : ""}><summary><span class="lv-t">Level ${i + 1} · ${LEVELS[i][0]}</span><span class="lv-n muted small">${L.filter(m => isDone(m.module_id)).length} of ${L.length} done${t ? ` · about ${hm(t)}` : ""}</span><span class="lv-s muted small">${LEVELS[i][1]}</span></summary>
      ${L.map(m => (m.level_group && m.level_group !== g ? `<div class="lv-g">${esc(g = m.level_group)}</div>` : "") + row(m)).join("")}</details>`; }).join("")}`;
}

/* ---------------- library (optional browsing) ---------------- */
function library() {
  app.className = "page wide";
  const card = m => `<a class="mini ${isDone(m.module_id) ? "done" : ""} ${hasContent(m) ? "" : "na"}" href="#/m/${m.module_id}"><div class="t">${isDone(m.module_id) ? "✓ " : ""}${esc(m.title)}</div><div class="m">~${consMin(m)} min${hasContent(m) ? "" : " · being written"}</div></a>`;
  const fam = k => D.modules.filter(m => m.module_type === k);
  const lv = t => [1, 2, 3].map(k => { const m = MOD[`quiz_${t}_l${k}`]; return m ? `<a href="#/m/${m.module_id}" class="${hasContent(m) ? "" : "muted"}" style="margin-left:8px">${isDone(m.module_id) ? "✓" : ""}L${k}</a>` : ""; }).join("");
  app.innerHTML = `<h1>Explore the material</h1>
    <h2>Genesis</h2><div class="grid">${fam("genesis").map(card).join("")}</div>
    <h2>Topic map</h2>${dagSvg(true)}
    <h2>All topics by level</h2><div class="grid">${D.dag.topics.map(t => `<div class="mini"><div class="t">${esc(t.title)}</div><div class="m">${lv(t.id)}</div></div>`).join("")}</div>
    ${synthLevels()}
    <h2>More practice</h2>
    ${[["Capability", "capability"], ["Connection", "connection"], ["Proof", "proof"]].map(([h, k]) => `<details><summary>${h} · ${fam(k).length}</summary><div class="grid">${fam(k).map(card).join("")}</div></details>`).join("")}`;
  wireTopicMap();
}

/* ---------------- settings, consent, feedback, outcomes ---------------- */
function settings() {
  app.innerHTML = `<h1>Settings</h1>
    <div class="card"><h3 style="margin-top:0">Help improve this review (optional)</h3>
      <p class="prose small">If you opt in, the app keeps an anonymous study log: which tasks you open and complete, and when; what you reported at the start; and, if you choose, feedback and how the exam went. It never asks for your name, email or SID. <b>Keep on this device</b> stores the log only in your browser, and you can export or delete it. <b>Share anonymously</b> also sends it to the review's author for a teaching-impact study, under a random ID. Your self-reports are treated as self-reports, not verified results. You can change this at any time.</p>
      <div class="seg" id="cons">${[["none", "Off"], ["local", "Keep on this device"], ["share", "Share anonymously"]].map(([v, l]) => `<button data-v="${v}" aria-pressed="${EV.consent === v}">${l}</button>`).join("")}</div>
      <p class="muted small">Events recorded on this device: ${EV.count}</p>
      <div class="row"><button class="btn small" id="exp">Export my log</button><button class="btn small quiet" id="del">Delete my log</button></div></div>
    <div class="card"><h3 style="margin-top:0">Start over</h3><p class="muted small">Clears your plan and progress on this device.</p><button class="btn small quiet" id="reset">Reset everything</button></div>
    <p class="small muted"><a href="#/dev">Developer Mode</a></p>`;
  app.querySelectorAll("#cons button").forEach(b => b.onclick = async () => { await EV.setConsent(b.dataset.v); toast(b.dataset.v === "none" ? "Study log off" : "Thank you — study log on"); settings(); });
  $("#exp").onclick = async () => download("cs70-study-log.json", await EV.exportAll());
  $("#del").onclick = () => { ask("Delete your study log on this device? This cannot be undone.", () => { EV.erase(); settings(); }) };
  $("#reset").onclick = () => { ask("Reset your plan and progress on this device?", () => { localStorage.removeItem(KEY); localStorage.removeItem(READ_KEY); S = fresh(); save(); location.hash = "#/"; route(); }) };
}

/* Feedback & good news (optional; reached from the footer and Genesis Day 7). */
function feedback() {
  const off = EV.consent === "none";
  app.innerHTML = `<h1>Tell us</h1>
    ${off ? `<div class="card"><p class="small">To send anything, turn on the anonymous study log (details in <a href="#/settings">Settings</a>).</p><div class="seg" id="cons">${[["local", "Keep on this device"], ["share", "Share anonymously"]].map(([v, l]) => `<button data-v="${v}">${l}</button>`).join("")}</div></div>` : ""}
    <div class="card"><h3 style="margin-top:0">Feedback</h3><textarea id="fb" placeholder="Anything that helped, confused you, or should change?"></textarea>
      <div class="row" style="margin-top:8px"><button class="btn small" id="fbs">Send feedback</button><span class="muted small"></span></div></div>
    <div class="card"><h3 style="margin-top:0">Good news? After the exam</h3><p class="muted small">How did it go? Entirely optional.</p>
      <div class="row"><label>Topic quizzes passed on the final <input type="number" id="oq" min="0" max="18"></label><label>Synthesis questions passed <input type="number" id="os" min="0" max="4"></label></div>
      <textarea id="on" placeholder="Anything else (optional)"></textarea><div class="row" style="margin-top:8px"><button class="btn small" id="osb">Save outcome</button></div></div>
`;
  app.querySelectorAll("#cons button").forEach(b => b.onclick = async () => { await EV.setConsent(b.dataset.v); toast("Thank you — study log on"); feedback(); });
  $("#fbs").onclick = async () => { const t = $("#fb").value.trim(); if (!t) return toast("Write something first"); if (EV.consent === "none") return toast("Turn on the study log to record feedback"); await EV.log("feedback", { text: t }); fetch("report.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "feedback", module: "", where: location.hash, text: t }) }).catch(() => {}); $("#fb").value = ""; toast("Thanks — feedback saved"); };
  $("#osb").onclick = async () => { if (EV.consent === "none") return toast("Turn on the study log to record this"); await EV.log("outcome_self_report", { outcome: { topics_passed_on_final: $("#oq").value, synthesis_passed: $("#os").value, note: $("#on").value } }); toast("Saved — thank you"); };
}

/* ---------------- developer mode ---------------- */
function dagSvg(student) {
  const TOPIC_T = Object.fromEntries(D.dag.topics.map(t => [t.id, t.title]));
  // Topic-level graph: nodes = 17 final topics, edges = typed connections + L1 prerequisite edges.
  const T = D.dag.topics, n = T.length, R = 300, cx = 360, cy = 340;
  const pos = Object.fromEntries(T.map((t, i) => [t.id, [cx + R * Math.cos(2 * Math.PI * i / n - Math.PI / 2), cy + R * Math.sin(2 * Math.PI * i / n - Math.PI / 2)]]));
  const col = { prerequisite: "#999", conceptual: "#1f5fa8", "shared-structure": "#a86f00", shared_structure: "#a86f00", "synthesis-useful": "#3b7d4f", synthesis_useful: "#3b7d4f" };
  const edges = D.dag.connections.map(c => { const a = pos[c.from_topic], b = pos[c.to_topic]; if (!a || !b) return ""; return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${col[c.type] || "#555"}" stroke-width="1.6" opacity=".75"><title>${esc(c.id + " (" + c.type + "): " + c.why)}</title></line>`; }).join("");
  const nodes = T.map(t => { const [x, y] = pos[t.id]; return `${student ? `<a href="#/m/quiz_${t.id}_l1">` : ""}<circle cx="${x}" cy="${y}" r="6" fill="#1b2330"/><text x="${x + (x > cx ? 9 : -9)}" y="${y + 4}" font-size="11" text-anchor="${x > cx ? "start" : "end"}">${esc(t.title)}</text>${student ? "</a>" : ""}`; }).join("");
  if (student) return topicMap();
  return `<svg class="dagsvg" viewBox="-160 0 1040 690">${edges}${nodes}</svg><p class="small">Edge colours: grey prerequisite · blue conceptual · gold shared structure · green synthesis-useful. Hover an edge for its rationale.</p>`;
}
function legacySvg(c) {
  const xs = c.nodes.map(n => n.x), rows = c.nodes.map(n => n.row), w = Math.max(...xs) + 140, h = (Math.max(...rows) + 1) * 46 + 20;
  const by = Object.fromEntries(c.nodes.map(n => [n.id, n]));
  const P = n => [n.x + 60, n.row * 46 + 26];
  const e = c.nodes.flatMap(n => n.deps.map(d => { const a = P(by[d]), b = P(n); return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#bbb"/>`; })).join("");
  const v = c.nodes.map(n => { const [x, y] = P(n); return `<g><circle cx="${x}" cy="${y}" r="5" fill="#1f5fa8"/><text x="${x + 8}" y="${y + 4}" font-size="10">${esc(n.label)}</text></g>`; }).join("");
  return `<svg class="dagsvg" viewBox="0 0 ${w + 120} ${h}">${e}${v}</svg>`;
}
function dev(tab) {
  app.className = "page wide dev";
  tab = tab || "overview";
  const tabs = ["overview", "registry", "dag", "workorders", "prompts", "planner", "specs", "evidence", "export"];
  let body = "";
  if (tab === "overview") {
    const cnt = {}; D.modules.forEach(m => { const k = m.module_type + " / " + m.validation_status; cnt[k] = (cnt[k] || 0) + 1; });
    body = `<h2>Overview</h2><p>app_version ${esc(D.app_version)} · built ${esc(D.built_at)} · modules ${D.modules.length} · topics ${D.dag.topics.length} · capabilities ${D.dag.capabilities.length} · connections ${D.dag.connections.length} · legacy DAG nodes ${D.legacy_nodes.reduce((a, c) => a + c.nodes.length, 0)}</p>
      <table><tr><th>module_type / validation_status</th><th>count</th></tr>${Object.entries(cnt).sort().map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join("")}</table>
      <h3>Capability taxonomy</h3><table><tr><th>id</th><th>title</th><th>why</th></tr>${D.dag.capabilities.map(c => `<tr><td>${esc(c.id)}</td><td>${esc(c.title)}</td><td>${esc(c.why)}</td></tr>`).join("")}</table>
      <h3>Topic hierarchy</h3><table><tr><th>group</th><th>topics</th></tr>${D.ui.topic_groups.map(([g, ids]) => `<tr><td>${esc(g)}</td><td>${ids.map(i => esc(i + " — " + TOPIC[i])).join("<br>")}</td></tr>`).join("")}</table>`;
  } else if (tab === "registry") {
    body = `<h2>Module registry</h2><table><tr><th>module_id</th><th>type</th><th>level</th><th>title</th><th>topics</th><th>capabilities</th><th>prereqs</th><th>min core+ext</th><th>status</th><th>provenance</th></tr>
      ${D.modules.map(m => `<tr><td><a href="#/m/${m.module_id}">${esc(m.module_id)}</a></td><td>${esc(m.module_type)}</td><td>${esc(m.learning_level)}</td><td>${esc(m.title)}</td><td>${esc(m.topic_ids.join(", "))}</td><td>${esc((m.capability_ids || []).join(", "))}</td><td>${esc(m.prerequisite_ids.join(", "))}</td><td>${minutes(m)}+${extMinutes(m)}</td><td>${esc(m.validation_status)}</td><td>${esc(JSON.stringify(m.provenance || {}))}</td></tr>`).join("")}</table>`;
  } else if (tab === "dag") {
    body = `<h2>Connection Bank — topic graph (final scope)</h2>${dagSvg()}
      <h3>Connection definitions</h3><table><tr><th>id</th><th>from</th><th>to</th><th>type</th><th>student-facing</th><th>why</th></tr>${D.dag.connections.map(c => `<tr><td>${esc(c.id)}</td><td>${esc(c.from_topic)}</td><td>${esc(c.to_topic)}</td><td>${esc(c.type)}</td><td>${c.student_facing}</td><td>${esc(c.why)}</td></tr>`).join("")}</table>
      <h3>Module prerequisite edges (${D.dag.module_prereq_edges.length})</h3><pre>${esc(D.dag.module_prereq_edges.map(e => e[0] + " -> " + e[1]).join("\n"))}</pre>
      <h2>Legacy midterm DAG (preserved, ${D.legacy_nodes.reduce((a, c) => a + c.nodes.length, 0)} nodes)</h2>
      ${D.legacy_nodes.map(c => `<h3>${esc(c.title)} (${esc(c.notes || "")})</h3>${legacySvg(c)}<details><summary>Node content (${c.nodes.length})</summary><table><tr><th>id</th><th>label</th><th>kind</th><th>src</th><th>deps</th><th>statement</th></tr>${c.nodes.map(n => `<tr><td>${esc(n.id)}</td><td>${esc(n.label)}</td><td>${esc(n.kind)}</td><td>${esc(n.src)}</td><td>${esc(n.deps.join(", "))}</td><td>${esc(n.st)}</td></tr>`).join("")}</table></details>`).join("")}`;
  } else if (tab === "workorders") {
    body = `<h2>Work Order definitions</h2><p>Each module is a Work Order with: id, title, objective, prerequisites, time budget, core, exercises, solutions, extension, completion criteria, AI prompt, sources. Master Quiz levels embed exercises and solutions problem-by-problem inside core.</p>
      <table><tr><th>id</th><th>objective</th><th>core</th><th>exercises</th><th>solutions</th><th>extension</th><th>done-when</th><th>AI prompt</th><th>sources</th></tr>${D.modules.map(m => `<tr><td><a href="#/m/${m.module_id}">${esc(m.module_id)}</a></td>${["objective", "core_content", "exercises", "solutions", "extension_content", "completion_criteria", "standalone_prompt", "source_references"].map(k => `<td>${m[k] ? (k === "objective" ? esc(m[k]) : "✓ " + Math.round(String(m[k]).length / 100) / 10 + "k") : (m.module_type === "master_quiz" && (k === "exercises" || k === "solutions") && m.core_content ? "in core" : "—")}</td>`).join("")}</tr>`).join("")}</table>`;
  } else if (tab === "prompts") {
    body = `<h2>Master prompts & standalone AI prompts</h2><details open><summary>master_prompt.md (product spec)</summary><pre>${esc(D.specs.master_prompt)}</pre></details><details><summary>Content round brief</summary><pre>${esc(D.specs.content_brief)}</pre></details>
      ${D.modules.filter(m => m.standalone_prompt).map(m => `<details><summary>${esc(m.module_id)}</summary><pre>${esc(m.standalone_prompt)}</pre></details>`).join("")}`;
  } else if (tab === "planner") {
    const st = plannerState(), pl = currentPlan();
    body = `<h2>Planner</h2><p>Current state and plan (this device):</p><pre>${esc(JSON.stringify({ state: st, plan: pl, next: nextId() }, null, 1))}</pre>
      <h3>Diagnostic definition</h3><pre>${esc(JSON.stringify(D.diagnostic, null, 1))}</pre><h3>Planner specification (Chat)</h3><pre>${esc(D.specs.planner_spec)}</pre>`;
  } else if (tab === "specs") {
    body = `<h2>Specs</h2><h3>modules_brief.txt (planner registry input)</h3><pre>${esc(D.specs.module_brief)}</pre><h3>UI text</h3><pre>${esc(JSON.stringify(D.ui, null, 1))}</pre>`;
  } else if (tab === "evidence") {
    body = `<h2>Evidence subsystem</h2><p>consent: ${esc(EV.consent)} · events on this device: ${EV.count}</p><h3>Data dictionary</h3><pre>${esc(JSON.stringify(window.EVIDENCE_DICTIONARY, null, 1))}</pre><h3>Daily snapshots (this device)</h3><pre>${esc(JSON.stringify(EV.snapshots, null, 1))}</pre>`;
  } else if (tab === "export") {
    body = `<h2>Machine-readable exports</h2><div class="row">
      <button class="btn small" data-x="registry">registry.json</button><button class="btn small" data-x="dag">dag.json</button><button class="btn small" data-x="legacy">legacy_dag_full.json</button>
      <button class="btn small" data-x="diag">diagnostic.json</button><button class="btn small" data-x="all">everything.json</button></div>
      <p>Or read <code>window.DATA</code> in the console. Schema: modules[] {module_id, module_type, title, topic_ids, capability_ids, prerequisite_ids, connection_ids?, learning_level, learning_objectives, estimated_time, core_content (HTML), core_content_md, exercises, solutions, extension_content, completion_criteria, standalone_prompt, source_references, validation_status, version, provenance}.</p>`;
  }
  app.innerHTML = `<div class="banner">This page was not designed for humans. It is designed for you and your favorite AI.</div>
    <p>${tabs.map(t => `<a href="#/dev/${t}">[${t}]</a>`).join(" ")} · <a href="#/">back to student mode</a></p>${body}`;
  app.querySelectorAll("[data-x]").forEach(b => b.onclick = () => {
    const x = b.dataset.x, strip = m => { const o = { ...m }; return o; };
    if (x === "registry") download("registry.json", D.modules.map(strip));
    if (x === "dag") download("dag.json", D.dag);
    if (x === "legacy") download("legacy_dag_full.json", D.legacy_nodes);
    if (x === "diag") download("diagnostic.json", D.diagnostic);
    if (x === "all") download("everything.json", D);
  });
}

/* ---------- topic tree: one column in course order, old-hub skill-tree style ---------- */
let _TT = null;
const TTget = () => _TT || (_TT = (() => {
  const T = D.dag.topics, ids = T.map(t => t.id), deps = Object.fromEntries(ids.map(i => [i, new Set()]));
  const tid = m => { const r = /^quiz_(.+)_l1$/.exec(m); return r && deps[r[1]] ? r[1] : null; };
  D.dag.module_prereq_edges.forEach(([f, t]) => { const a = tid(f), b = tid(t); if (a && b && a !== b) deps[b].add(a); });
  D.dag.connections.filter(c => c.type === "prerequisite" && deps[c.to_topic] && deps[c.from_topic]).forEach(c => deps[c.to_topic].add(c.from_topic));
  const out = Object.fromEntries(ids.map(i => [i, new Set()])); ids.forEach(i => deps[i].forEach(d => out[d].add(i)));
  const walk = (start, g) => { const s = new Set(), st = [...g[start]]; while (st.length) { const x = st.pop(); if (!s.has(x)) { s.add(x); st.push(...g[x]); } } return s; };
  const bands = [["Discrete & Computability", 0, 4], ["Foundations of Probability", 4, 10], ["Multivariate, Bounds & Processes", 10, 17]];
  return { T, ids, deps, out, anc: i => walk(i, deps), desc: i => walk(i, out), bands };
})());
function topicMap() {
  const TT = TTget();
  const lit = id => { const m = MOD[`quiz_${id}_l1`]; return !!(m && isDone(m.module_id)); };
  const node = t => `<li class="tm3-n" data-id="${t.id}"><button class="tm3-b" type="button" aria-pressed="false">${lit(t.id) ? `<span class="tm3-ok" aria-label="Level 1 done">✓</span>` : ""}<span>${esc(t.title)}</span></button><a class="tm3-go" href="#/m/quiz_${t.id}_l1" aria-label="Open ${esc(t.title)}">→</a></li>`;
  return `<div class="tm3" id="tm3">${TT.bands.map(([, a, b]) => `<ol class="tm3-band">${TT.T.slice(a, b).map(node).join("")}</ol>`).join("")}</div>`;
}
function wireTopicMap() {
  const TT = TTget(), root = document.getElementById("tm3"); if (!root) return;
  const dist = id => { const d = { [id]: 0 }, q = [id]; while (q.length) { const x = q.shift(); TT.deps[x].forEach(p => { if (d[p] == null) { d[p] = d[x] + 1; q.push(p); } }); } return d; };
  let cur = null;
  const paint = id => { cur = id; const d = id ? dist(id) : {};
    root.querySelectorAll(".tm3-n").forEach(n => { const k = d[n.dataset.id]; n.dataset.lv = k == null ? "" : String(Math.min(k, 4)); n.querySelector(".tm3-b").setAttribute("aria-pressed", String(k === 0)); }); };
  root.querySelectorAll(".tm3-b").forEach(b => b.addEventListener("click", () => { const id = b.parentElement.dataset.id; paint(cur === id ? null : id); }));
  document.addEventListener("keydown", e => { if (e.key === "Escape" && cur) paint(null); });
}

route();
}
(async function () {
  try {
    const r = await fetch("data.json", { cache: "no-cache" }); window.DATA = await r.json();
  } catch (e) { document.getElementById("app").innerHTML = "<p>Could not load the review data. Please reload.</p>"; return; }
  BOOT();
})();

