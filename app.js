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
    test: { started: null, events: [], edits: 0 }
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------------- rules ---------------- */
  function matches(when, answers) {
    if (!when) return true;
    return Object.keys(when).every((k) => when[k].includes(answers[k]));
  }
  function visibleQuestions(answers) {
    return C.QUESTIONS.filter((q) => matches(q.showIf, answers));
  }
  function questionById(id) { return C.QUESTIONS.find((q) => q.id === id); }
  function optionLabel(qid, oid, field = "short") {
    const q = questionById(qid); const o = q && q.options.find((x) => x.id === oid);
    return o ? o[field] : "";
  }
  function allAnswered(answers) {
    return visibleQuestions(answers).every((q) => answers[q.id]);
  }
  function pruneHidden(answers) {
    const vis = new Set(visibleQuestions(answers).map((q) => q.id));
    Object.keys(answers).forEach((k) => { if (!vis.has(k)) delete answers[k]; });
  }

  function buildPlan(answers) {
    const items = C.RECOMMENDATIONS.filter((r) => matches(r.when, answers)).map((r) => {
      let tier = r.tier;
      (r.tierWhen || []).forEach((tw) => { if (matches(tw.when, answers)) tier = tw.tier; });
      return { ...r, tier, dropped: false, amount: typeof r.cost === "number" ? r.cost : 0 };
    });
    recomputeUpkeep(items);
    return items;
  }
  function recomputeUpkeep(items) {
    const hw = items.filter((i) => !i.dropped && C.HARDWARE_CATEGORIES.includes(i.category))
      .reduce((s, i) => s + i.amount, 0);
    items.forEach((i) => {
      if (i.cost === "upkeep") i.amount = Math.round((hw * C.ASSUMPTIONS.upkeepShareOfHardware) / 10) * 10;
    });
  }
  const total = (items) => items.filter((i) => !i.dropped).reduce((s, i) => s + i.amount, 0);

  /* Lowest budget a plan can run on: its must-do (core) items, which are never dropped. */
  const coreItems = (answers) => buildPlan(answers).filter((i) => i.tier === "core" && i.amount > 0);
  const minimumBudget = (answers) => coreItems(answers).reduce((s, i) => s + i.amount, 0);
  /* Lowest budget for ANY plan: must-do items every plan includes, whatever the answers. */
  const absoluteFloor = () => C.RECOMMENDATIONS.filter((r) => !r.when && r.tier === "core" && typeof r.cost === "number")
    .reduce((s, r) => s + r.cost, 0);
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
    const changed = state.answers[qid] && state.answers[qid] !== oid;
    if (changed) state.test.edits++;
    state.answers[qid] = oid;
    pruneHidden(state.answers);
    if (changed) { state.budgetFits = null; state.budget = null; }
    log("answer", { question: qid, answer: oid, changed: !!changed });
    renderStage(true);
    setTimeout(() => nextAfter(qid), reduceMotion ? 0 : 260);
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
          <p class="intro-fine">Takes about two minutes. Costs are planning estimates, not quotes.</p>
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
    const opts = q.options.map((o, i) => {
      const sel = state.answers[qid] === o.id;
      return `<button class="opt ${o.id === "unsure" ? "opt-unsure" : ""} ${sel ? "is-selected" : ""}" role="radio" aria-checked="${sel}" data-q="${qid}" data-o="${o.id}">
        <span class="opt-inner"><span class="opt-key" aria-hidden="true">${keys[i].toUpperCase()}</span>
        <span class="opt-text"><span class="opt-label">${esc(o.label)}</span><span class="opt-hint">${esc(o.hint)}</span></span></span></button>`;
    }).join("");
    const backBtn = idx > 0 ? `<button class="btn btn-quiet" data-act="back">Back</button>` : `<button class="btn btn-quiet" data-act="home">Back</button>`;
    const returnBtn = state.returnTo && allAnswered(state.answers) ? `<button class="btn btn-quiet" data-act="return">Back to plan</button>` : "";
    return `<div class="question">
      <p class="q-step">${stepText}</p>
      <h2 class="q-title" id="q-title">${esc(q.title)}</h2>
      <p class="q-help">${esc(q.help)}</p>
      <div class="opts" role="radiogroup" aria-labelledby="q-title">${opts}</div>
      <div class="q-nav">${backBtn}${returnBtn}<span class="q-tip">Tip: press ${keys.slice(0, q.options.length).toUpperCase().split("").join(", ")} to answer</span></div>
    </div>`;
  }

  function reportTitle(answers) {
    const b = C.TITLE_PARTS.build[answers.build] || "Training simulator";
    const s = C.TITLE_PARTS.skill[answers.skill] || "";
    return `${b} ${s}`.trim();
  }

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
        const amount = i.dropped && i.swapTo ? `<s>${money.format(i.amount)}</s> $0` : i.amount ? money.format(i.amount) : "No direct cost";
        return `<li class="item tier-${i.tier} ${i.dropped ? "is-dropped" : ""}">
          <div class="item-body"><p class="item-title">${esc(i.title)}</p><p class="item-why">${esc(i.why)} <span class="item-refs">${refChips(i.refs)}</span></p>${dropNote}</div>
          <div class="item-cost">${amount}${i.costNote ? `<small>${esc(i.costNote)}</small>` : ""}</div></li>`;
      }).join("");
      return `<section class="tier-group tier-${tier}"><h3 class="tier-head"><span class="tier-badge">${TIERS[tier]}</span><span class="tier-count">${list.filter((i) => !i.dropped).length} of ${list.length}</span></h3><ol class="items">${rows}</ol></section>`;
    }).join("");

    const refs = refOrder.map((k, n) => {
      const r = C.REFERENCES[k];
      return `<li id="ref-${kind}-${n + 1}"><span class="ref-n">${n + 1}</span><span><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title)}</a>. ${esc(r.publisher)}, ${esc(r.date)}. <em class="access access-${r.access}">${r.access === "paid" ? "Paid" : r.access === "free" ? "Free" : "Library"}</em></span></li>`;
    }).join("");

    const chips = visibleQuestions(state.answers).map((q) => `<li><button class="answer-chip" data-edit="${q.id}" title="Change: ${esc(q.title)}">${esc(optionLabel(q.id, state.answers[q.id]))}</button></li>`).join("");
    const unsureCount = visibleQuestions(state.answers).filter((q) => state.answers[q.id] === "unsure").length;
    const t = total(items);
    const today = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

    return `<article class="sheet sheet-${kind}" aria-label="${kind === "budget" ? "Budget plan" : "Full plan"}">
      <div class="sheet-tab">${kind === "budget" ? (total(items) > budget ? "Budget too low" : `Budget plan: ${esc(level.name)} budget`) : "Full plan"}</div>
      <header class="sheet-head">
        <h2 class="sheet-title">${esc(reportTitle(state.answers))}</h2>
        <p class="sheet-date">${today}</p>
      </header>
      <ul class="answer-chips" aria-label="Your answers (select one to change it)">${chips}</ul>
      ${banner || ""}
      <section class="cost-block">
        <div class="cost-figure"><span class="cost-label">${kind === "budget" ? (t > budget ? "Lowest possible cost" : "Budget plan cost") : "Estimated cost"}</span><strong class="cost-num">${money.format(t)}</strong>
        <span class="cost-split">${splitText(items)}</span>
        <span class="cost-sub">${kind === "budget" ? `Your budget: ${money.format(budget)} (${esc(level.name)}, ${levelRangeText(level)})` : "Planning estimate following every recommendation"}</span></div>
        <div class="cost-ruler">${rulerHTML(items, budget)}</div>
      </section>
      ${unsureCount ? `<p class="partial-note">You answered “Not sure” ${unsureCount === 1 ? "once" : unsureCount + " times"}. Those answers add a first step instead of a cost, so the estimate may rise once you decide.</p>` : ""}
      <div class="groups">${groups}</div>
      <section class="refs"><h3>References</h3><ol class="ref-list">${refs}</ol></section>
      <p class="fine">Costs are team planning estimates for parts, test incentives, and paid standards. Incentives are estimates; your IRB sets the actual amount. Costs exclude your team’s time. Edit them in config.js. Simulator Standards Planner, DESCI 599, University of Michigan.</p>
    </article>`;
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
    if (["location"].includes(state.answers.skill)) tips.push("check whether a simpler sensor can show placement");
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
      <p class="min-note">Testing costs are participant incentives at $${C.ASSUMPTIONS.incentivePerParticipant} each. This is an estimate: your IRB sets the actual amount, and it may be lower or none.</p>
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
    if (el.dataset.budget) { const i = $("#budget-input"); i.value = el.dataset.budget; i.dispatchEvent(new Event("input")); return; }
    switch (el.dataset.act) {
      case "start": log("start"); return startQuestions();
      case "example": Object.assign(state.answers, C.EXAMPLE_ANSWERS); pruneHidden(state.answers); log("example"); return go("report");
      case "back": { const vis = visibleQuestions(state.answers); const i = vis.findIndex((q) => q.id === state.qid); return go("question", vis[i - 1].id); }
      case "home": return go("intro");
      case "return": { const r = state.returnTo || "report"; state.returnTo = null; return go(r); }
      case "to-budget": return go("budget");
      case "to-report": return go(state.budgetFits === true ? "done" : "report");
      case "fits-yes": state.budgetFits = true; state.budget = null; log("budget", { fits: true }); return go("done");
      case "fits-no": state.budgetFits = false; return renderStage(true);
      case "download": return download(el.dataset.kind);
      case "restart": state.answers = {}; state.budget = null; state.budgetFits = null; state.returnTo = null; log("restart"); return go("intro");
      case "export-log": return exportLog();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (state.screen !== "question" || e.metaKey || e.ctrlKey || e.altKey) return;
    if (/input|textarea/i.test(document.activeElement.tagName)) return;
    const i = "abcdefg".indexOf(e.key.toLowerCase());
    const q = questionById(state.qid);
    if (i >= 0 && q.options[i]) { e.preventDefault(); choose(q.id, q.options[i].id); }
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
      answerChanges: state.test.edits, answers: state.answers, budget: state.budget, budgetFits: state.budgetFits,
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
