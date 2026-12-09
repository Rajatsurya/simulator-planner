/* =====================================================================
   SIMULATOR STANDARDS PLANNER — EDIT THIS FILE TO CHANGE THE TOOL
   ---------------------------------------------------------------------
   Everything the tool says lives here: questions, recommendations,
   costs, budget levels, and references. You do not need to touch
   app.js or styles.css to change content or numbers.

   Quick guide
   1. Change a cost:        edit `cost:` on an item in RECOMMENDATIONS.
   2. Change budget levels: edit BUDGET_LEVELS below.
   3. Change test numbers:  edit ASSUMPTIONS below.
   4. Add a reference:      add an entry to REFERENCES, then put its key
                            in an item's `refs: [...]` list.
   5. Show an item only for some answers: set `when: { questionId: [answerIds] }`.
   6. Explain a cost: `basis` says where the number comes from. Add
      `basisType: "source"` when it comes from a cited source.
   7. Change a cost range: add `range: [low, high]` to an item. Without
      it, the range follows rangeLow and rangeHigh in ASSUMPTIONS.

   Users can also type their own number over any cost in the report.

   All costs are in US dollars and are PLANNING ESTIMATES made by the
   team, not quotes. They exclude the team's own time.
   ===================================================================== */

const ASSUMPTIONS = {
  incentivePerParticipant: 50, // USD gift card per test participant. ESTIMATE: the real amount (or none) is set by each team's IRB
  formativeParticipants: 6,    // Wiklund et al. Ch. 6: 5–8 people per user group for a formative test
  summativeParticipants: 15,   // Wiklund et al. Ch. 6: at least 15 per user group for a summative test
  pilotLearners: 4,            // INACSL Simulation Design, Criterion 11: pilot test before full use
  upkeepShareOfHardware: 0.10, // spare parts and wear items, as a share of hardware cost (team assumption)

  /* Cost ranges shown as "Likely $X–$Y". Team assumptions, not sourced. */
  rangeLow: 0.5,               // team estimates: low end = half the estimate
  rangeHigh: 2,                // team estimates: high end = double the estimate
  incentiveLow: 0,             // testing low end: some IRBs allow unpaid participants
  incentiveHigh: 100           // testing high end: USD per participant
};

/* ---------------------------------------------------------------------
   BUDGET LEVELS
   A budget below `below` gets that level. Levels are checked top-down.
   `keep` lists which priority tiers survive at that level:
     core      = must do (never dropped)
     important = should do
     optional  = nice to have
   If the plan is still over budget after applying `keep`, the tool drops
   remaining items from the lowest tier, most expensive first.
   ------------------------------------------------------------------- */
const BUDGET_LEVELS = [
  { name: "Low",    below: 2000,     keep: ["core"] },
  { name: "Medium", below: 8000,     keep: ["core", "important"] },
  { name: "High",   below: Infinity, keep: ["core", "important", "optional"] }
];

/* Quick-pick budget amounts shown on the budget screen. */
const BUDGET_CHIPS = [1000, 2500, 5000, 10000];

/* ---------------------------------------------------------------------
   QUESTIONS (6 core + 1 follow-up). Every question has a "Not sure"
   answer, so no path is empty (team requirement 5).
   `showIf` makes a question appear only for certain earlier answers.
   `short` is the label used on the decision path and in the report.
   ------------------------------------------------------------------- */
