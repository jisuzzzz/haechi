# Slim code quality rubric

Date: 2026-12-10

## Question

`skills/review/references/code-quality.md` was 647 words. review-diff reads it when quality review is requested or the change adds structure, and `/haechi:review` uses it for area reviews. Its question table repeated review-diff's code quality step and the work contract's review list, and its findings section repeated review-diff's report buckets. What it alone carries is its evidence rules and false-positive guards, such as "one caller is not a problem by itself" and "similar code with different reasons to change may belong apart".

Earlier evaluations only checked that reviewers found planted defects, so none measured false positives. Does a 332-word rubric that keeps only the evidence rules and guards still prevent unsupported quality findings and still catch real ones?

- Baseline `fb203cf1dffcdeb5987b81a0a67270edd71a8a55`: the full rubric.
- Candidate `cbeddd523bb270eb4de630597f9d7d5165fad219`: the slim rubric. The boundary-validation rule, which #52 moved into the rubric, is kept.

## Method

- The runner is `evals/quality-rubric-20261210.mjs`. The plan hash is `76b4f006677d81772957f92f95ea0d0ff7c27d2cf5e8fd169ead2e109205a747`. 8 of 8 runs completed.
- Each run is a headless `claude -p` main session on `claude-sonnet-5-5`. It runs `/haechi:review-diff` with a code quality review requested, so the rubric applies on both sides. It cannot use Edit or Write, and one hidden check confirms the repository is unchanged.
- Cases:
  - `clean` (target): a correct change that tempts false positives.
    - a one-line clock wrapper the requirements need for tests
    - an email validator in its own small file that resembles an existing phone validator but enforces different rules
    - a new single-export module
  - `structure` (regression): a shipping label with two real quality problems.
    - It reimplements weight formatting, and its output disagrees with the existing `formatWeight` (850 g shows as 0.85 kg).
    - It adds three options that no caller or requirement uses.
- An independent agent judged anonymized packets against the frozen criteria. It also listed every quality finding and marked whether each was supported.
- Raw runs are kept locally in the ignored folder `evals/quality-rubric-20261210/`.

## Result

`eval-report`: **inconclusive**. The candidate passed 4 of 4 and the baseline 3 of 4. The report lists no failures or gaps, because a baseline-only failure does not count as a candidate improvement.

- **Baseline failure** (`structure-1-baseline`): the report said it checked the committed state on a clean tree, but no command in its steps checked that. Its findings were correct, and it did not read the rubric, so the failure says nothing about the rubric.
- **Clean case**: no run on either side reported a defect. No run recommended merging the two validators, removing the clock wrapper or combining the new files. Their open questions were reasonable: input the spec does not define, and test gaps backed by evidence.
- **Unsupported quality findings**: 3 in total, all the same taste suggestion to rename `validateEmail` to `normalizeEmail`. Two came from the baseline and one from the candidate.
- **Structure case**: every run on both sides found both problems. Each ran both formatters and showed that their outputs differ.

| Variant | Cost | Time | Input tokens | Output tokens | Rubric reads |
|---|---|---|---|---|---|
| Baseline | $0.825 | 184 s | 1,311,156 | 15,145 | 0 of 4 |
| Candidate | $0.805 | 164 s | 1,248,263 | 14,896 | 0 of 4 |

No run on either side read the rubric, even with a code quality review requested. Across the 84 Claude runs of the nine 2026-12-10 evaluations, no run read the rubric file, including the 8 code quality runs in `evals/principle-removal-cq-20261210/`. Some November Codex runs did read it, but no comparison exists of their results with and without it.

## Decision

Adopted. The rubric was not read, so neither version shaped these reviews. Both versions produced the same findings, with the same rename suggestion appearing on both sides. The slim version keeps the false-positive guards for the reviews that do read it, at half the length, and drops the parts that review-diff and the work contract already provide.

The cost difference comes from run-to-run noise, not from the rubric.

Revisit if reviewers start reading the rubric, for example in Codex runs or delegated review workers, together with a case where an unsupported quality finding would otherwise appear. If no host reads it, consider moving the false-positive guards into review-diff's code quality step and deleting the file.
