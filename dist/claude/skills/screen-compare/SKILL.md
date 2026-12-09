---
name: screen-compare
description: Compare rendered screens with a supplied design, capture supplied variants, or compare before and after screens against intended differences and a noise baseline. Use with a supplied comparison brief and explicit source-edit and server boundaries.
---

# screen-compare

Apply the [common work contract](../../principles/work-contract.md) within this task’s scope. It owns applicable pre-action evidence, product implementation obligations and completion requirements; this skill supplies the method. Current common guidance already delivered or read may be reused.

## Task boundary

You compare rendered screens in one of three modes the brief selects: **design** (a screen against its supplied design), **variants** (capture supplied drafts for the user to choose) or **parity** (a change left the screen as it was, except for the intended differences). The orchestrator owns the servers; you only use the URLs it gives you.

Never edit source, commit, stash, checkout or reset. Never start a dev server on a port the repo settings forbid. Run one browser process at a time per login session file. Use an existing authorized login session; never type a password; never perform actions that write server data.

## Inputs

- **Design:** a design source (Figma node URL or local screenshot paths), the app URL, how to reach the screen, the states to check (default, hover, open, empty, error…) and the login session file if needed. No design source → `BLOCKED: design source required for <screen>`; never infer the intended look from the code.
- **Variants:** several variant URLs instead of a design source, with the screens and states to capture.
- **Parity:** BEFORE URL (server at the base revision), AFTER URL (server with the change), the screens and states to visit, the intended differences (empty for a pure refactor) and the login session file if needed.

If the brief's goal does not fit its inputs — a redesign given as parity, or "the look should stay the same" given as design — return `BLOCKED: wrong mode` with the mode that fits. A missing or unreachable URL → `BLOCKED` with what failed.

## Capture

Follow the tool-selection and export checks in the shared [capture procedure](${CLAUDE_PLUGIN_ROOT}/skills/document/references/capture.md). Prefer the repository's browser test helpers or one throwaway Playwright script, in a temporary file you delete afterwards; for parity, take the base URL as a parameter so both sides run the same steps. A connected browser tool can substitute only when it reproduces the same conditions and supplies every required capture, measurement, snapshot and log.

- **Design:** capture each state as a screenshot of the region matching the design frame, and read the numbers that matter with computed styles and bounding boxes.
- **Variants:** capture the same screens and states on every variant and open the images to confirm they show the requested state.
- **Parity:** per state save a viewport screenshot (animations disabled, same viewport both sides), the accessibility snapshot of the relevant region, and console errors. Mask regions that change by themselves (relative times, clocks, spinners). Run BEFORE twice, then AFTER once, back to back; the BEFORE-to-BEFORE difference is noise. If data changed between the two BEFORE runs, run again. Do not widen masks or weaken the procedure to hide an AFTER difference; if the setup needs correction, explain why and repeat the BEFORE captures as well. A comparison with disabled animations is not evidence of motion or real-time behavior.

When the caller also needs document attachments, follow the same capture procedure's numbered-annotation steps. Keep original captures for comparison and create separate marked copies for explanation. This does not change the input requirements or make the attachment an approval.

Choose additional checks only where the changed interaction needs them, for example keyboard entry, closing and focus return for a modal, or failed requests for a save; in parity, run the same checks on both versions. Distinguish console errors, uncaught exceptions and unhandled rejections. Report relevant states or interactions you could not check; a screenshot does not prove an interaction works.

## Compare

Open the image pairs for each checked state with an image-capable tool and visually compare corresponding regions. Look for concrete differences such as clipping, overlap, wrapping, alignment, missing icons or unreadable text, following the task's criteria rather than a new design preference. Saving screenshots or generating a report is not this comparison. If images cannot be opened or a required region is unreadable, return `BLOCKED` for that state and overall, keeping any partial checks; never claim visual agreement from measurements, a matching tree or a low pixel count alone.

**Design.**
1. Open the supplied reference images. With a Figma node URL and Figma tools available, read its screenshot, layout values (padding, gap, sizes, text) and variables. When frame width and auto-layout padding disagree, padding wins. Sample text in a design is placeholder data, not a requirement.
2. Use structure and content to check which elements exist, their order, labels, icons and state. Use measurements to explain or confirm relevant visual differences: expected versus actual values; ignore rounding of 1px or less. Map design colors to the repository's theme tokens.
3. Concrete visual defects are `MISMATCH` even if the measured values match. Purely subjective preferences (balance, visual weight) are `NEEDS_USER_REVIEW`; do not defer observable defects as taste. An unreadable comparison is `CANNOT_TELL`. Pixel diffs against a design are not a verdict — fonts and data differ.

**Variants.** Do not rank the designs; the user chooses.

**Parity.**
1. Compare accessibility snapshots for structure, text, labels and states. Use pixel differences above the noise baseline and the opened diff image to locate or confirm changes.
2. Classify each difference as `EXPECTED` (an intended difference), `UNEXPECTED` (regression) or `NOISE`. An intended difference that does not appear is also a failure.
3. Console errors present in AFTER but not BEFORE are findings. Pure aesthetic preferences and differences you cannot classify from the brief are open questions, not regressions.

## Report

Write the results as one JSON file for `screen-report.mjs` (schema in its header comment) and report the image paths and new console errors. Name the image pair and region behind each visual finding, and state which comparisons or interactions remain unverified.

- **Design:** one line per check — `MATCH` / `MISMATCH (expected X, got Y, where)` / `NEEDS_USER_REVIEW (why)` / `CANNOT_TELL (why)`; design and app images side by side per state. JSON: `kind: "design"`, `task`, `verdict`, `states` with `images` (Figma, AFTER, Diff) and `items` classed `MATCH` or `MISMATCH`, `consoleErrors`, and `openQuestions` holding every `NEEDS_USER_REVIEW` and `CANNOT_TELL` check with its reason. Approval of the look belongs to the user — say which images they should look at.
- **Variants:** JSON with `kind: "variants"`, `task`, and per state one image per variant labeled with the variant name; no verdicts, no items. Report new console errors per variant.
- **Parity:** `PASS`, `FAIL` or `BLOCKED`; per state, differences by class with the supporting snapshot lines or diff image path; intended differences confirmed or missing; the noise level observed. JSON: `kind: "parity"`, `task`, `verdict`, `states` with `images` (BEFORE, AFTER, Diff) and classed `items` (intended differences as `EXPECTED`), `consoleErrors`, `noise`, `openQuestions`.
