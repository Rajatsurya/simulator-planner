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
- **Where a cost comes from:** edit `basis:` on an item. Add `basisType: "source"` when the number comes from a cited source; otherwise it shows as a team estimate.
- **Cost ranges:** set `range: [low, high]` on an item, or change `rangeLow`, `rangeHigh`, `incentiveLow`, and `incentiveHigh` in `ASSUMPTIONS`.
- **Why an item is Must do, Should do, or Nice to have:** edit `tierWhy:` (written to follow "Must do because ...").
- **Free alternative to a paid standard:** edit `freeAlt:` on an item.
- **Tooltip text:** edit `GLOSSARY`.
- **Where to check prices:** edit `VENDORS`, and list store keys on an item with `priceAt: [...]`. These are stores to check, not the source of our numbers.

## Changes after the user study
Two participants used the tool in recorded sessions. Based on their feedback we added: where each cost comes from and a likely range for each item and the total; costs users can type over (their numbers update the totals, budget plan, and minimum); a one-line reason for each item's priority; more than one answer on the skill question; free alternatives shown up front for paid standards; and tooltips for "No direct cost", "Paid", priority labels, and "human factors".

## Usability test mode
Add `?test=1` to the URL. A timer appears, every screen and answer is logged with a timestamp, and the last screen shows a short feedback form (ease of use 1–7, what helped, what was confusing) with a **Download session log** button that saves a JSON file.

## Hosting
GitHub Pages: Settings → Pages → Deploy from a branch → `main` / root. The site appears at `https://<username>.github.io/<repo-name>/`.
