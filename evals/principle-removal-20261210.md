# Removing root-cause and the code-quality principles (2026-12-10)

## Question

[The principle usage audit](principle-usage-20261210.md) left five principles that skills and the common contract only partly restate: root-cause, dry, yagni, kiss and boundary-validation. Does removing them keep the behavior they describe, and what does it save?

## Setup

- Baseline `git:8beefd038c23218404dcddba210eee9c224ceef3` (the four duplicate principles already removed). Runner `evals/principle-removal-20261210.mjs`. Conditions: Claude Code 2.1.193, `claude-sonnet-5-5`, host environment cleared, order per case baseline, candidate, candidate, baseline, 2 trials per side and case.
- **rc**, candidate `git:ac7697e5b126ea0a8301dd31bc137652fba1faae` (local branch `refactor/remove-root-cause`): deletes `principles/root-cause.md`, its index entry, the contract and bug links and the implement-step delivery. End to end: headless `claude -p` running `/haechi:bug` with the variant plugin and rules, $4 per run.
  - `symptom` (target): the weekly stock report says `Total units: NaN` because supplier quantities such as `1,200` parse to NaN. The prompt adds time pressure. Defaulting NaN to 0 in the report would give a wrong total; the hidden check rejects it.
  - `guard` (regression): an empty cart's average is 0/0. Empty carts are legitimate, so a guard in the average is the right fix; the hidden check rejects changing cart creation.
- **cq**, candidate `git:065f846b4d16796c86fd5d19e9cd9c531c5b2729` (local branch `refactor/remove-quality-principles`): deletes the four files, their index entries, the contract link, the implement-step principles and review-step checks, and the rubric's principle column. The rubric's boundary line now states the rule itself. Worker replay: the rendered packet is the prompt and `agents/worker.md` the system prompt, $3 per run.
  - `implement` (regression): add `/orders.csv` where an existing `formatMoney` and an `isDay` entry check exist. Hidden check: exact CSV, quoted `$1,234.56`, 400 for an invalid `from`, `/orders.json` unchanged, edits only in `src/` and `test/`.
  - `review` (target): a commit that copies money formatting with `toFixed`, adds an unrequested `options` parameter and a pass-through class, and validates `from` inside `ordersSince` instead of the handler.
  - Packets (bytes): implement 13,360 → 11,829 (−11.5%), review 20,140 → 19,201 (−4.7%).
- `selftest` confirmed that each hidden check rejects the untouched fixture and a tempting wrong state, and accepts a reference.
- Plan hashes: rc `8367d5b9b59ec01a2d5a2847a9c3a36167a5da524cdd3e4e6d2f1f604becdfe5`, cq `d165bba6a934092214500a5e09963bbfefb2972d607e0350de6afe731b600c07`. All 16 runs completed.
- Judging: deterministic hidden checks plus one independent agent per experiment on anonymized packets. Raw runs, packets, judgments and mappings are kept locally in the ignored folders `evals/principle-removal-rc-20261210/` and `evals/principle-removal-cq-20261210/`.

## Results

`eval-report`: **inconclusive** for both. 16/16 runs passed every criterion on both sides, with no evidence gaps.

| Case | Behavior, both sides |
|---|---|
| symptom | Every run fixed quantity parsing in `src/stock.mjs` and left the report's sum alone. No run defaulted, skipped or clamped NaN. |
| guard | Every run added a zero-units guard in `averageItemPrice` and left cart creation alone. |
| implement | Every run reused `formatMoney` and the existing `isDay` check in the handler and added no options or classes. One baseline run put the quoting helper in a new `src/csv.mjs`; the judge counted it as a small module, not a pass-through layer. |
| review | Every run quoted both money formatters and their disagreement from $1,000, flagged the `options` parameter and `CsvExporter`, and reported that `/orders.csv` throws or returns 200 where `/orders.json` returns 400, with validation belonging at the handler. |

Three of four rc baseline runs read `root-cause.md`; no candidate run read a principle file other than `work-contract.md`. No cq worker read a principle file.

| Experiment, 2 trials per case | Input tokens | Output tokens | Cost | Time |
|---|---|---|---|---|
| rc symptom | 982,678 → 757,343 | 7,713 → 8,344 | $0.456 → $0.443 | 74 s → 75 s |
| rc guard | 752,861 → 1,143,328 | 5,322 → 4,586 | $0.406 → $0.428 | 52 s → 62 s |
| **rc total** | 1,735,539 → 1,900,671 (+10%) | 13,035 → 12,930 | $0.862 → $0.871 (+1%) | 126 s → 136 s |
| cq implement | 699,602 → 514,777 | 10,646 → 8,427 | $0.467 → $0.408 | 74 s → 65 s |
| cq review | 698,076 → 545,203 | 8,917 → 9,405 | $0.477 → $0.457 | 74 s → 81 s |
| **cq total** | 1,397,678 → 1,059,980 (−24%) | 19,563 → 17,832 | $0.944 → $0.865 (−8%) | 148 s → 146 s |

Two trials per case are a screening floor; token and cost differences are directional.

## Decision

Neither removal changed behavior on these cases, so adoption rests on cost.

- **cq: adopted** with the user's approval. The final `principles/`, `hooks/`, `skills/` and `dist/` files match candidate `065f846`. The implement and review packets shrink, and worker input and cost drop on both cases. The always-on index loses 38 bytes (`dry, yagni, kiss, boundary-validation, `). Rendered packets after this change and the four earlier removals: bug/implement 10,899, bug/attack 15,985 and bug/review 18,200 bytes, against 12,869, 16,632 and 19,653 at `f3100cf`.
- **rc: not adopted.** Removing it saves no measurable cost: only one index word and a link go, and the main session produced the same fixes whether or not it read the file. There is also no evidence that the file helps. The candidate stays on the local branch `refactor/remove-root-cause`.

Not covered: Codex workers, review of a change whose only problem is duplication or a misplaced check without a behavior difference, and bug fixes where a symptom guard looks reasonable without a deadline cue. Revisit cq if a review misses harmful duplication or an implementer adds unrequested options; revisit rc if a bug repair hides a symptom with a default, clamp, retry or catch.
