/* Planner: authored by Chat (work/planner_spec.md §3), copied verbatim by the agent. */
// ============================================================================
// Constants & Tuning Parameters (all explicitly tied to ASSUMPTIONS 1–7)
// ============================================================================
const CONSERVATIVE_BUFFER = 1.25;   // ASSUMPTION 1
const BASE_TOPIC_EV = 1.0;          // ASSUMPTION 4
const UNLOCK_L1_BONUS = 0.15;       // ASSUMPTION 4
const SYNTH_FEED_BONUS = 0.05;      // ASSUMPTION 4
const SYNTH_CHAIN_EV = 2.0;         // ASSUMPTION 2
const TIE_EPS = 0.005;              // ASSUMPTION 6

const ALL_TOPICS = [
  "stable_matching", "countability", "computability", "counting",
  "probability_spaces", "conditional_prob_bayes", "independence_product_rule",
  "inclusion_exclusion_union_bound", "random_variables_discrete_dist",
  "expectation_linearity", "joint_dist_independence_rvs", "variance",
  "covariance_correlation", "concentration_inequalities_lln",
  "continuous_distributions", "gaussian_clt", "markov_chains"
];

const GENESIS_CORE_PRIMERS = [
  "genesis_01_abstraction",
  "genesis_02_recognition",
  "genesis_03_connection"
];

const GENESIS_CAP_MAP = {
  genesis_01_abstraction: ["abstraction"],
  genesis_02_recognition: ["recognition"],
  genesis_03_connection: ["composition"],
  genesis_04_derivation: ["derivation"],
  genesis_05_proof: ["formalization"],
  genesis_06_verification: ["verification"],
  genesis_07_rest: []
};

// ============================================================================
// Registry Parser (parses modules_brief.txt verbatim)
// ============================================================================
function parseRegistry(briefText) {
  const registry = new Map();
  for (const rawLine of briefText.trim().split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const [id, type, level, timeStr, topicsStr, preStr] = line.split("|");
    const [coreMin, extMin] = timeStr.split("+").map(Number);
    const topics = topicsStr ? topicsStr.split(",").filter(Boolean) : [];
    const prereqs = preStr && preStr.startsWith("pre:")
      ? preStr.slice(4).split(",").filter(Boolean)
      : [];
    registry.set(id, { id, type, level, coreMin, extMin, topics, prereqs });
  }
  return registry;
}

// ============================================================================
// Helpers: Conservative Time, Capability Affinity, Preference Score, Closures
// ============================================================================
// EVAL-001 r2: single time source = module.student_estimated_minutes (author core x 1.25), attached by attachEstimates().
function conservativeMin(mod) {
  if (!Number.isFinite(mod.studentMin)) throw new Error("Missing student_estimated_minutes for " + mod.id);
  return mod.studentMin;
}
function attachEstimates(registry, modules) {
  const byId = new Map(modules.map(m => [m.module_id, m])), missing = [];
  for (const [id, r] of registry) { const m = byId.get(id); if (m && Number.isFinite(m.student_estimated_minutes)) r.studentMin = m.student_estimated_minutes; else missing.push(id); }
  return missing;
}

function buildTopicToCapabilities(registry) {
  const map = new Map();
  for (const mod of registry.values()) {
    if (mod.type === "capability") {
      const capId = mod.id.replace(/^cap_mod_/, "");
      for (const topic of mod.topics) {
        if (!map.has(topic)) map.set(topic, new Set());
        map.get(topic).add(capId);
      }
    }
  }
  return map;
}

function preferenceScore(mod, preferences, topicToCaps) {
  const caps = new Set();
  if (mod.type === "capability") {
    caps.add(mod.id.replace(/^cap_mod_/, ""));
  } else if (mod.type === "genesis") {
    for (const c of (GENESIS_CAP_MAP[mod.id] || [])) caps.add(c);
  } else {
    for (const topic of mod.topics) {
      for (const c of (topicToCaps.get(topic) || [])) caps.add(c);
    }
    if (mod.type === "proof") caps.add("formalization");
  }
  if (caps.size === 0) return 0;
  let sum = 0;
  for (const c of caps) sum += (preferences[c] || 0);
  return sum / caps.size; // average preference across associated capabilities
}