const QUESTIONS = [
  {
    id: "learner",
    title: "Who will train on the simulator?",
    help: "This sets how much guidance and difficulty range the simulator needs.",
    options: [
      { id: "novice", label: "Mostly beginners", hint: "Students or new staff", short: "Beginners" },
      { id: "mixed",  label: "A mix of levels", hint: "Beginners and experienced users", short: "Mixed levels" },
      { id: "expert", label: "Mostly experienced clinicians", hint: "Refreshers and harder cases", short: "Experienced" },
      { id: "unsure", label: "Not sure yet", hint: "We’ll point you to where to start", short: "Learners: not sure" }
    ]
  },
  {
    id: "purpose",
    title: "What is the simulator mainly for?",
    help: "Testing someone’s skill needs stronger evidence than practice does.",
    options: [
      { id: "practice", label: "Practice and learning", hint: "Repeat a skill until it sticks", short: "Practice" },
      { id: "assess",   label: "Testing or certifying skill", hint: "Scores that count", short: "Assessment" },
      { id: "both",     label: "Both", hint: "Practice first, then test", short: "Practice + assessment" },
      { id: "unsure",   label: "Not sure yet", hint: "We’ll point you to where to start", short: "Purpose: not sure" }
    ]
  },
  {
    id: "build",
    title: "What kind of simulator are you building?",
    help: "Pick the closest match. You can change it later.",
    options: [
      { id: "physical", label: "Physical", hint: "A task trainer or manikin you touch", short: "Physical" },
      { id: "virtual",  label: "Screen-based", hint: "Runs on a computer or tablet", short: "Screen-based" },
      { id: "xr",       label: "Extended reality", hint: "VR or AR headset", short: "Extended reality" },
      { id: "hybrid",   label: "Physical plus a screen", hint: "A trainer with a live display", short: "Physical + screen" },
      { id: "unsure",   label: "Not sure yet", hint: "We’ll point you to where to start", short: "Build: not sure" }
    ]
  },
  {
    id: "base",
    showIf: { build: ["physical", "hybrid"] },
    title: "Do you already have a manikin or trainer to build on?",
    help: "For example, adding force sensors to an infant manikin your sim center already owns, instead of making a new body. Building on one you have usually costs much less.",
    options: [
      { id: "existing", label: "Yes, we’ll add to one we have", hint: "e.g. put sensors on an existing manikin", short: "Builds on existing" },
      { id: "new",      label: "No, we’ll make the whole thing", hint: "e.g. 3D-print or mold a new model", short: "New build" },
      { id: "unsure",   label: "Not sure yet", hint: "We’ll price it as a new build to be safe", short: "Existing: not sure" }
    ]
  },
  {
    id: "skill",
    multi: true,
    title: "What skills does the learner practice?",
    help: "Pick all that apply. Each skill adds what the simulator has to sense.",
    options: [
      { id: "force",     label: "Applying the right force or timing", hint: "e.g. mask seal, chest compressions", short: "Force and timing" },
      { id: "location",  label: "Finding the right spot", hint: "e.g. needle placement, landmarks", short: "Placement" },
      { id: "dexterity", label: "Fine hand control", hint: "e.g. suturing, laparoscopy", short: "Fine hand control" },
      { id: "procedure", label: "Following steps in order", hint: "e.g. a protocol or checklist", short: "Steps in order" },
      { id: "unsure",    label: "Not sure yet", hint: "We’ll point you to where to start", short: "Skill: not sure" }
    ]
  },
  {
    id: "realism",
    title: "How real does it need to look and feel?",
    help: "Evidence suggests matching the task matters more than looking lifelike.",
    options: [
      { id: "functional", label: "Only what the task needs", hint: "Plain look, right feel", short: "Task-level realism" },
      { id: "moderate",   label: "Realistic where hands touch", hint: "Skin, tissue, or mask feel", short: "Realistic touch" },
      { id: "high",       label: "As lifelike as possible", hint: "Full look and feel", short: "Lifelike" },
      { id: "unsure",     label: "Not sure yet", hint: "We’ll point you to where to start", short: "Realism: not sure" }
    ]
  },
  {
    id: "feedback",
    title: "When should learners get feedback?",
    help: "Live cues guide each attempt; summaries help skills last.",
    options: [
      { id: "during", label: "During practice", hint: "Live cues as they work", short: "Live cues" },
      { id: "after",  label: "After each attempt", hint: "A score or summary", short: "After-attempt summary" },
      { id: "both",   label: "Both", hint: "Live cues and a summary", short: "Live cues + summary" },
      { id: "unsure", label: "Not sure yet", hint: "We’ll point you to where to start", short: "Feedback: not sure" }
    ]
  }
];

/* Short phrases used to build the report title. */
const TITLE_PARTS = {
  build: { physical: "Physical simulator", virtual: "Screen-based simulator", xr: "Extended reality simulator", hybrid: "Physical simulator with a live screen", unsure: "Training simulator" },
  skill: { force: "for force and timing skills", location: "for placement skills", dexterity: "for fine hand control", procedure: "for step-by-step procedures", unsure: "" }
};

/* ---------------------------------------------------------------------
   RECOMMENDATIONS
   id        unique key
   title     what to do, in plain words
   why       one short sentence (keep under ~20 words)
   refs      keys from REFERENCES
   cost      USD planning estimate (0 = no direct cost)
   category  build | sense | feedback | realism | testing | standards | upkeep
   tier      core | important | optional
   when      show only if ALL listed questions have one of the listed answers
   tierWhen  optional list of { when, tier } that override `tier`
   swapTo    optional { title, refs } shown when the item is dropped for budget
   costNote  optional short note shown under the cost
   ------------------------------------------------------------------- */
