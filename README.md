# Simulator Standards Planner

A one-page web tool for DESCI 599 (University of Michigan). A designer answers six multiple-choice questions about the medical training simulator they are building, gets a one-page plan (standards by priority, cost estimate, references), checks it against their budget, and gets a budget version with dropped items grayed out. Each plan can be downloaded as a PDF.

## Files
- `index.html`: page shell. Rarely needs editing.
- `config.js`: **all content and numbers.** Questions, recommendations, costs, budget levels, references.
- `app.js`: logic (rules, budget fitting, rendering). Edit only to change behavior.
- `styles.css`: look and print layout.

## Common edits (all in `config.js`)
- **Budget levels:** edit `BUDGET_LEVELS`. `below` is the upper limit in dollars; `keep` lists which tiers survive (`core`, `important`, `optional`).
- **A cost:** edit `cost:` on an item in `RECOMMENDATIONS`.
- **Test incentives and sample sizes:** edit `ASSUMPTIONS`.
- **A reference:** add it to `REFERENCES`, then add its key to an item's `refs: [...]`.
- **When an item appears:** set `when: { questionId: ["answerId", ...] }`.

## Usability test mode
Add `?test=1` to the URL. A timer appears, every screen and answer is logged with a timestamp, and the last screen shows a short feedback form (ease of use 1–7, what helped, what was confusing) with a **Download session log** button that saves a JSON file.

## Hosting
GitHub Pages: Settings → Pages → Deploy from a branch → `main` / root. The site appears at `https://<username>.github.io/<repo-name>/`.