function buildInitialSatisfied(state) {
  const satisfied = new Set(state.completedModules);
  // ASSUMPTION 3: passed topic satisfies L1 prereq, not L2
  for (const topic of state.passedTopics) {
    satisfied.add(`quiz_${topic}_l1`);
  }
  return satisfied;
}

function arePrereqsSatisfied(mod, satisfied) {
  return mod.prereqs.every(p => satisfied.has(p));
}

/**
 * Returns topologically ordered list of unmet prereqs + targetId itself.
 * Siblings are deterministically ordered by (coreMin asc, pref desc, id asc).
 */
function getUnmetClosure(targetId, satisfied, registry, preferences, topicToCaps) {
  const ordered = [];
  const visiting = new Set();

  function dfs(id) {
    if (satisfied.has(id) || visiting.has(id)) return;
    visiting.add(id);
    const mod = registry.get(id);
    const sortedPrereqs = [...mod.prereqs].sort((a, b) => {
      const ma = registry.get(a), mb = registry.get(b);
      if (ma.studentMin !== mb.studentMin) return ma.studentMin - mb.studentMin;
      const pa = preferenceScore(ma, preferences, topicToCaps);
      const pb = preferenceScore(mb, preferences, topicToCaps);
      if (pa !== pb) return pb - pa;
      return a.localeCompare(b);
    });
    for (const pre of sortedPrereqs) dfs(pre);
    ordered.push(id);
  }

  dfs(targetId);
  return ordered;
}

function countDownstreamUnpassedL1(topic, unpassedSet, registry) {
  const startId = `quiz_${topic}_l1`;
  // Build reverse L1 adjacency on the fly
  const dependents = new Set();
  const queue = [startId];
  while (queue.length > 0) {
    const curr = queue.shift();
    for (const mod of registry.values()) {
      if (mod.type === "master_quiz" && mod.level === "Llevel_1_survival") {
        const t = mod.topics[0];
        if (unpassedSet.has(t) && mod.prereqs.includes(curr) && !dependents.has(t)) {
          dependents.add(t);
          queue.push(mod.id);
        }
      }
    }
  }
  return dependents.size;
}

function countSynthUsingTopic(topic, registry) {
  let count = 0;
  for (const mod of registry.values()) {
    if (mod.type === "synthesis" && mod.topics.includes(topic)) count++;
  }
  return count;
}

