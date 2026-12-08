/* Simulator Standards Planner — app logic.
   Content and numbers live in config.js; this file only reads them. */
(function () {
  "use strict";
  const C = window.SIMTOOL;
  const TIERS = { core: "Must do", important: "Should do", optional: "Nice to have" };
  const TIER_ORDER = ["core", "important", "optional"];
  const TEST_MODE = new URLSearchParams(location.search).has("test");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

  const state = {
    screen: "intro",      // intro | question | report | budget | budgetReport | done
    qid: null,            // current question id
    answers: {},
    returnTo: null,       // screen to return to after an edit
    budgetFits: null,     // true | false | null
    budget: null,         // number
    costOverrides: {},    // item id -> the user's own cost
    test: { started: null, events: [], edits: 0 }
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------------- rules ---------------- */
  /* An answer is one option id, or a list of ids for a multi-select question. */
  const asList = (v) => (Array.isArray(v) ? v : v ? [v] : []);
  const isAnswered = (v) => asList(v).length > 0;
  function matches(when, answers) {
    if (!when) return true;
    return Object.keys(when).every((k) => asList(answers[k]).some((v) => when[k].includes(v)));
  }
  function visibleQuestions(answers) {
    return C.QUESTIONS.filter((q) => matches(q.showIf, answers));
  }
  function questionById(id) { return C.QUESTIONS.find((q) => q.id === id); }
  function optionLabel(qid, oid, field = "short") {
    const q = questionById(qid);
    return asList(oid).map((id) => { const o = q && q.options.find((x) => x.id === id); return o ? o[field] : ""; })
      .filter(Boolean).join(" + ");
  }
  function allAnswered(answers) {
    return visibleQuestions(answers).every((q) => isAnswered(answers[q.id]));
  }
  function pruneHidden(answers) {
    const vis = new Set(visibleQuestions(answers).map((q) => q.id));
    Object.keys(answers).forEach((k) => { if (!vis.has(k)) delete answers[k]; });
  }

  function buildPlan(answers) {
    const items = C.RECOMMENDATIONS.filter((r) => matches(r.when, answers)).map((r) => {
      let tier = r.tier;
      (r.tierWhen || []).forEach((tw) => { if (matches(tw.when, answers)) tier = tw.tier; });
      const base = typeof r.cost === "number" ? r.cost : 0;
      const edited = Object.prototype.hasOwnProperty.call(state.costOverrides, r.id);
      return { ...r, tier, dropped: false, base, edited, amount: edited ? state.costOverrides[r.id] : base };
    });
    recomputeUpkeep(items);
    return items;
  }
  const round10 = (v) => Math.round(v / 10) * 10;
  function recomputeUpkeep(items) {
    const hw = items.filter((i) => !i.dropped && C.HARDWARE_CATEGORIES.includes(i.category));
    const share = C.ASSUMPTIONS.upkeepShareOfHardware;
    items.forEach((i) => {
      if (i.cost !== "upkeep") return;
      i.base = round10(hw.reduce((s, h) => s + h.amount, 0) * share);
      if (!i.edited) i.amount = i.base;
      i.hwRange = [hw.reduce((s, h) => s + itemRange(h)[0], 0) * share, hw.reduce((s, h) => s + itemRange(h)[1], 0) * share].map(round10);
    });
  }
  /* Low and high estimate for one item. A number the user typed has no range. */
  function itemRange(i) {
    const A = C.ASSUMPTIONS;
    if (i.edited) return [i.amount, i.amount];
    if (i.range) return i.range;
    if (i.cost === "upkeep") return i.hwRange || [i.amount, i.amount];
    if (i.participants) return [i.participants * A.incentiveLow, i.participants * A.incentiveHigh];
    if (!i.amount) return [0, 0];
    return [round10(i.amount * A.rangeLow), round10(i.amount * A.rangeHigh)];
  }
  function totalRange(items) {
    return items.filter((i) => !i.dropped).reduce((r, i) => { const [lo, hi] = itemRange(i); return [r[0] + lo, r[1] + hi]; }, [0, 0]);
  }
  const rangeText = ([lo, hi]) => (lo === hi ? money.format(lo) : `${money.format(lo)}–${money.format(hi)}`);
  const total = (items) => items.filter((i) => !i.dropped).reduce((s, i) => s + i.amount, 0);

  /* Lowest budget a plan can run on: its must-do (core) items, which are never dropped. */
  const coreItems = (answers) => buildPlan(answers).filter((i) => i.tier === "core" && i.amount > 0);
  const minimumBudget = (answers) => coreItems(answers).reduce((s, i) => s + i.amount, 0);
  /* Lowest budget for ANY plan: must-do items every plan includes, whatever the answers. */
  const absoluteFloor = () => buildPlan({}).filter((i) => !i.when && i.tier === "core")
    .reduce((s, i) => s + i.amount, 0);
  /* Split a set of items into building, testing, and standards money. */
  function costSplit(items) {
    const s = { build: 0, testing: 0, standards: 0 };
    items.filter((i) => !i.dropped).forEach((i) => {
      if (i.category === "testing") s.testing += i.amount;
      else if (i.category === "standards") s.standards += i.amount;
      else s.build += i.amount;
    });
    return s;
  }
  function splitText(items) {
    const s = costSplit(items);
    const parts = [`Building ${money.format(s.build)}`, `Testing ${money.format(s.testing)}`];
    if (s.standards) parts.push(`Standards ${money.format(s.standards)}`);
    return parts.join(" · ");
  }
  const refNames = (refs) => refs.map((k) => C.REFERENCES[k] && C.REFERENCES[k].short).filter(Boolean).join(", ");

  function classifyBudget(b) {
    return C.BUDGET_LEVELS.find((l) => b < l.below) || C.BUDGET_LEVELS[C.BUDGET_LEVELS.length - 1];
  }
  function levelRangeText(level) {
    const i = C.BUDGET_LEVELS.indexOf(level);
    const lo = i > 0 ? C.BUDGET_LEVELS[i - 1].below : 0;
    if (level.below === Infinity) return `${money.format(lo)} or more`;
    if (lo === 0) return `under ${money.format(level.below)}`;
    return `${money.format(lo)} to ${money.format(level.below)}`;
  }

  function fitToBudget(answers, budget) {
    const items = buildPlan(answers);
    const level = classifyBudget(budget);
    items.forEach((i) => { if (!level.keep.includes(i.tier) && i.amount > 0) { i.dropped = true; i.dropReason = "level"; } });
    recomputeUpkeep(items);
    // Still over? Drop non-core items with a cost: lowest tier first, most expensive first.
    let guard = 0;
    while (total(items) > budget && guard++ < 50) {
      const cand = items.filter((i) => !i.dropped && i.tier !== "core" && i.amount > 0)
        .sort((a, b) => TIER_ORDER.indexOf(b.tier) - TIER_ORDER.indexOf(a.tier) || b.amount - a.amount)[0];
      if (!cand) break;
      cand.dropped = true; cand.dropReason = "fit";
      recomputeUpkeep(items);
    }
    return { items, level, fits: total(items) <= budget };
  }

  /* ---------------- test-mode logging ---------------- */
  function log(type, detail = {}) {
    if (!TEST_MODE) return;
    if (!state.test.started) state.test.started = Date.now();
    state.test.events.push({ t: ((Date.now() - state.test.started) / 1000).toFixed(1), type, ...detail });
  }

  /* ---------------- navigation ---------------- */
  function go(screen, qid = null) {
    state.screen = screen; state.qid = qid;
    log("screen", { screen, question: qid });
    render();
    const stage = $("#stage");
    if (stage) { stage.focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" }); }
  }
  function startQuestions() { go("question", visibleQuestions(state.answers)[0].id); }
  function nextAfter(qid) {
    const vis = visibleQuestions(state.answers);
    const firstEmpty = vis.find((q) => !state.answers[q.id]);
    if (state.returnTo) {
      if (firstEmpty) return go("question", firstEmpty.id);
      const back = state.returnTo; state.returnTo = null; return go(back);
    }
    const idx = vis.findIndex((q) => q.id === qid);
    const next = vis.slice(idx + 1).find(() => true);
    if (next) return go("question", next.id);
    if (firstEmpty) return go("question", firstEmpty.id);
    go("report");
  }
  function choose(qid, oid) {
    const q = questionById(qid);
    if (q.multi) return toggle(q, oid);
    const changed = state.answers[qid] && state.answers[qid] !== oid;
    if (changed) state.test.edits++;
    state.answers[qid] = oid;
    pruneHidden(state.answers);
    if (changed) { state.budgetFits = null; state.budget = null; }
    log("answer", { question: qid, answer: oid, changed: !!changed });
    renderStage(true);
    setTimeout(() => nextAfter(qid), reduceMotion ? 0 : 260);
  }
  /* Multi-select: "Not sure" clears the others; any other answer clears "Not sure". */
  function toggle(q, oid) {
    let list = asList(state.answers[q.id]).slice();
    const had = list.length > 0;
    if (oid === "unsure") list = list.includes("unsure") ? [] : ["unsure"];
    else {
      list = list.filter((v) => v !== "unsure");
      list = list.includes(oid) ? list.filter((v) => v !== oid) : list.concat(oid);
      list.sort((x, y) => q.options.findIndex((o) => o.id === x) - q.options.findIndex((o) => o.id === y));
    }
    if (list.length) state.answers[q.id] = list; else delete state.answers[q.id];
    if (had) { state.test.edits++; state.budgetFits = null; state.budget = null; }
    log("answer", { question: q.id, answer: list, changed: had });
    $("#path").innerHTML = renderPath();
    renderStage(true);
  }
  function continueMulti() {
    if (!isAnswered(state.answers[state.qid])) return;
    nextAfter(state.qid);
  }

  function editQuestion(qid) {
    if (["report", "budget", "budgetReport", "done"].includes(state.screen)) state.returnTo = "report";
    log("edit-open", { question: qid });
    go("question", qid);
  }

  /* ---------------- rendering: decision path ---------------- */
  function renderPath() {
    const vis = visibleQuestions(state.answers);
    const nodes = vis.map((q) => {
      const ans = state.answers[q.id];
      const current = state.screen === "question" && state.qid === q.id;
      const cls = ["node", ans ? "is-done" : "", current ? "is-current" : "", q.showIf ? "is-branch" : ""].join(" ");
      const label = ans ? optionLabel(q.id, ans) : "";
      const clickable = ans || current;
      return `<li class="${cls}">
        <button class="node-btn" ${clickable ? "" : "disabled"} data-edit="${q.id}" aria-current="${current ? "step" : "false"}">
          <span class="node-mark" aria-hidden="true"></span>
          <span class="node-text"><span class="node-q">${esc(shortQ(q))}</span>${label ? `<span class="node-a">${esc(label)}</span>` : ""}</span>
        </button></li>`;
    }).join("");
    const done = allAnswered(state.answers);
    const planCls = ["node", "node-end", ["report", "done"].includes(state.screen) ? "is-current" : "", done && !["report", "done"].includes(state.screen) ? "is-done" : ""].join(" ");
    const budgetCls = ["node", "node-end", ["budget", "budgetReport"].includes(state.screen) ? "is-current" : "", state.budgetFits !== null && !["budget", "budgetReport"].includes(state.screen) ? "is-done" : ""].join(" ");
    return `<ol class="path-list">${nodes}
      <li class="${planCls}"><button class="node-btn" data-goto="report" ${done ? "" : "disabled"}><span class="node-mark" aria-hidden="true"></span><span class="node-text"><span class="node-q">Your plan</span></span></button></li>
      <li class="${budgetCls}"><button class="node-btn" data-goto="budget" ${done ? "" : "disabled"}><span class="node-mark" aria-hidden="true"></span><span class="node-text"><span class="node-q">Budget check</span>${state.budget ? `<span class="node-a">${money.format(state.budget)}</span>` : state.budgetFits ? `<span class="node-a">Fits</span>` : ""}</span></button></li>
    </ol>`;
  }
  function shortQ(q) {
    return { learner: "Learners", purpose: "Purpose", build: "Build type", base: "Existing manikin?", skill: "Skill", realism: "Realism", feedback: "Feedback" }[q.id] || q.title;
  }

  /* ---------------- rendering: screens ---------------- */
  function introHTML() {
    return `<div class="intro">
      <h1 class="intro-title">Plan a medical training simulator in six questions</h1>
      <p class="intro-lede">Answer six multiple-choice questions about what you are building. You get a one-page plan that lists the standards to follow, why each one matters, and a cost estimate. Then you can fit the plan to your budget.</p>
      <div class="intro-row">
        <div class="intro-main">
          <div class="intro-actions">
            <button class="btn btn-primary" data-act="start">Start</button>
            <button class="btn btn-quiet" data-act="example">See an example: neonatal PPV trainer</button>
          </div>
          <p class="intro-fine">Takes about two minutes. Costs are planning estimates, not quotes, and you can change any of them.</p>
        </div>
        ${teamHTML()}
      </div>
    </div>`;
  }

  function teamHTML() {
    const t = C.TEAM;
    if (!t || !t.members || !t.members.length) return "";
    return `<aside class="team-card" aria-label="Team">
      <p class="team-label">Built by</p>
      <p class="team-name">${esc(t.name)}</p>
      <ul class="team-list">${t.members.map(m => `<li>${esc(m)}</li>`).join("")}</ul>
    </aside>`;
  }

  function questionHTML(qid) {
    const vis = visibleQuestions(state.answers);
    const q = questionById(qid);
    const idx = vis.findIndex((x) => x.id === qid);
    const coreCount = C.QUESTIONS.filter((x) => !x.showIf).length;
    const stepText = q.showIf ? "Follow-up question" : `Question ${vis.filter((x) => !x.showIf).findIndex((x) => x.id === qid) + 1} of ${coreCount}`;
    const keys = "abcdefg";
    const role = q.multi ? "checkbox" : "radio";
    const opts = q.options.map((o, i) => {
      const sel = asList(state.answers[qid]).includes(o.id);
      return `<button class="opt ${q.multi ? "opt-multi" : ""} ${o.id === "unsure" ? "opt-unsure" : ""} ${sel ? "is-selected" : ""}" role="${role}" aria-checked="${sel}" data-q="${qid}" data-o="${o.id}">
        <span class="opt-inner"><span class="opt-key" aria-hidden="true">${keys[i].toUpperCase()}</span>
        <span class="opt-text"><span class="opt-label">${esc(o.label)}</span><span class="opt-hint">${esc(o.hint)}</span></span></span></button>`;
    }).join("");
    const backBtn = idx > 0 ? `<button class="btn btn-quiet" data-act="back">Back</button>` : `<button class="btn btn-quiet" data-act="home">Back</button>`;
    const returnBtn = state.returnTo && allAnswered(state.answers) ? `<button class="btn btn-quiet" data-act="return">Back to plan</button>` : "";
    const continueBtn = q.multi ? `<button class="btn btn-primary" data-act="continue" ${isAnswered(state.answers[qid]) ? "" : "disabled"}>Continue</button>` : "";
    const tipText = q.multi
      ? `Tip: press ${keys.slice(0, q.options.length).toUpperCase().split("").join(", ")} to select, Enter to continue`
      : `Tip: press ${keys.slice(0, q.options.length).toUpperCase().split("").join(", ")} to answer`;
    return `<div class="question">
      <p class="q-step">${stepText}</p>
      <h2 class="q-title" id="q-title">${esc(q.title)}</h2>
      <p class="q-help">${esc(q.help)}</p>
      <div class="opts" role="${q.multi ? "group" : "radiogroup"}" aria-labelledby="q-title">${opts}</div>
      <div class="q-nav">${continueBtn}${backBtn}${returnBtn}<span class="q-tip">${tipText}</span></div>
    </div>`;
  }

  function reportTitle(answers) {
    const b = C.TITLE_PARTS.build[answers.build] || "Training simulator";
    const skills = asList(answers.skill);
    const s = skills.length > 1 ? "for several skills" : C.TITLE_PARTS.skill[skills[0]] || "";
    return `${b} ${s}`.trim();
  }

  /* A term with a short explanation on hover, focus, or tap. */
  function tip(label, key, cls = "") {
    const text = C.GLOSSARY && C.GLOSSARY[key];
    if (!text) return esc(label);
    return `<span class="tip ${cls}" tabindex="0">${esc(label)}<span class="tip-box" role="tooltip">${esc(text)}</span></span>`;
  }
  /* Escape text, then add explanations to known terms such as "human factors". */
  const withTips = (s) => esc(s).replace(/human factors/i, (m) => tip(m, "human-factors"));

  function rulerHTML(items, budget) {
    const t = total(items);
    const top = Math.max(t, budget || 0, 500);
    const step = top <= 2500 ? 500 : top <= 6000 ? 1000 : top <= 15000 ? 2500 : 5000;
    const scale = Math.ceil((top * 1.08) / step) * step;
    const byCat = {};
    items.filter((i) => !i.dropped && i.amount > 0).forEach((i) => { byCat[i.category] = (byCat[i.category] || 0) + i.amount; });
    const order = Object.keys(C.CATEGORIES).filter((k) => byCat[k]);
    const segs = order.map((k) => `<span class="seg" style="width:${(byCat[k] / scale) * 100}%;background:${C.CATEGORIES[k].color}" title="${esc(C.CATEGORIES[k].label)}: ${money.format(byCat[k])}"></span>`).join("");
    const ticks = [];
    for (let v = 0; v <= scale; v += step) ticks.push(`<span class="tick" style="left:${(v / scale) * 100}%"><span>${v >= 1000 ? "$" + (v / 1000) + "k" : "$" + v}</span></span>`);
    const bp = budget ? Math.min(budget / scale, 1) : 0;
    const flagCls = bp > 0.72 ? "flag-end" : bp < 0.18 ? "flag-start" : "";
    const marker = budget ? `<span class="budget-mark ${flagCls}" style="left:${bp * 100}%"><span class="budget-flag">Your budget ${money.format(budget)}</span></span>` : "";
    const legend = order.map((k) => `<li><span class="sw" style="background:${C.CATEGORIES[k].color}"></span>${esc(C.CATEGORIES[k].label)} <b>${money.format(byCat[k])}</b></li>`).join("");
    return `<div class="ruler" role="img" aria-label="Cost breakdown totaling ${money.format(t)}${budget ? `, budget ${money.format(budget)}` : ""}">
        <div class="ruler-track">${segs}</div>${marker}
        <div class="ruler-ticks">${ticks.join("")}</div>
      </div>
      <ul class="legend">${legend}</ul>`;
  }

  function sheetHTML({ items, kind, budget, level, banner }) {
    const refOrder = [];
    const addRef = (k) => { if (!refOrder.includes(k) && C.REFERENCES[k]) refOrder.push(k); };
    TIER_ORDER.forEach((tier) => items.filter((i) => i.tier === tier).forEach((i) => {
      i.refs.forEach(addRef); if (i.dropped && i.swapTo) i.swapTo.refs.forEach(addRef);
      if (i.freeAlt) i.freeAlt.refs.forEach(addRef);
    }));
    const refNo = (k) => refOrder.indexOf(k) + 1;
    const refChips = (refs) => refs.filter((k) => C.REFERENCES[k]).map((k) => `<a class="ref-chip" href="#ref-${kind}-${refNo(k)}" title="${esc(C.REFERENCES[k].title)}">${refNo(k)}</a>`).join("");

    const groups = TIER_ORDER.map((tier) => {
      const list = items.filter((i) => i.tier === tier);
      if (!list.length) return "";
      const rows = list.map((i) => {
        let dropNote = "";
        if (i.dropped) {
          dropNote = i.swapTo
            ? `<p class="drop-note">Swapped to fit budget: ${esc(i.swapTo.title)} ${refChips(i.swapTo.refs)}</p>`
            : `<p class="drop-note">Dropped to fit budget. Add back when funding allows.</p>`;
        }
        const tw = typeof i.tierWhy === "object" ? i.tierWhy[i.tier] : i.tierWhy;
        const tierLine = tw ? `<p class="item-tier"><b>${TIERS[i.tier]} because</b> ${esc(tw)}</p>` : "";
        let basisLine = "";
        if (i.edited) {
          basisLine = `<p class="item-basis"><span class="basis-tag basis-user">Your number</span> Our estimate was ${money.format(i.base)}${i.base ? ` (likely ${rangeText(itemRange({ ...i, edited: false, amount: i.base }))})` : ""}. <button class="link-btn no-print" data-reset-cost="${i.id}">Use our estimate</button></p>`;
        } else if (i.amount > 0 || i.basis) {
          const src = i.basisType === "source";
          const r = itemRange(i);
          const shops = (i.priceAt || []).map((k) => C.VENDORS[k]).filter(Boolean)
            .map((v) => `<a href="${esc(v.url)}" target="_blank" rel="noopener">${esc(v.name)}</a>`).join(", ");
          basisLine = `<p class="item-basis">${tip(src ? "From a source" : "Team estimate", src ? "source" : "team", "basis-tag " + (src ? "basis-source" : "basis-team"))} ${esc(i.basis || "")}${r[0] !== r[1] ? ` ${tip("Likely " + rangeText(r) + ".", "range")}` : ""}${shops ? ` <span class="shops">Check prices: ${shops}.</span>` : ""}</p>`;
        }
        const freeAlt = i.freeAlt ? `<p class="free-alt"><b>Free option:</b> ${esc(i.freeAlt.title)} ${refChips(i.freeAlt.refs)}<br><span>${esc(i.freeAlt.adds)}</span></p>` : "";
        const paid = i.refs.length && i.refs.every((k) => C.REFERENCES[k] && C.REFERENCES[k].access === "paid") ? ` ${tip("Paid standard", "paid", "paid-flag")}` : "";
        const showInput = !(i.dropped && i.swapTo);
        const costCell = showInput
          ? `<label class="cost-edit ${i.edited ? "is-edited" : ""}"><span class="sr-only">Cost of: ${esc(i.title)}</span><span aria-hidden="true">$</span><input class="cost-input" data-cost="${i.id}" inputmode="numeric" autocomplete="off" value="${i.amount}" title="Type your own cost"></label>${!i.amount && !i.edited ? `<small>${tip("No direct cost", "no-cost", "tip-right")}</small>` : ""}`
          : `<s>${money.format(i.amount)}</s> $0`;
        return `<li class="item tier-${i.tier} ${i.dropped ? "is-dropped" : ""}">
          <div class="item-body"><p class="item-title">${withTips(i.title)}${paid}</p><p class="item-why">${withTips(i.why)} <span class="item-refs">${refChips(i.refs)}</span></p>${tierLine}${basisLine}${freeAlt}${dropNote}</div>
          <div class="item-cost">${costCell}</div></li>`;
      }).join("");
      return `<section class="tier-group tier-${tier}"><h3 class="tier-head">${tip(TIERS[tier], tier, "tier-badge")}<span class="tier-count">${list.filter((i) => !i.dropped).length} of ${list.length}</span></h3><ol class="items">${rows}</ol></section>`;
    }).join("");

    const refs = refOrder.map((k, n) => {
      const r = C.REFERENCES[k];
      return `<li id="ref-${kind}-${n + 1}"><span class="ref-n">${n + 1}</span><span><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title)}</a>. ${esc(r.publisher)}, ${esc(r.date)}. ${tip(r.access === "paid" ? "Paid" : r.access === "free" ? "Free" : "Library", r.access, "access access-" + r.access)}</span></li>`;
    }).join("");

    const chips = visibleQuestions(state.answers).map((q) => `<li><button class="answer-chip" data-edit="${q.id}" title="Change: ${esc(q.title)}">${esc(optionLabel(q.id, state.answers[q.id]))}</button></li>`).join("");
    const unsureCount = visibleQuestions(state.answers).filter((q) => asList(state.answers[q.id]).includes("unsure")).length;
    const t = total(items);
    const today = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

    return `<article class="sheet sheet-${kind} ${items.length + (kind === "budget" && budget != null && total(items) > budget ? 4 : 0) >= 17 ? "sheet-dense" : ""}" aria-label="${kind === "budget" ? "Budget plan" : "Full plan"}">
      <div class="sheet-tab">${kind === "budget" ? (total(items) > budget ? "Budget too low" : `Budget plan: ${esc(level.name)} budget`) : "Full plan"}</div>
      <header class="sheet-head">
        <h2 class="sheet-title">${esc(reportTitle(state.answers))}</h2>
        <p class="sheet-date">${today}</p>
      </header>
      <ul class="answer-chips" aria-label="Your answers (select one to change it)">${chips}</ul>
      ${banner || ""}
      <section class="cost-block">
        <div class="cost-figure"><span class="cost-label">${kind === "budget" ? (t > budget ? "Lowest possible cost" : "Budget plan cost") : "Estimated cost"}</span><strong class="cost-num">${money.format(t)}</strong>
        <span class="cost-range">${tip("Likely " + rangeText(totalRange(items)), "range")}</span>
        <span class="cost-split">${splitText(items)}</span>
        <span class="cost-sub">${kind === "budget" ? `Your budget: ${money.format(budget)} (${esc(level.name)}, ${levelRangeText(level)})` : "Planning estimate following every recommendation"}</span></div>
        <div class="cost-ruler">${rulerHTML(items, budget)}</div>
      </section>
      ${methodHTML()}
      ${paidNote(items)}
      ${unsureCount ? `<p class="partial-note">You answered “Not sure” ${unsureCount === 1 ? "once" : unsureCount + " times"}. Those answers add a first step instead of a cost, so the estimate may rise once you decide.</p>` : ""}
      <div class="groups">${groups}</div>
      <section class="refs"><h3>References</h3><ol class="ref-list">${refs}</ol></section>
      <p class="fine">Costs are team planning estimates for parts, test incentives, and paid standards, unless marked as your number or from a source. Incentives are estimates; your IRB sets the actual amount. Costs exclude your team’s time. Simulator Standards Planner, DESCI 599, University of Michigan.</p>
    </article>`;
  }

  /* How the numbers were made: shown on screen and in the PDF. */
  function methodHTML() {
    const A = C.ASSUMPTIONS;
    const shops = Object.values(C.VENDORS).map((v) => `<a href="${esc(v.url)}" target="_blank" rel="noopener">${esc(v.name)}</a> (${esc(v.sells)})`).join("; ");
    const reset = Object.keys(state.costOverrides).length ? ` <button class="link-btn no-print" data-act="reset-costs">Use all our estimates again</button>` : "";
    return `<div class="method"><p><b>How these costs were estimated.</b> Items marked <i>Team estimate</i> are rough numbers from our team for typical parts. They are not prices we looked up and not quotes. Items marked <i>From a source</i> come from the cited paper or price list. The likely range is a rule we set: ${Math.round(A.rangeLow * 100)}% to ${Math.round(A.rangeHigh * 100)}% of our estimate, because what you pay depends on where you buy, new or used, and what you already own. Testing ranges run from $${A.incentiveLow} to $${A.incentiveHigh} per participant, because your IRB sets incentives.</p>
      <p><b>Check prices for your build:</b> ${shops}. <span class="no-print">Then type your real price over any cost below; totals and the budget plan update.</span>${reset}</p></div>`;
  }

  function paidNote(items) {
    const paid = [];
    items.forEach((i) => i.refs.forEach((k) => { const r = C.REFERENCES[k]; if (r && r.access === "paid" && !paid.includes(r.short)) paid.push(r.short); }));
    if (!paid.length) return "";
    return `<p class="paid-note">This plan draws on ${paid.length} ${tip(paid.length > 1 ? "paid standards" : "paid standard", "paid")} (${esc(paid.join(", "))}). You do not need to buy them to start: each item gives the main point, and items list a free option where one exists.</p>`;
  }

  function reportScreenHTML() {
    const items = buildPlan(state.answers);
    const fitsBanner = state.screen === "done"
      ? `<div class="banner banner-ok"><p><b>This plan fits your budget.</b> Download it and share it with your team.</p></div>` : "";
    const next = state.screen === "done"
      ? `<button class="btn btn-quiet" data-act="to-budget">Change budget answer</button>`
      : `<button class="btn btn-primary" data-act="to-budget">Next: check against my budget</button>`;
    return `${sheetHTML({ items, kind: "full", banner: fitsBanner })}
      <div class="report-actions no-print">
        <button class="btn btn-ink" data-act="download" data-kind="full">Download PDF</button>
        ${next}
        <button class="btn btn-quiet" data-act="restart">Start over</button>
      </div>${TEST_MODE && state.screen === "done" ? feedbackHTML() : ""}`;
  }

  function budgetHTML() {
    const t = total(buildPlan(state.answers));
    const chips = C.BUDGET_CHIPS.map((v) => `<button class="chip" data-budget="${v}">${money.format(v)}</button>`).join("");
    const showForm = state.budgetFits === false;
    return `<div class="budget">
      <p class="q-step">Budget check</p>
      <h2 class="q-title">Does ${money.format(t)} fit your budget?</h2>
      <p class="q-help">That is the cost of following every recommendation in your full plan. The lowest budget this plan can run on is ${money.format(minimumBudget(state.answers))}, the cost of its must-do items.</p>
      <div class="yn" role="radiogroup" aria-label="Does the plan fit your budget?">
        <button class="opt ${state.budgetFits === true ? "is-selected" : ""}" role="radio" aria-checked="${state.budgetFits === true}" data-act="fits-yes"><span class="opt-inner"><span class="opt-text"><span class="opt-label">Yes, it fits</span><span class="opt-hint">Keep the full plan</span></span></span></button>
        <button class="opt ${showForm ? "is-selected" : ""}" role="radio" aria-checked="${showForm}" data-act="fits-no"><span class="opt-inner"><span class="opt-text"><span class="opt-label">No, I have less</span><span class="opt-hint">Show me what to keep</span></span></span></button>
      </div>
      ${showForm ? `<form class="budget-form" novalidate>
        <label for="budget-input" class="budget-label">What is your budget?</label>
        <div class="money-input"><span aria-hidden="true">$</span><input id="budget-input" inputmode="numeric" autocomplete="off" placeholder="e.g. 1500" value="${state.budget || ""}" aria-describedby="budget-level"></div>
        <div class="chips">${chips}</div>
        <p id="budget-level" class="budget-level" aria-live="polite"></p>
        <button class="btn btn-primary" type="submit">Make my budget plan</button>
      </form>` : ""}
      <div class="q-nav"><button class="btn btn-quiet" data-act="to-report">Back to plan</button></div>
    </div>`;
  }

  function tooLowHTML(budget) {
    const min = minimumBudget(state.answers);
    const floor = absoluteFloor();
    const core = coreItems(state.answers);
    const testing = core.filter((i) => i.category === "testing");
    const building = core.filter((i) => i.category !== "testing");
    const sum = (list) => list.reduce((s, i) => s + i.amount, 0);
    const row = (i) => `<li><span>${esc(i.title)}${i.refs.length ? ` <em>(${esc(refNames(i.refs))})</em>` : ""}</span><b>${money.format(i.amount)}</b></li>`;
    const tips = [];
    if (state.answers.base === "new" || state.answers.base === "unsure") tips.push("start from an existing manikin or trainer");
    if (state.answers.build === "xr") tips.push("try a screen-based version first");
    if (state.answers.purpose === "assess") tips.push("use it for practice first and add testing later");
    if (state.answers.realism === "high") tips.push("lower realism to what the task needs");
    if (asList(state.answers.skill).includes("location")) tips.push("check whether a simpler sensor can show placement");
    if (asList(state.answers.skill).length > 1) tips.push("start with the one skill that matters most");
    const headline = budget < floor
      ? `${money.format(budget)} is below what any simulator plan needs. The lowest budget for this plan is ${money.format(min)}.`
      : `${money.format(budget)} is not enough for this plan. The lowest budget that works is ${money.format(min)}.`;
    const floorNote = budget < floor
      ? `<p>Whatever you answer, every plan includes a formative usability test and a pilot test before learners use the simulator. Those two alone come to about ${money.format(floor)} in participant incentives, so no plan can go below that.</p>` : "";
    return `<div class="banner banner-warn banner-min" role="alert">
      <p class="min-head"><b>${headline}</b></p>
      ${floorNote}
      <p class="min-why">The minimum is set by the must-do items. The tool never drops these, because the standards and studies below call for them.</p>
      ${testing.length ? `<p class="min-group">Testing the standards require: <b>${money.format(sum(testing))}</b></p><ul class="min-list">${testing.map(row).join("")}</ul>` : ""}
      ${building.length ? `<p class="min-group">Building what you described: <b>${money.format(sum(building))}</b></p><ul class="min-list">${building.map(row).join("")}</ul>` : ""}
      <p class="min-note">Testing costs are participant incentives at $${C.ASSUMPTIONS.incentivePerParticipant} each. This is an estimate: your IRB sets the actual amount, and it may be lower or none. If you already own parts or know your real prices, type them over the costs below; the minimum updates.</p>
      <p>${tips.length ? `To lower the minimum, you could ${tips.join(", or ")}. Select an answer above to change it.` : "To lower the minimum, select an answer above and pick a simpler build, sensor, or feedback option, or plan a smaller first version."}</p>
    </div>`;
  }

  function budgetReportHTML() {
    const full = total(buildPlan(state.answers));
    const { items, level, fits } = fitToBudget(state.answers, state.budget);
    const dropped = items.filter((i) => i.dropped);
    const coreCost = items.filter((i) => i.tier === "core").reduce((s, i) => s + i.amount, 0);
    let banner;
    if (fits) {
      banner = `<div class="banner"><p><b>Your best case is the full plan at ${money.format(full)}.</b> For ${money.format(state.budget)}, this plan keeps every must-do item and ${dropped.length ? `sets aside ${dropped.length} item${dropped.length > 1 ? "s" : ""} (grayed out below)` : "drops nothing"}. Focus on the items that remain and add the rest back when funding allows.</p></div>`;
    } else {
      banner = tooLowHTML(state.budget);
    }
    return `${sheetHTML({ items, kind: "budget", budget: state.budget, level, banner })}
      <div class="report-actions no-print">
        <button class="btn btn-ink" data-act="download" data-kind="budget">Download PDF</button>
        <button class="btn btn-quiet" data-act="to-report">See full plan</button>
        <button class="btn btn-quiet" data-act="to-budget">Try a different budget</button>
        <button class="btn btn-quiet" data-act="restart">Start over</button>
      </div>${TEST_MODE ? feedbackHTML() : ""}`;
  }

  function feedbackHTML() {
    const scale = [1, 2, 3, 4, 5, 6, 7].map((n) => `<label class="scale-pt"><input type="radio" name="ease" value="${n}"><span>${n}</span></label>`).join("");
    return `<section class="test-card no-print" aria-label="Test session feedback">
      <h3>Test session: quick feedback</h3>
      <fieldset class="scale"><legend>How easy was this to use? (1 = very hard, 7 = very easy)</legend>${scale}</fieldset>
      <label class="tf">What helped most?<textarea id="fb-liked" rows="2"></textarea></label>
      <label class="tf">What was confusing or missing?<textarea id="fb-confusing" rows="2"></textarea></label>
      <button class="btn btn-ink" data-act="export-log">Download session log</button>
    </section>`;
  }

  /* ---------------- render ---------------- */
  function renderStage(selectionOnly) {
    const stage = $("#stage");
    let html = "";
    if (state.screen === "intro") html = introHTML();
    else if (state.screen === "question") html = questionHTML(state.qid);
    else if (state.screen === "report" || state.screen === "done") html = reportScreenHTML();
    else if (state.screen === "budget") html = budgetHTML();
    else if (state.screen === "budgetReport") html = budgetReportHTML();
    stage.innerHTML = html;
    stage.dataset.screen = state.screen;
    if (!selectionOnly) stage.classList.remove("is-settled"), void stage.offsetWidth, stage.classList.add("is-settled");
    if (state.screen === "budget") wireBudgetForm();
  }
  function render() {
    $("#path").innerHTML = renderPath();
    document.body.dataset.screen = state.screen;
    renderStage(false);
  }

  function wireBudgetForm() {
    const form = $(".budget-form"); if (!form) return;
    const input = $("#budget-input"); const out = $("#budget-level");
    const parse = () => Number(String(input.value).replace(/[^0-9.]/g, ""));
    const update = () => {
      const v = parse();
      if (!v) { out.textContent = ""; return; }
      const lvl = classifyBudget(v);
      const min = minimumBudget(state.answers);
      out.classList.toggle("is-low", v < min);
      out.textContent = v < min
        ? `${money.format(v)} is below this plan’s minimum of ${money.format(min)}. The next screen shows which must-do items set that minimum.`
        : `${money.format(v)} is a ${lvl.name.toLowerCase()} budget (${levelRangeText(lvl)}).`;
    };
    input.addEventListener("input", update); update();
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = parse();
      if (!v || v <= 0) { out.textContent = "Enter your budget in dollars, for example 1500."; input.focus(); return; }
      state.budget = Math.round(v);
      log("budget", { amount: state.budget, level: classifyBudget(state.budget).name });
      go("budgetReport");
    });
    if (!state.budget) input.focus();
  }

  /* ---------------- events ---------------- */
  document.addEventListener("click", (e) => {
    const el = e.target.closest("button, a.ref-chip"); if (!el) return;
    if (el.matches("a.ref-chip")) return; // native anchor jump
    if (el.dataset.o) return choose(el.dataset.q, el.dataset.o);
    if (el.dataset.edit) return editQuestion(el.dataset.edit);
    if (el.dataset.goto) return go(el.dataset.goto === "budget" ? "budget" : (state.budgetFits === true ? "done" : "report"));
    if (el.dataset.resetCost) { delete state.costOverrides[el.dataset.resetCost]; log("cost-reset", { item: el.dataset.resetCost }); return renderStage(true); }
    if (el.dataset.budget) { const i = $("#budget-input"); i.value = el.dataset.budget; i.dispatchEvent(new Event("input")); return; }
    switch (el.dataset.act) {
      case "start": log("start"); return startQuestions();
      case "continue": return continueMulti();
      case "reset-costs": state.costOverrides = {}; log("cost-reset", { item: "all" }); return renderStage(true);
      case "example": state.answers = JSON.parse(JSON.stringify(C.EXAMPLE_ANSWERS)); pruneHidden(state.answers); log("example"); return go("report");
      case "back": { const vis = visibleQuestions(state.answers); const i = vis.findIndex((q) => q.id === state.qid); return go("question", vis[i - 1].id); }
      case "home": return go("intro");
      case "return": { const r = state.returnTo || "report"; state.returnTo = null; return go(r); }
      case "to-budget": return go("budget");
      case "to-report": return go(state.budgetFits === true ? "done" : "report");
      case "fits-yes": state.budgetFits = true; state.budget = null; log("budget", { fits: true }); return go("done");
      case "fits-no": state.budgetFits = false; return renderStage(true);
      case "download": return download(el.dataset.kind);
      case "restart": state.answers = {}; state.costOverrides = {}; state.budget = null; state.budgetFits = null; state.returnTo = null; log("restart"); return go("intro");
      case "export-log": return exportLog();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.target.matches && e.target.matches(".cost-input") && e.key === "Enter") { e.preventDefault(); e.target.blur(); return; }
    if (state.screen !== "question" || e.metaKey || e.ctrlKey || e.altKey) return;
    if (/input|textarea/i.test(document.activeElement.tagName)) return;
    const q = questionById(state.qid);
    if (q.multi && e.key === "Enter" && !/button/i.test(document.activeElement.tagName)) { e.preventDefault(); return continueMulti(); }
    const i = "abcdefg".indexOf(e.key.toLowerCase());
    if (i >= 0 && q.options[i]) { e.preventDefault(); choose(q.id, q.options[i].id); }
  });
  /* A cost the user types replaces our estimate for that item. Empty restores ours. */
  document.addEventListener("change", (e) => {
    const input = e.target.closest && e.target.closest(".cost-input"); if (!input) return;
    const id = input.dataset.cost;
    const raw = String(input.value).replace(/[^0-9.]/g, "");
    if (raw === "") delete state.costOverrides[id];
    else state.costOverrides[id] = Math.max(0, Math.round(Number(raw)));
    log("cost-edit", { item: id, value: raw === "" ? null : state.costOverrides[id] });
    const y = window.scrollY;
    renderStage(true);
    window.scrollTo(0, y);
  });

  function download(kind) {
    log("download", { kind });
    const old = document.title;
    document.title = kind === "budget" ? "Simulator plan (budget)" : "Simulator plan (full)";
    window.print();
    setTimeout(() => { document.title = old; }, 500);
  }
  function exportLog() {
    const ease = (document.querySelector('input[name="ease"]:checked') || {}).value || null;
    const data = {
      tool: "Simulator Standards Planner", exportedAt: new Date().toISOString(),
      totalSeconds: state.test.started ? ((Date.now() - state.test.started) / 1000).toFixed(1) : null,
      answerChanges: state.test.edits, answers: state.answers, costOverrides: state.costOverrides, budget: state.budget, budgetFits: state.budgetFits,
      ease, liked: ($("#fb-liked") || {}).value || "", confusing: ($("#fb-confusing") || {}).value || "",
      events: state.test.events
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `session-${Date.now()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ---------------- boot ---------------- */
  if (TEST_MODE) {
    document.body.classList.add("test-mode");
    const badge = $("#test-badge");
    if (badge) {
      badge.hidden = false;
      setInterval(() => {
        if (!state.test.started) return;
        const s = Math.floor((Date.now() - state.test.started) / 1000);
        badge.textContent = `Test session ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      }, 1000);
    }
  }
  render();
})();