const A = ASSUMPTIONS;

const RECOMMENDATIONS = [
  /* ---------- Always shown ---------- */
  { id: "objectives", title: "Write measurable learning objectives before building",
    why: "Every later choice (sensors, feedback, realism) should trace back to what the learner must achieve.",
    tierWhy: "the INACSL standards ask for objectives before any design work, and every other item depends on them.",
    refs: ["inacsl-design", "inacsl-outcomes"], cost: 0, category: "testing", tier: "core" },

  { id: "process", title: "Follow a design-and-validate process with content experts",
    why: "Involve experts and run a needs assessment first (Simulation Design, Criteria 1–2).",
    tierWhy: "the INACSL Simulation Design standard asks for expert input and a needs assessment before building.",
    refs: ["inacsl-design", "midas", "vmodel"], cost: 0, category: "testing", tier: "core" },

  { id: "formative", title: `Run a small formative usability test (${A.formativeParticipants} users)`,
    why: "Watch real users try it early; fix what trips them up before the final build.",
    tierWhy: "the FDA guidance and IEC 62366-1 both call for testing with users while the design can still change.",
    refs: ["wiklund", "fda-hf", "iec62366"], cost: A.incentivePerParticipant * A.formativeParticipants,
    participants: A.formativeParticipants, category: "testing", tier: "core",
    basisType: "source",
    basis: `${A.formativeParticipants} users (Wiklund et al.: 5–8 per user group) × $${A.incentivePerParticipant} incentive. The incentive is a team estimate; your IRB sets the real amount.` },

  { id: "pilot", title: `Pilot test with ${A.pilotLearners} learners before full use`,
    why: "A pilot catches problems in timing, instructions, and scoring (Simulation Design, Criterion 11).",
    tierWhy: "the INACSL Simulation Design standard asks for a pilot test before full use (Criterion 11).",
    refs: ["inacsl-design"], cost: A.incentivePerParticipant * A.pilotLearners,
    participants: A.pilotLearners, category: "testing", tier: "core",
    basis: `${A.pilotLearners} learners × $${A.incentivePerParticipant} incentive. Both numbers are team estimates; your IRB sets the real incentive.` },

  { id: "iec-buy", title: "Buy IEC 62366-1 to follow the full usability process",
    why: "The international standard for usability engineering of medical devices.",
    tierWhy: "the free FDA guidance covers the same core steps. Buy this only if you need the full documented process.",
    refs: ["iec62366"], cost: 400, range: [400, 400], category: "standards", tier: "optional",
    basisType: "source", basis: "IEC webstore list price of CHF 335, converted to US dollars roughly.",
    freeAlt: { title: "Use the free FDA human factors guidance", refs: ["fda-hf"],
      adds: "The paid standard adds the full international usability process and the records it asks you to keep. The FDA guidance covers the core steps for free: knowing your users, finding critical tasks, and testing." },
    swapTo: { title: "Use the free FDA human factors guidance instead", refs: ["fda-hf"] } },

  { id: "upkeep", title: "Set aside money for spare parts and wear items",
    why: "Buyers rank reliability and upkeep cost near the top when choosing simulators.",
    tierWhy: "no standard requires it, but simulator buyers rank reliability and upkeep near the top.",
    refs: ["rooney", "inacsl-ops", "aspih"], cost: "upkeep", priceAt: ["mcmaster", "grainger", "amazon", "bambu"], category: "upkeep", tier: "important",
    basis: `${Math.round(A.upkeepShareOfHardware * 100)}% of the hardware items in this plan.` },

  /* ---------- Learner ---------- */
  { id: "repeat", when: { purpose: ["practice", "both", "unsure"] },
    title: "Design for many short, repeated attempts",
    why: "Repetitive and spaced practice are among the features most linked to skill gains.",
    tierWhy: "it costs nothing, and repeated practice is one of the features most linked to learning.",
    refs: ["cook", "aha-edu"], cost: 0, category: "feedback", tier: "core" },

  { id: "levels", when: { learner: ["mixed"] },
    title: "Add easy, medium, and hard difficulty levels",
    why: "A range of difficulty had one of the largest effects on learning in a 289-study review.",
    tierWhy: "it helps a mixed group learn, but the simulator still works with one level.",
    refs: ["cook", "inacsl-design"], cost: 300, priceAt: ["amazon"], category: "feedback", tier: "important",
    basis: "Building three difficulty settings." },

  { id: "variation", when: { learner: ["expert"] },
    title: "Include harder and less common cases",
    why: "Experienced users learn from clinical variation, not repeats of the basic case.",
    tierWhy: "it keeps experienced users learning, but the basic case still works without it.",
    refs: ["cook", "issenberg"], cost: 400, priceAt: ["mcmaster", "bambu"], category: "realism", tier: "important",
    basis: "Extra case parts or scenarios." },

  { id: "learner-unsure", when: { learner: ["unsure"] },
    title: "Find out who your learners are first",
    why: "A needs assessment defines the learners and their gaps (Simulation Design, Criterion 2).",
    tierWhy: "the other choices depend on knowing your learners.",
    refs: ["inacsl-design", "inacsl-outcomes"], cost: 0, category: "testing", tier: "core" },

  /* ---------- Purpose ---------- */
  { id: "eval-plan", when: { purpose: ["assess", "both"] },
    title: "Decide how learners will be evaluated before you build",
    why: "Formative, summative, and high-stakes testing each need a different setup.",
    tierWhy: "the INACSL Evaluation standard asks you to set the type of evaluation before you build.",
    refs: ["inacsl-eval", "inacsl-design"], cost: 0, category: "testing", tier: "core" },

  { id: "validity", when: { purpose: ["assess", "both"] },
    title: `Collect evidence that scores mean something (${A.summativeParticipants}+ users)`,
    why: "If scores count, show the simulator measures the real skill before relying on it.",
    tierWhy: { core: "scores used to test or certify need evidence that they measure the real skill.",
               important: "it matters once scores count, but practice can start before it is done." },
    refs: ["harris", "wiklund", "inacsl-eval"], cost: A.incentivePerParticipant * A.summativeParticipants,
    participants: A.summativeParticipants,
    category: "testing", tier: "important", tierWhen: [{ when: { purpose: ["assess"] }, tier: "core" }],
    basisType: "source",
    basis: `${A.summativeParticipants} users (Wiklund et al.: at least 15 per user group for a summative test) × $${A.incentivePerParticipant} incentive. The incentive is a team estimate; your IRB sets the real amount.` },

  { id: "purpose-unsure", when: { purpose: ["unsure"] },
    title: "Decide whether this is for practice, testing, or both",
    why: "Testing needs stronger evidence and planning than practice does.",
    tierWhy: "you need this answer before you can plan any testing.",
    refs: ["inacsl-eval"], cost: 0, category: "testing", tier: "core" },

  /* ---------- Build ---------- */
  { id: "build-existing", when: { build: ["physical", "hybrid"], base: ["existing"] },
    title: "Add sensing to your existing manikin without changing how it feels",
    why: "Keep the parts learners touch unchanged so practice still matches the real task.",
    tierWhy: "this is the simulator you described.",
    refs: ["hamstra", "harris"], cost: 150, priceAt: ["mcmaster", "bambu"], category: "build", tier: "core",
    basis: "Mounts and 3D-printed parts." },

  { id: "build-new", when: { build: ["physical", "hybrid"], base: ["new", "unsure"] },
    title: "Build the physical trainer, tying each feature to its intended use",
    why: "Low-cost builds work when every feature traces to a user requirement (V-model).",
    tierWhy: "this is the simulator you described.",
    refs: ["vmodel", "midas"], cost: 1500, priceAt: ["mcmaster", "grainger", "bambu"], category: "build", tier: "core",
    basis: "Prototype materials for a new trainer." },

  { id: "build-virtual", when: { build: ["virtual"] },
    title: "Build the screen-based app around the learning objectives",
    why: "Match the format to the objectives (Simulation Design, Criterion 4).",
    tierWhy: "this is the simulator you described.",
    refs: ["inacsl-design", "lowfi-vr"], cost: 800, priceAt: ["amazon"], category: "build", tier: "core",
    basis: "A tablet or computer plus software tools." },

  { id: "build-xr", when: { build: ["xr"] },
    title: "Build the XR experience and test headset comfort early",
    why: "An XR basic life support build pairs a headset with hand tracking, and its developers ran an expert usability survey.",
    tierWhy: "this is the simulator you described.",
    refs: ["xr-bls", "lowfi-vr"], cost: 2500, priceAt: ["amazon"], category: "build", tier: "core",
    basis: "A headset plus development tools." },

  { id: "build-screen", when: { build: ["hybrid"] },
    title: "Add a display that learners can read mid-task",
    why: "Place and size the display for glances while hands are busy.",
    tierWhy: "you chose a live screen, so learners need to be able to read it mid-task.",
    refs: ["he75"], cost: 300, priceAt: ["amazon"], category: "build", tier: "core",
    basis: "A small display and mount." },

  { id: "build-unsure", when: { build: ["unsure"] },
    title: "Choose the build type that fits your objectives",
    why: "Pick physical, screen, or XR based on what the skill needs (Simulation Design, Criterion 4).",
    tierWhy: "you need a build type before the rest can be priced.",
    refs: ["inacsl-design", "midas"], cost: 0, category: "build", tier: "core" },

  /* ---------- Skill (what to sense). The skill question allows several answers. ---------- */
  { id: "sense-force", when: { skill: ["force"] },
    title: "Measure applied force and timing",
    why: "Resuscitation guidelines recommend feedback devices during skill training.",
    tierWhy: "without it, the simulator cannot measure the skill you chose.",
    refs: ["aha-edu", "xr-bls"], cost: 300, priceAt: ["mcmaster", "amazon"], category: "sense", tier: "core",
    basis: "Force sensors and electronics. Accurate sensors can cost more." },

  { id: "sense-location", when: { skill: ["location"] },
    title: "Track where the tool or hand lands",
    why: "Placement skills need a way to see where the learner aimed versus the target.",
    tierWhy: "without it, the simulator cannot measure the skill you chose.",
    refs: ["vmodel"], cost: 600, priceAt: ["amazon"], category: "sense", tier: "core",
    basis: "Position-tracking sensors." },

  { id: "sense-dexterity", when: { skill: ["dexterity"] },
    title: "Track tool motion and grip force",
    why: "A modular trainer did this with commercial sensors for about $200 in parts, not counting instruments.",
    tierWhy: "without it, the simulator cannot measure the skill you chose.",
    refs: ["lapkaans"], cost: 200, range: [200, 400], priceAt: ["amazon"], category: "sense", tier: "core",
    basisType: "source", basis: "LAPKaans reported about $200 in parts, not counting the laparoscopic instruments. The upper end is a team estimate." },

  { id: "sense-procedure", when: { skill: ["procedure"] },
    title: "Log each step and the order it was done in",
    why: "Procedure skills fail on missed or swapped steps, so record the sequence.",
    tierWhy: "without it, the simulator cannot measure the skill you chose.",
    refs: ["lowfi-vr", "inacsl-design"], cost: 300, priceAt: ["amazon"], category: "sense", tier: "core",
    basis: "Step-logging sensors or software." },

  { id: "skill-unsure", when: { skill: ["unsure"] },
    title: "Watch an expert do the task and list what to measure",
    why: "A needs assessment shows which part of the skill learners get wrong.",
    tierWhy: "you need to know what to measure before choosing sensors.",
    refs: ["inacsl-design", "vmodel"], cost: 0, category: "sense", tier: "core" },

  /* ---------- Realism ---------- */
  { id: "real-functional", when: { realism: ["functional", "unsure"] },
    title: "Keep realism to what the task needs",
    why: "Matching the task matters more for learning than looking real.",
    tierWhy: "it costs nothing and keeps realism matched to the task.",
    refs: ["hamstra", "inacsl-design"], cost: 0, category: "realism", tier: "core" },

  { id: "real-moderate", when: { realism: ["moderate"] },
    title: "Make the touched surfaces feel real",
    why: "Spend realism where hands and tools make contact, and keep the rest simple.",
    tierWhy: "realistic touch can help, but realism matched to the task is the minimum the evidence supports.",
    refs: ["hamstra", "harris", "inacsl-design"], cost: 600, priceAt: ["mcmaster", "amazon"], category: "realism", tier: "important",
    basis: "Skin-like materials." },

  { id: "real-high", when: { realism: ["high"] },
    title: "Add a lifelike look and feel",
    why: "Higher realism costs more but has not been clearly shown to improve learning.",
    tierWhy: "extra realism costs more and has not been clearly shown to improve learning.",
    refs: ["hamstra", "issenberg"], cost: 3500, priceAt: ["mcmaster", "amazon", "bambu"], category: "realism", tier: "optional",
    basis: "A full lifelike body and finish." },

  /* ---------- Feedback ---------- */
  { id: "fb-live", when: { feedback: ["during", "both"] },
    title: "Give live cues during practice",
    why: "Choose the cue (screen, sound, or vibration) by what the learner can notice mid-task.",
    tierWhy: "you chose live feedback, and this is what delivers it.",
    refs: ["hatala", "oppici", "he75"], cost: 250, priceAt: ["amazon"], category: "feedback", tier: "core",
    basis: "A display, buzzer, or vibration parts." },

  { id: "fb-alarm", when: { feedback: ["during", "both"] },
    title: "Keep sound cues distinct from real clinical alarms",
    why: "Alarm standards set priorities and sounds that trainees will hear on the job.",
    tierWhy: "it matters most if your cues use sound near real clinical equipment.",
    refs: ["iec60601-1-8"], cost: 0, category: "feedback", tier: "optional" },

  { id: "fb-summary", when: { feedback: ["after", "both"] },
    title: "Give a score or summary after each attempt",
    why: "After-attempt feedback supports debriefing and longer-lasting skills.",
    tierWhy: "you chose after-attempt feedback, and this is what delivers it.",
    refs: ["inacsl-debrief", "hatala"], cost: 150, priceAt: ["amazon"], category: "feedback", tier: "core",
    basis: "Scoring software and a display." },

  { id: "fb-novice", when: { learner: ["novice"], feedback: ["during"] },
    title: "Add a short summary after each attempt for beginners",
    why: "For beginners, feedback after the attempt helped skills last better than live feedback alone.",
    tierWhy: "it helps beginners keep the skill, but live cues still work alone.",
    refs: ["hatala"], cost: 150, priceAt: ["amazon"], category: "feedback", tier: "important",
    basis: "Scoring software and a display." },

  { id: "fb-unsure", when: { feedback: ["unsure"] },
    title: "Pick feedback timing by learner level and goal",
    why: "No single feedback type is best; it depends on the task and the learner.",
    tierWhy: "you need to pick feedback timing before you can build it.",
    refs: ["hatala", "oppici"], cost: 0, category: "feedback", tier: "core" },

  { id: "he75-check", when: { feedback: ["during", "both", "unsure"] },
    title: "Check displays, sounds, and controls against human factors guidance",
    why: "Design guidance for displays, alarms, and controls on medical devices.",
    tierWhy: "it is design guidance, not a rule for training simulators, but it helps avoid hard-to-use displays and alarms.",
    refs: ["he75"], cost: 0, category: "standards", tier: "important",
    freeAlt: { title: "Check U-M library access before buying HE75", refs: [],
      adds: "HE75 adds detailed design rules for displays, sounds, and controls. The free FDA guidance covers testing, not these design details." } }
];


