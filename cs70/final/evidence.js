/* Opt-in evidence collection (master_prompt §11). Off by default; nothing leaves the device unless the student opts in.
   - Local: append-only event log in localStorage (never overwritten, only appended), hash-chained with SHA-256.
   - Daily snapshot: once per calendar day, a snapshot {date, n_events, last_hash, sha256(events)} is appended.
   - Remote (only with consent "share"): events are mirrored to the artifact db under evidence/<viewer>/events/<seq>.
   Hashes prove the log was not altered after the fact on this device; they do NOT prove self-reported answers are true. */
(function () {
  const KEY = "cs70-final-evidence-v1";
  const PID_KEY = "cs70-final-pid";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } };
  let E = load() || { consent: "none", consent_at: null, events: [], snapshots: [], pending: [] };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(E)); } catch (e) {} };
  const pid = () => {
    let p = localStorage.getItem(PID_KEY);
    if (!p) { p = "p_" + (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)); localStorage.setItem(PID_KEY, p); }
    return p;
  };
  async function sha256(s) {
    if (!(window.crypto && crypto.subtle)) return "unavailable";
    const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
  }
  let chain = Promise.resolve();
  let dbp = null;
  function db() {
    if (!dbp) dbp = (window.claude && window.claude.use) ? window.claude.use("db").catch(() => null) : Promise.resolve(null);
    return dbp;
  }
  async function pushRemote() {
    if (E.consent !== "share" || !E.pending.length) return;
    const d = await db(); if (!d) return;
    let uid = null;
    try { const u = await window.claude.use("user"); uid = u && await u.id(); } catch (e) {}
    if (!uid) return;
    while (E.pending.length) {
      const ev = E.pending[0];
      try { await d.collection("evidence/" + uid + "/events").doc(String(ev.seq).padStart(6, "0")).set(ev); }
      catch (e) { return; }
      E.pending.shift(); save();
    }
  }
  function log(type, payload) {
    if (E.consent === "none") return Promise.resolve();
    chain = chain.then(async () => {
      const prev = E.events.length ? E.events[E.events.length - 1].hash : "GENESIS";
      const ev = { seq: E.events.length, pid: pid(), type, payload: payload || {}, ts: new Date().toISOString(),
                   app_version: (window.DATA && DATA.app_version) || "?", prev_hash: prev };
      ev.hash = await sha256(prev + JSON.stringify([ev.seq, ev.pid, ev.type, ev.payload, ev.ts, ev.app_version]));
      E.events.push(ev); E.pending.push(ev);
      const day = ev.ts.slice(0, 10);
      if (!E.snapshots.length || E.snapshots[E.snapshots.length - 1].date !== day) {
        const snap = { date: day, n_events: E.events.length, last_hash: ev.hash, sha256_events: await sha256(JSON.stringify(E.events)) };
        E.snapshots.push(snap);
      }
      save();
      pushRemote();
    });
    return chain;
  }
  async function setConsent(level) {
    const before = E.consent;
    E.consent = level; E.consent_at = new Date().toISOString(); save();
    if (level !== "none") await log("consent_changed", { from: before, to: level });
    if (level === "share") { E.pending = E.events.slice(); save(); pushRemote(); }
  }
  async function exportAll() {
    const body = { data_dictionary: window.EVIDENCE_DICTIONARY, consent: E.consent, consent_at: E.consent_at, pid: localStorage.getItem(PID_KEY),
                   events: E.events, snapshots: E.snapshots, exported_at: new Date().toISOString(), app_version: window.DATA && DATA.app_version };
    body.manifest_sha256 = await sha256(JSON.stringify({ events: E.events, snapshots: E.snapshots }));
    return body;
  }
  function erase() { localStorage.removeItem(KEY); E = { consent: "none", consent_at: null, events: [], snapshots: [], pending: [] }; save(); }
  window.EVIDENCE_DICTIONARY = {
    pid: "Random pseudonymous id generated on this device; not linked to name or email.",
    seq: "Event sequence number on this device (append-only).",
    type: "onboarding_initial | module_opened | core_completed | extension_completed | paused | replan | feedback | outcome_self_report | consent_changed",
    "payload.passedTopics": "Self-reported topic quizzes already passed at onboarding (self-report, not verified).",
    "payload.synthesisPassed": "Self-reported number of synthesis questions already passed (self-report).",
    "payload.hoursAvailable": "Self-reported study hours.",
    "payload.module_id": "Module the event refers to (observed usage).",
    "payload.minutes": "Minutes between opening the module and marking it complete (observed, includes idle time).",
    "payload.text": "Free-text feedback (optional, student-written).",
    "payload.outcome": "Self-reported final exam outcome per topic / synthesis (self-report, not verified).",
    ts: "ISO timestamp from the student's device clock (not independently verified).",
    app_version: "Build version of the app that recorded the event.",
    prev_hash: "SHA-256 of the previous event (hash chain).",
    hash: "SHA-256(prev_hash + event fields). Detects later tampering of a device's log; does not prove truth of content.",
    categories: { self_reported: ["onboarding_initial", "outcome_self_report", "feedback"], observed_usage: ["module_opened", "core_completed", "extension_completed", "paused"],
                  independently_verified: [], causal_estimates: "None computed in-app. See analysis/README.md: a DID needs a comparison group and parallel-trend assumptions not available here." },
    missing_data: "Students who never opt in produce no records; students who opt in may stop at any point; outcome reports are optional. Missingness is not random."
  };
  window.Evidence = { log, setConsent, exportAll, erase, get consent() { return E.consent; }, get count() { return E.events.length; }, get snapshots() { return E.snapshots; } };
})();