// ============================================================================
// Core Planner: plan(state, registry) -> { core, optional, meta }
// ============================================================================
function plan(state, registry) {
  const topicToCaps = buildTopicToCapabilities(registry);
  const V2 = Array.isArray(state.studyTopics);
  if (V2) state = { ...state, passedTopics: ALL_TOPICS.filter(t => !state.studyTopics.includes(t)), hoursAvailable: 1e6, spentMin: 0 };
  const virtualSatisfied = buildInitialSatisfied(state);
  if (V2) for (const id of registry.keys()) if (registry.get(id).type === "genesis") virtualSatisfied.add(id);
  const completedSet = new Set(state.completedModules);
  const skippedSet = new Set(state.skippedModules || []);

  const totalBudgetMin = Math.round(state.hoursAvailable * 60);
  const remainingBudgetMin = Math.max(0, totalBudgetMin - (state.spentMin || 0));

  const core = [];
  let usedMin = 0;

  // --------------------------------------------------------------------------
  // PHASE 1: Unpassed Topic L1 Retakes (ordered by EV / conservativeMin)
  // --------------------------------------------------------------------------
  const unpassedTopics = new Set(
    ALL_TOPICS.filter(t => !virtualSatisfied.has(`quiz_${t}_l1`))
  );

  let budgetExhaustedInPhase1 = false;

  while (unpassedTopics.size > 0) {
    // Only consider unpassed L1 modules whose prereqs are currently satisfied
    const readyL1 = [...unpassedTopics]
      .map(t => registry.get(`quiz_${t}_l1`))
      .filter(m => arePrereqsSatisfied(m, virtualSatisfied));

    if (readyL1.length === 0) break; // safety guard (DAG guarantees non-empty)

    readyL1.sort((a, b) => {
      const ta = a.topics[0], tb = b.topics[0];
      const evA = (
        BASE_TOPIC_EV +
        UNLOCK_L1_BONUS * countDownstreamUnpassedL1(ta, unpassedTopics, registry) +
        SYNTH_FEED_BONUS * countSynthUsingTopic(ta, registry)
      ) / conservativeMin(a);

      const evB = (
        BASE_TOPIC_EV +
        UNLOCK_L1_BONUS * countDownstreamUnpassedL1(tb, unpassedTopics, registry) +
        SYNTH_FEED_BONUS * countSynthUsingTopic(tb, registry)
      ) / conservativeMin(b);

      if (Math.abs(evA - evB) > TIE_EPS) return evB - evA;

      // Preference weight tie-breaker (ASSUMPTION 6)
      const prefA = preferenceScore(a, state.preferences, topicToCaps);
      const prefB = preferenceScore(b, state.preferences, topicToCaps);
      if (prefA !== prefB) return prefB - prefA;

      return a.id.localeCompare(b.id);
    });

    const pick = readyL1[0];
    const cost = conservativeMin(pick);

    // Minimum-one-task rule: if brand-new session with tiny budget, still allow 1 task
    const canFit = (usedMin + cost <= remainingBudgetMin) ||
                   (core.length === 0 && (state.spentMin || 0) === 0);

    if (!canFit) {
      budgetExhaustedInPhase1 = true;
      break;
    }

    core.push(pick.id);
    virtualSatisfied.add(pick.id);
    unpassedTopics.delete(pick.topics[0]);
    usedMin += cost;
  }

  // --------------------------------------------------------------------------
  // PHASE 2: Genesis Primers + Synthesis Allocation
  // --------------------------------------------------------------------------
  const completedSynthCount = [...completedSet].filter(
    id => registry.get(id)?.type === "synthesis"
  ).length;
  let synthesisNeeded = V2 ? Math.max(0, (state.synthesisGoal || 0) - completedSynthCount)
                           : Math.max(0, 4 - state.synthesisPassed - completedSynthCount);

  // V2 (CD SYNTHESIS-002): official questions. Goal 1 -> 2 mocks, 2 -> all mocks, 3 -> + first 7 recommended finals, 4 -> + all recommended.
  // L2 reviews the mocks rely on come first (only for topics the student chose), then the questions in order.
  if (V2) {
    const official = k => [...registry.values()].filter(m => m.type === "synthesis" && m.level === "Lofficial_" + k);
    const g = state.synthesisGoal || 0, rec = official(1);
    const targets = g === 0 ? [] : [...official(0).slice(0, g === 1 ? 2 : 4), ...(g === 4 ? rec : g === 3 ? rec.slice(0, 7) : [])];
    const open = targets.filter(m => !completedSet.has(m.id) && !skippedSet.has(m.id));
    const add = id => { if (!virtualSatisfied.has(id)) { core.push(id); virtualSatisfied.add(id); usedMin += conservativeMin(registry.get(id)); } };
    for (const q of open) for (const p of q.prereqs) if (state.studyTopics.includes(registry.get(p).topics[0])) add(p);
    for (const q of open) add(q.id);
    synthesisNeeded = 0;
  }

  if (!budgetExhaustedInPhase1 && synthesisNeeded > 0) {
    const getIncompleteSynths = () =>
      [...registry.values()].filter(
        m => m.type === "synthesis" && !virtualSatisfied.has(m.id)
      );

    // 2A. Lightweight Genesis Primers (ASSUMPTION 5)
    // Only insert if each primer still leaves room for at least the cheapest synth chain.
    const synthCandidatesInit = getIncompleteSynths();
    if (!V2 && synthCandidatesInit.length > 0) {
      const cheapestSynthMin = Math.min(
        ...synthCandidatesInit.map(s =>
          getUnmetClosure(s.id, virtualSatisfied, registry, state.preferences, topicToCaps)
            .reduce((acc, id) => acc + conservativeMin(registry.get(id)), 0)
        )
      );

      for (const genId of GENESIS_CORE_PRIMERS) {
        if (virtualSatisfied.has(genId)) continue;
        const genMod = registry.get(genId);
        if (!arePrereqsSatisfied(genMod, virtualSatisfied)) continue;
        const genCost = conservativeMin(genMod);
        if (usedMin + genCost + cheapestSynthMin <= remainingBudgetMin) {
          core.push(genId);
          virtualSatisfied.add(genId);
          usedMin += genCost;
        }
      }
    }

    // 2B. Iterative Synthesis Chain Selection (recomputed dynamically for shared prereqs)
    while (synthesisNeeded > 0) {
      const candidates = getIncompleteSynths().map(s => {
        const closure = getUnmetClosure(
          s.id, virtualSatisfied, registry, state.preferences, topicToCaps
        );
        const closureMin = closure.reduce(
          (acc, id) => acc + conservativeMin(registry.get(id)), 0
        );
        const avgPref = closure.reduce(
          (acc, id) => acc + preferenceScore(registry.get(id), state.preferences, topicToCaps), 0
        ) / closure.length;
        const evPerMin = SYNTH_CHAIN_EV / closureMin;
        return { synth: s, closure, closureMin, avgPref, evPerMin };
      });

      if (candidates.length === 0) break;

      candidates.sort((a, b) => {
        if (Math.abs(a.evPerMin - b.evPerMin) > TIE_EPS) return b.evPerMin - a.evPerMin;
        if (a.avgPref !== b.avgPref) return b.avgPref - a.avgPref;
        return a.synth.id.localeCompare(b.synth.id);
      });

      const budgetLeft = remainingBudgetMin - usedMin;
      const fitting = candidates.filter(c => c.closureMin <= budgetLeft);

      if (fitting.length > 0) {
        const best = fitting[0];
        for (const id of best.closure) {
          core.push(id);
          virtualSatisfied.add(id);
        }
        usedMin += best.closureMin;
        synthesisNeeded--;
      } else {
        // No full synthesis chain fits: schedule the highest-leverage fitting prefix
        // (L2 / connection ramp) of the best chain if time permits.
        const best = candidates[0];
        let addedAny = false;
        for (const id of best.closure) {
          const cost = conservativeMin(registry.get(id));
          const allowFirst = (core.length === 0 && (state.spentMin || 0) === 0);
          if (usedMin + cost <= remainingBudgetMin || allowFirst) {
            core.push(id);
            virtualSatisfied.add(id);
            usedMin += cost;
            addedAny = true;
            if (allowFirst && usedMin > remainingBudgetMin) break;
          } else {
            break;
          }
        }
        if (!addedAny) break;
        break; // partial ramp completes the core budget
      }
    }
  }

  // --------------------------------------------------------------------------
  // PHASE 3: Optional Exploration List (Surplus Time — Never Obligation)
  // --------------------------------------------------------------------------
  const optional = [];
  const optSatisfied = new Set(virtualSatisfied);
  const remainingPool = new Set(
    [...registry.keys()].filter(
      id => !optSatisfied.has(id) && !completedSet.has(id) && !skippedSet.has(id)
    )
  );

  const TYPE_EXPLORATION_TIE = {
    master_quiz: 1, // unbudgeted L1s get top boost below; L2/L3 rank after curiosity modules
    capability: 5,
    synthesis: 4,
    connection: 3,
    proof: 3,
    genesis: 2
  };

  while (remainingPool.size > 0) {
    const readyOpt = [...remainingPool]
      .map(id => registry.get(id))
      .filter(m => arePrereqsSatisfied(m, optSatisfied));

    if (readyOpt.length === 0) break;

    readyOpt.sort((a, b) => {
      // Unpassed L1s that didn't fit in core budget surface first in optional
      const aUrgentL1 = (a.type === "master_quiz" && a.level === "Llevel_1_survival") ? 1 : 0;
      const bUrgentL1 = (b.type === "master_quiz" && b.level === "Llevel_1_survival") ? 1 : 0;
      if (aUrgentL1 !== bUrgentL1) return bUrgentL1 - aUrgentL1;

      // Primary optional ranking: student preference weights (ASSUMPTION 6)
      const prefA = preferenceScore(a, state.preferences, topicToCaps);
      const prefB = preferenceScore(b, state.preferences, topicToCaps);
      if (Math.abs(prefA - prefB) > TIE_EPS) return prefB - prefA;

      // Secondary: enrichment type affinity, then shorter coreMin, then id
      const typeDiff = (TYPE_EXPLORATION_TIE[b.type] || 0) - (TYPE_EXPLORATION_TIE[a.type] || 0);
      if (typeDiff !== 0) return typeDiff;
      if (a.studentMin !== b.studentMin) return a.studentMin - b.studentMin;
      return a.id.localeCompare(b.id);
    });

    const pick = readyOpt[0];
    optional.push(pick.id);
    optSatisfied.add(pick.id);
    remainingPool.delete(pick.id);
  }

  // Early-finish detection (ASSUMPTION 7)
  const allUnpassedL1Done = ALL_TOPICS.every(t => buildInitialSatisfied(state).has(`quiz_${t}_l1`));
  const allNeededSynthDone = Math.max(0, 4 - state.synthesisPassed - completedSynthCount) === 0;
  const earlyFinish = allUnpassedL1Done && allNeededSynthDone;

  if (V2) weaveGenesis(core, state, registry, completedSet, skippedSet);
  return {
    core,
    optional: V2 ? optional.filter(id => registry.get(id).type !== "genesis") : optional,
    meta: {
      earlyFinish,
      coreEstimatedMin: usedMin,
      remainingBudgetMin
    }
  };
}

