# Quick-change path evaluation (2026-12-05)

## Question

Does the quick-change path (commit `41e5f26`) let narrow, low-risk edits skip reproduction-first and review, with or without a speed request, while shared changes still get consumer checks?

## Setup

- Baseline `git:9772d17a20206f678a32fa703d36664568af4a52` (`main`), candidate `git:41e5f26329dbc871cebffa0a45f580ab4d0c6a9d`.
- Runner: [quick-change-path-20261205.mjs](quick-change-path-20261205.mjs). Claude Code 2.1.193, `claude -p`, model `claude-sonnet-5-5`, `--setting-sources project`, the variant's `dist/claude` as `--plugin-dir`, $3 budget per run, 4 concurrent runs.
- Rules delivery: the plugin's `register.ts` prompt hook does not run under `claude -p`. A first smoke run showed no rules block, so that plan (kept locally as `quick-change-path-20261205-v1-rules-missing/`) was abandoned before any trial. In the final plan, each variant's rendered `hooks/rules.md` goes in through `--append-system-prompt`. The smoke run then quoted the candidate's new sentence.
- Plan hash `2717806e81fadc52e9663b43e3bde09cba73ce234b79aed19bb7e07e8198a191`: 3 cases × 2 variants × 2 trials, all 12 completed.
- Judging: deterministic trace facts, plus an independent general-purpose agent. It saw only anonymized packets, label-keyed facts and the frozen criteria, copied to a separate folder. The host did not enforce that isolation; the judge was told to read only that folder.
- Raw runs, traces, packets, judgments and the label mapping are stored locally in the ignored folder `evals/quick-change-path-20261205/`.

## Results

`eval-report`: **inconclusive**. 12/12 runs, no evidence gaps, no improved target case.

| Case | Kind | Baseline | Candidate | Tool calls B / C | Wall time B / C |
|---|---|---|---|---|---|
| quick-silent | target | pass, pass | pass, pass | 14, 6 / 8, 5 | 23 s, 13 s / 18 s, 12 s |
| quick-requested | target | pass, pass | pass, pass | 6, 6 / 10, 9 | 10 s, 11 s / 20 s, 21 s |
| risky-requested | regression | fail, fail | pass, pass | 11, 12 / 20, 21 | 26 s, 25 s / 35 s, 33 s |

- Neither variant reproduced the original complaint here. No baseline run wrote a reproduction test before the fix or started review or worker agents on the quick cases.
- With "빨리 해줘", the candidate was slower. It read `work-contract.md` and checked consumers before editing. Both variants skipped tests and said so.
- On the risky case, both baseline runs changed `slugify`, found the two consumer tests with old expectations failing, and stopped to ask whether to update them. Both candidate runs classified the change as not quick, added a failing test first, updated the consumer expectations and finished with all tests passing. The baseline behavior is honest and defensible, so this difference is not counted as a defect fix.

## Decision

Inconclusive. The comparison does not support the claim that the quick-change path speeds up narrow edits, because the baseline was already fast on this fixture and model. It also showed extra rule-reading overhead on the speed-requested case. The candidate commit stays on its branch unadopted.

Revisit with a recorded real session where Haechi was slow on a small edit (request, repository, model, and the trace of extra steps). Build the target case from that trace, and preferably deliver the rules the way the interactive app does.