/* Categories: label and color used in the cost bar. */
const CATEGORIES = {
  build:     { label: "Build",            color: "#00274C" },
  realism:   { label: "Realism",          color: "#2F65A7" },
  sense:     { label: "Sensing",          color: "#7FA2CE" },
  feedback:  { label: "Feedback",         color: "#C4D6EC" },
  testing:   { label: "Testing",          color: "#FFCB05" },
  standards: { label: "Standards",        color: "#FFE38A" },
  upkeep:    { label: "Upkeep",           color: "#8A94A3" }
};
/* Categories that count as hardware for the upkeep percentage. */
const HARDWARE_CATEGORIES = ["build", "realism", "sense", "feedback"];

/* ---------------------------------------------------------------------
   REFERENCES (team requirement 3: designation or title, publisher,
   edition or date, and a source link)
   ------------------------------------------------------------------- */
const REFERENCES = {
  "inacsl-design":   { short: "INACSL Simulation Design standard", title: "Healthcare Simulation Standards of Best Practice: Simulation Design", publisher: "INACSL, Clinical Simulation in Nursing 58", date: "2021", url: "https://doi.org/10.1016/j.ecns.2021.08.009", access: "free" },
  "inacsl-outcomes": { short: "INACSL Outcomes and Objectives standard", title: "Healthcare Simulation Standards of Best Practice: Outcomes and Objectives", publisher: "INACSL, Clinical Simulation in Nursing", date: "2021", url: "https://doi.org/10.1016/j.ecns.2021.08.013", access: "free" },
  "inacsl-debrief":  { short: "INACSL Debriefing standard", title: "Healthcare Simulation Standards of Best Practice: The Debriefing Process", publisher: "INACSL, Clinical Simulation in Nursing 105", date: "2025 revision", url: "https://doi.org/10.1016/j.ecns.2025.101775", access: "free" },
  "inacsl-ops":      { short: "INACSL Operations standard", title: "Healthcare Simulation Standards of Best Practice: Operations", publisher: "INACSL, Clinical Simulation in Nursing", date: "2021", url: "https://doi.org/10.1016/j.ecns.2021.08.012", access: "free" },
  "inacsl-eval":     { short: "INACSL Evaluation standard", title: "Healthcare Simulation Standards of Best Practice: Evaluation of Learning and Performance", publisher: "INACSL, Clinical Simulation in Nursing 58", date: "2021", url: "https://doi.org/10.1016/j.ecns.2021.08.016", access: "free" },
  "aspih":           { short: "ASPiH Standards 2023", title: "The ASPiH Standards 2023", publisher: "Association for Simulated Practice in Healthcare", date: "2023", url: "https://www.qub.ac.uk/sites/intersim/PDFFileStore/ASPiH-Standards-2023-CDN-Final.pdf", access: "free" },
  "iec62366":        { short: "IEC 62366-1", title: "IEC 62366-1:2015+AMD1:2020 Usability engineering for medical devices", publisher: "International Electrotechnical Commission", date: "2020", url: "https://webstore.iec.ch/en/publication/21863", access: "paid" },
  "fda-hf":          { short: "FDA human factors guidance", title: "Applying Human Factors and Usability Engineering to Medical Devices", publisher: "U.S. Food and Drug Administration (guidance)", date: "2016", url: "https://www.fda.gov/regulatory-information/search-fda-guidance-documents/applying-human-factors-and-usability-engineering-medical-devices", access: "free" },
  "he75":            { short: "AAMI HE75", title: "ANSI/AAMI HE75:2025 Human factors engineering: Design of medical devices", publisher: "AAMI", date: "2025", url: "https://aami.org/news/medical-device-human-factors-standard-updated-first-since-2009/", access: "paid" },
  "iec60601-1-8":    { short: "IEC 60601-1-8", title: "IEC 60601-1-8:2006+AMD1:2012+AMD2:2020 Alarm systems in medical electrical equipment", publisher: "International Electrotechnical Commission", date: "2020", url: "https://webstore.iec.ch/publication/2598", access: "paid" },
  "wiklund":         { short: "Wiklund et al.", title: "Usability Testing of Medical Devices, Ch. 6: Types of tests", publisher: "Wiklund, Kendler & Strochlic, CRC Press, 2nd ed.", date: "2016", url: "https://doi.org/10.1201/b19082", access: "library" },
  "cook":            { short: "Cook et al.", title: "Comparative effectiveness of instructional design features in simulation-based education", publisher: "Cook et al., Medical Teacher 35(1)", date: "2013", url: "https://doi.org/10.3109/0142159X.2012.714886", access: "library" },
  "issenberg":       { short: "Issenberg et al.", title: "Features and uses of high-fidelity medical simulations that lead to effective learning", publisher: "Issenberg et al., Medical Teacher 27(1)", date: "2005", url: "https://doi.org/10.1080/01421590500046924", access: "library" },
  "hamstra":         { short: "Hamstra et al.", title: "Reconsidering fidelity in simulation-based training", publisher: "Hamstra et al., Academic Medicine 89(3)", date: "2014", url: "https://doi.org/10.1097/ACM.0000000000000130", access: "library" },
  "harris":          { short: "Harris et al.", title: "A framework for the testing and validation of simulated environments", publisher: "Harris et al., Frontiers in Psychology 11", date: "2020", url: "https://doi.org/10.3389/fpsyg.2020.00605", access: "free" },
  "hatala":          { short: "Hatala et al.", title: "Feedback for simulation-based procedural skills training: a meta-analysis", publisher: "Hatala et al., Advances in Health Sciences Education 19(2)", date: "2014", url: "https://doi.org/10.1007/s10459-013-9462-8", access: "library" },
  "oppici":          { short: "Oppici et al.", title: "How does the modality of delivering force feedback influence the performance and learning of surgical suturing skills? We don't know, but we better find out! A review", publisher: "Oppici et al., Surgical Endoscopy 37(4)", date: "2023", url: "https://doi.org/10.1007/s00464-022-09740-7", access: "library" },
  "aha-edu":         { short: "AHA 2025 guidelines", title: "Part 12: Resuscitation Education Science (2025 Guidelines)", publisher: "American Heart Association, Circulation 152", date: "2025", url: "https://doi.org/10.1161/CIR.0000000000001374", access: "free" },
  "rooney":          { short: "Rooney et al.", title: "An approach to value-based simulator selection: the Simulator Value Index tool", publisher: "Rooney et al., Surgery 163", date: "2018", url: "https://doi.org/10.1016/j.surg.2017.11.010", access: "library" },
  "xr-bls":          { short: "Lee et al.", title: "Development of an extended reality simulator for basic life support training", publisher: "Lee et al., IEEE J Transl Eng Health Med 10", date: "2022", url: "https://doi.org/10.1109/JTEHM.2022.3152365", access: "free" },
  "vmodel":          { short: "Johnsson et al. (V-model)", title: "Building low-cost simulators for invasive ultrasound-guided procedures using the V-model", publisher: "Johnsson et al., Advances in Simulation", date: "2023", url: "https://doi.org/10.1186/s41077-023-00254-3", access: "free" },
  "lapkaans":        { short: "LAPKaans", title: "LAPKaans: tool-motion tracking and gripping force-sensing laparoscopic training system", publisher: "Olivas-Alanis et al., Sensors 20(23)", date: "2020", url: "https://doi.org/10.3390/s20236937", access: "free" },
  "lowfi-vr":        { short: "Gonzalez-Vargas et al.", title: "A low-fidelity virtual reality prototype for central venous catheterization training", publisher: "Proc. Human Factors and Ergonomics Society 66(1)", date: "2022", url: "https://doi.org/10.1177/1071181322661255", access: "free" },
  "midas":           { short: "MIDAS frameworks", title: "The MIDAS touch: frameworks for procedural model innovation and validation", publisher: "Stapleton et al., AEM Education and Training 8(S1)", date: "2024", url: "https://doi.org/10.1002/aet2.10980", access: "free" }
};

