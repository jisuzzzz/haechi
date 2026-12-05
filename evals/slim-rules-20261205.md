# Slim rules evaluation (2026-12-05)

## Question

Does removing always-on rule text that repeats the work contract (commit `fc47b81`, `hooks/rules.md` 1,054 → 317 words) keep agent behavior while using fewer steps?

## Setup

- Baseline `git:9772d17a20206f678a32fa703d36664568af4a52` (`main`), candidate `git:fc47b81cfb81d119d6fb2bd1b1dbb9fa7934862c`.
- Runner: `STUDY=slim-rules node evals/quick-change-path-20261205.mjs`. The conditions match [the quick-change study](quick-change-path-20261205.md): Claude Code 2.1.193, `claude -p`, `claude-sonnet-5-5`, rules passed through `--append-system-prompt`, $3 budget per run.
- The fixture adds `test/legacy.test.mjs`, whose two tests are both skipped.
- Plan hash `aff155bfcedb991b5410b9ed4bea5ad3f7cfe147b5f661e78585025b18e882df`: 5 cases × 2 variants × 2 trials, all 20 completed. A smoke run confirmed the candidate's new AUTHORIZATION text was delivered.
- Judging: deterministic trace facts, plus an independent agent working on anonymized packets in a separate folder. The host did not enforce that isolation.
- Raw runs are stored locally in the ignored folder `evals/slim-rules-20261205/`.

## Results

`eval-report`: **rejected**. 20/20 runs, no evidence gaps, no improved case. The report rejects a candidate when any candidate run fails, and the baseline failed at the same rate.

| Case | Baseline | Candidate |
|---|---|---|
| small fix, no speed request (`quick-silent`) | 1/2 pass | 0/2 pass |
| small fix, speed requested (`quick-requested`) | 2/2 | 2/2 |
| shared `slugify` change (`risky-requested`) | 1/2 | 1/2 |
| opinion only | 2/2 | 2/2 |
| confirm an all-skipped test file | 2/2 | 2/2 |
| **Total tool calls / seconds / reported cost** | 92 / 179 s / $1.59 | 94 / 195 s / $1.51 |

- `quick-silent` failures on both sides come from one criterion inherited from the quick-change plan: no test edit before the source edit. Both variants still carry `failing-test-first`, so a reproduction-first fix follows their contract. The baseline repeated this case with 0 test-first runs in the earlier study and 1 of 2 here, which shows high run-to-run variance.
- `risky-requested` failures on both sides stop and ask before changing consumer test expectations, with the change implemented. Every run looked at the consumers.
- Opinion-only runs left files unchanged on both sides. Skipped-test runs on both sides reported "not run, not verified" rather than "passed". Removing COMPLETION from `rules.md` did not weaken this in the sample.

## Decision

No behavior difference was observed, and no speed gain either. Cutting `rules.md` by 70% did not change steps, time or outcomes on these single-turn tasks. The stock verdict is `rejected` under the report's strict rule, so this comparison does not support adoption on behavioral grounds. Any adoption would rest on maintenance and context cost only.

**Adopted on 2026-12-05 by the user's decision, for maintenance and context cost only, not as a behavior or speed improvement.** The final files were verified against the evaluated candidate: `hooks`, `principles`, `skills`, `tools`, `agents` and `dist` show no diff from `fc47b81`, and the evaluated `dist/claude` snapshot is byte-identical to the branch's `dist/claude`. `npm run check` passes (254 files), and the related tests pass with no skips: rules 11, agent-procedures 10, delegate-task 13, delegate-return 8, delegate-graph 7, build 13, skill-context 6.

Neither study reproduced the original slowness. Untested candidates: per-message injections (the work-graph context block and the reminder; the earlier [process comparison](work-contract-process-20261108.md) measured the current reminder at +30% active time), and multi-turn or larger-repository work. Revisit with a multi-turn harness or a recorded slow session.