// All seven Genesis articles are fixed plan content (CD 2026-12-10): Day 1 first, Day 7 last,
// Days 2-6 spread evenly by cumulative academic study time. Completed articles are not re-added.
function weaveGenesis(core, state, registry, completedSet, skippedSet) {
  const G = [...registry.values()].filter(m => m.type === "genesis").map(m => m.id).sort();
  const todo = G.filter(id => !completedSet.has(id) && !skippedSet.has(id));
  if (!todo.length) return;
  const first = todo[0] === G[0] ? [todo.shift()] : [];
  const last = todo.length && todo[todo.length - 1] === G[G.length - 1] ? [todo.pop()] : [];
  const acad = core.splice(0, core.length);
  const total = acad.reduce((a, id) => a + conservativeMin(registry.get(id)), 0);
  const marks = todo.map((_, j) => total * (j + 1) / (todo.length + 1));
  let t = 0, k = 0;
  core.push(...first);
  for (const id of acad) {
    while (k < todo.length && t >= marks[k]) core.push(todo[k++]);
    core.push(id); t += conservativeMin(registry.get(id));
  }
  while (k < todo.length) core.push(todo[k++]);
  core.push(...last);
}

// ============================================================================
// Single-Task Selector: next(state) -> one module_id | null
// ============================================================================
let DEFAULT_REGISTRY = null; // initialized once at app boot via parseRegistry(...)