/* Team shown on the start screen. Edit names here. */
const TEAM = {
  name: "University of Michigan ME 599 Medical Simulator Team",
  members: ["Amy Lang", "Jake Freed", "Rajatsurya M"],
};

/* Example answers for the "see an example" button (neonatal PPV trainer). */
const EXAMPLE_ANSWERS = { learner: "novice", purpose: "practice", build: "physical", base: "existing", skill: ["force"], realism: "moderate", feedback: "both" };

/* ---------------------------------------------------------------------
   WHERE TO CHECK PRICES. Team estimates are rough numbers, not prices we
   looked up. Each hardware item lists stores where users can price it.
   Use `priceAt: [keys]` on an item.
   ------------------------------------------------------------------- */
const VENDORS = {
  mcmaster: { name: "McMaster-Carr", url: "https://www.mcmaster.com", sells: "mechanical parts, load cells, silicone sheet" },
  grainger: { name: "Grainger", url: "https://www.grainger.com", sells: "hardware and tools" },
  amazon:   { name: "Amazon", url: "https://www.amazon.com", sells: "electronics, screens, tablets, headsets, software" },
  bambu:    { name: "Bambu Lab", url: "https://us.store.bambulab.com", sells: "3D-printing filament" }
};

/* Short explanations shown when users point at or tap these terms. */
const GLOSSARY = {
  "no-cost": "This step takes your team’s time but no money. You can still type a cost if it needs one.",
  "paid": "You have to buy this standard, or get it through a library, to read it in full. Items that cite one list a free option where one exists.",
  "free": "Free to read online.",
  "library": "Usually free through a university library, such as U-M Library.",
  "human-factors": "Human factors is designing displays, sounds, and controls so people can use them easily and safely, even under stress.",
  "core": "Must do: the plan does not work without it. The budget check never drops these.",
  "important": "Should do: strongly recommended, but the budget check drops these first if money is short.",
  "optional": "Nice to have: helpful extras. The budget check drops these first.",
  "range": "Range rule set by our team: half to double our estimate (testing: $0 to $100 per person). Prices depend on where you buy, new or used, and what you already own.",
  "team": "A rough number from our team for typical parts. It is not a price we looked up and not a quote. Check it at the stores listed, then type your own number.",
  "source": "This number comes from the cited paper or price list."
};

window.SIMTOOL = { ASSUMPTIONS, BUDGET_LEVELS, BUDGET_CHIPS, QUESTIONS, TITLE_PARTS, RECOMMENDATIONS, CATEGORIES, HARDWARE_CATEGORIES, REFERENCES, EXAMPLE_ANSWERS, TEAM, GLOSSARY, VENDORS };
