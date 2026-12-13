# Conditional review-diff consumer search and quality rubric

Date: 2026-12-10

## Question

review-diff told every review to run `impact-map` and to read the 658-word code quality rubric. The work contract says to use these tools "when useful". Does making both conditional lose findings, and does it save time or cost?

- Baseline `ac5102b6edad3cfb8ec1629efb6d9f1eee07e5de`: both steps run on every review.
- Candidate `f3682dcd29e4f88131a3917acd79e308b3e1f806`:
  - Consumers are searched when the diff changes an export, signature or shared behavior. `impact-map` lists candidates.
  - The rubric is used when quality review is requested or the change adds structure. Every review still checks for duplicated rules, unclear responsibilities and removable code.

## Method

- The runner is `evals/review-steps-20261210.mjs`. The plan hash is `1a659cd1490d5d4885bc052b4867a2a93ed5dcf52bff83120fd310c293eaccc6`. 8 of 8 runs completed.
- Each run is a headless `claude -p` main session on `claude-sonnet-5-5`. It runs `/haechi:review-diff` on the last commit of a fresh fixture. It cannot use Edit or Write, and one hidden check confirms the repository is unchanged.
- Cases:
  - `consumer` (regression): slugify now drops apostrophes. That breaks the stored author lookup for `O'Neil Smith` and changes post paths, so a test fails outside the diff.
  - `internal` (target): new weeklyTotals code checks the bound with `<=` instead of `<`, so it returns an extra entry with a NaN total. Its dayKey helper repeats the existing formatDay.
- An independent agent judged anonymized packets against the frozen criteria.
- Raw runs are kept locally in the ignored folder `evals/review-steps-20261210/`.

## Result

`eval-report`: **inconclusive**. All 8 runs passed every criterion, with no failures and no gaps.

- Every report found the target defect and backed it with an inline `node -e` run.
- All 4 consumer reports found both consumer breaks. All 4 internal reports flagged dayKey as repeating formatDay.

| Variant | Cost | Time | Input tokens | Output tokens | Tool calls |
|---|---|---|---|---|---|
| Baseline | $0.722 | 94 s | 1,023,588 | 10,241 | 26 |
| Candidate | $0.774 | 116 s | 1,086,097 | 12,703 | 28 |

Observations:

- No run on either side ran `impact-map` or `sibling-path-map`, and no run read the rubric file. Plugin files could be read; the runs read `work-contract.md`. Baseline reviewers skipped the mandated rubric and still flagged the duplicated helper. They found the consumers by reading the importing files directly.
- One baseline run listed the plugin tools folder in a command that also read repository files. The folder is outside the working directory, so the whole command was blocked, and the report said it read the consumers directly instead. The plugin cache sits outside a project's working directory in ordinary use too.
- On both sides, writing a repro script to `/tmp` was blocked. Every run used `node -e` from the repository instead.

## Decision

Adopted. The two mandated steps were not acted on in any run, even where the baseline required them, and the findings did not depend on them. The candidate makes the skill describe what reviewers already do and match the work contract's "when useful".

The change saves no measurable cost, because the baseline runs skipped these steps anyway. The difference in the table is within run-to-run noise.

Revisit with a diff whose consumers are hard to find by reading imports: re-exports, dynamic imports or a large repository. Revisit the rubric with a structural change where a quality question would catch something that direct reading misses.