function next(state, registry = DEFAULT_REGISTRY) {
  const { core, optional, meta } = plan(state, registry);

  // Rule: show only the single current core task while core work remains
  if (core.length > 0) {
    return core[0];
  }

  // Early-finish / budget-reached rule: never force optional modules.
  // Return an optional module ONLY if the student explicitly opted into exploration.
  if (state.explorationMode && optional.length > 0) {
    return optional[0];
  }

  // Signals UI to display the calm "Core Complete / Session Complete" card
  // with an explicit opt-in button to start optional[0] or stop guilt-free.
  return null;
}

// ============================================================================
// Replanning Hook: call after every module completion
// ============================================================================
function completeModule(state, moduleId, actualMinutesSpent, didExtension, registry = DEFAULT_REGISTRY) {
  const nextState = {
    ...state,
    spentMin: (state.spentMin || 0) + Math.max(1, Math.round(actualMinutesSpent)),
    completedModules: [...state.completedModules, moduleId],
    completedExtensions: didExtension
      ? [...(state.completedExtensions || []), moduleId]
      : [...(state.completedExtensions || [])]
  };

  // Replan immediately using updated spentMin and satisfied prereqs.
  // - Faster than conservative estimate -> remainingBudgetMin expands (may finish early).
  // - Slower than conservative estimate -> tail modules gently move to optional (no warning).
  const replanned = plan(nextState, registry);
  return {
    state: nextState,
    plan: replanned,
    nextModuleId: next(nextState, registry)
  };
}


window.Planner = { parseRegistry, attachEstimates, plan, next, completeModule };
