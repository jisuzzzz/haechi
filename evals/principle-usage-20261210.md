# Principle usage audit (2026-12-10)

## Question

Which principle files do agents never read, or receive only as a copy of a rule that a skill or the common contract already states? Remove those, and list the rest as keep or needs-eval.

## Method

- Base: `f3100cf` (`main` `ac5102b` plus the attack-the-premise removal, PR #49). Line numbers below refer to that commit.
- Delivery paths were found with `git grep` outside `dist/` and `evals/`: the `hooks/rules.md` principle index, `principles/work-contract.md` links, skill links, delegation step `principles`/`checks` (`skills/delegate/references/handoffs.md` and playbook `haechi-handoffs` blocks) and `NOTICE`.
- Reads were counted from tool calls in the ignored local traces under `evals/*/runs/`: Claude stream-json `Read`/`Bash`, Codex `command_execution`, Codex rollout tool calls and normalized `actions.jsonl` commands. Judge folders were excluded.
- Claude traces (68 runs: bug-steps, premise, quick-change-path, slim-rules, packet-principles, packet-transport) read no principle file other than `work-contract`. None of them used feature, preview, perf or review. Codex traces (November, older Haechi versions that linked principles for direct reading) are listed for comparison as the number of trace files that read each file.

## Results

| Principle | Delivery | Claude reads | Codex files | Same rule elsewhere | Decision |
|---|---|---|---|---|---|
| agent-defects | review step `checks` only | 0 | 0 | `skills/review-diff/SKILL.md:24`, delivered in the same review packet; its one extra item now lives there | removed |
| failing-test-first | `work-contract.md:13`, `bug/SKILL.md:10`, implement step | 0 of 16 bug runs | 88, always read together with root-cause | `work-contract.md:10` and `:25`, `bug/SKILL.md:27-28`, `implement-work/SKILL.md:12` | removed |
| real-artifact | `work-contract.md:29`, parity and design steps | 0 | 0 | `work-contract.md:28-29`, `screen-compare` (in the same packets), parity completion `handoffs.md:104` | removed |
| sibling-paths | attack step `principles`, review step `checks` | 0 | 16 | `sibling-path-map/SKILL.md:10`, `attack-tests/SKILL.md:18`, `review-diff/SKILL.md:24,46`, all in the same packets | removed |
| root-cause | index, `work-contract.md:13`, `bug/SKILL.md:10`, implement step | 0 of 16 bug runs | 88 | Do repeats `bug/SKILL.md:23,25`; the Check (symptom-hiding fixes) exists only here and no packet carries it | needs eval |
| dry, yagni, kiss | index, `work-contract.md:11`, implement step, review step `checks`, code-quality rubric | 0 | 140, 139, 140 | partly `code-quality.md:13,15,21-22`, `work-contract.md:11` | needs eval |
| boundary-validation | index, `work-contract.md:11`, implement step, `code-quality.md:17` | 0 | 140 | `work-contract.md:11` | needs eval |
| behavior-tests | index, `work-contract.md:13`, implement, attack and review steps | 0 | 87 | named by `review-diff/SKILL.md:38` | keep |
| evidence-levels | index, review step, `code-quality.md:5` | 0 | 63 | 1–5 scale exists only here | keep |
| explain-the-number, benchmark-checklist | perf only, measure and audit steps | no Claude perf runs | 19, 26 | `audit-experiment/SKILL.md:35` cites benchmark-checklist items by number | keep |
| ui-design | `preview/SKILL.md:16` | no Claude preview runs | 63 | none | keep |
| clear-writing | `rules.md:19` summary, answer, document, mr | 0 | 13 | `rules.md:19` is a summary only | keep |

Rendered Claude packets with every required field filled with a one-character value (`describeStep` and `renderPacket` from `dist/claude/tools/delegate-task.mjs`, base `f3100cf` → this change):

| Step | Before (bytes) | After (bytes) | Change |
|---|---|---|---|
| bug/implement | 12,869 | 12,431 | −438 (−3.4%) |
| bug/attack | 16,632 | 16,129 | −503 (−3.0%) |
| bug/review | 19,653 | 19,140 | −513 (−2.6%) |
| feature/design, feature/parity | 15,926, 15,882 | 15,576, 15,532 | −350 (−2.2%) |

None of the removed files was in the always-on index, so per-prompt context is unchanged.

## Decision

Removed agent-defects, failing-test-first, real-artifact and sibling-paths with the user's approval. Each rule still reaches the same agents through text that is already delivered with it, so no behavior run was made for this removal. The gain is smaller packets and one copy of each rule to maintain. Root-cause and the four code-quality principles go to a separate evaluation because their removal changes text that only they deliver.

Revisit if a review misses a sibling-path or agent-typical defect, a bug repair lacks failing-before evidence, or an API or screen claim rests on code reading while the real output was available.
