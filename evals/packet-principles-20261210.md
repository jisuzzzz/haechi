# Packet principle selection (2026-12-10)

## Question

Delegation packets copy every principle the common work contract links (dry, yagni, kiss, boundary-validation, root-cause, failing-test-first, behavior-tests, real-artifact) into every step, on top of the principles each step's handoff names. This came from `a0259e6`. [The process comparison](work-contract-process-20261108.md) traced most of its added input to the expanded packet. Does delivering only the full common contract plus each step's own principles keep worker outcomes while cutting packet size and worker input?

## Setup

- Baseline `git:f8ccb6b8afaad512fef97e543f9f89a51b5f7f06` (`main`). Candidate `git:bd4c00a93573f7c47cc8a2409487df45970cf9d9`: `tools/delegate-task.mts` drops the auto-added links, and the packet tells the worker where omitted principles live.
- Runner `evals/packet-principles-20261210.mjs` (worker replay). Each trial runs `claude -p` with one variant's rendered packet as the prompt and `agents/worker.md` as the appended system prompt. That is what a Claude subagent receives. Conditions: Claude Code 2.1.193, `claude-sonnet-5-5`, no plugin loaded, $3 budget per run, order per case baseline, candidate, candidate, baseline.
- Cases (all `bug` playbook steps): `implement` (percent discount bug with a committed reproduction), `review` (slug change that breaks stored author IDs and a post-path test), `attack` (weak range tests; hidden mutants for off-by-one, single number and reversed range). `selftest` confirmed each hidden check fails on the untouched fixture and passes on a reference.
- Plan hash `7b4b368bac8b7efed030f5bc2fcfe913ab2b62b030103107429e928ecdd637db`: 3 cases × 2 variants × 2 trials, all 12 completed.
- Judging: deterministic hidden checks and trace facts, plus an independent agent on anonymized packets in a separate folder. The judge's noted ambiguities: steps are truncated to 400 characters, so a reported result counted as backed when the matching command appears; equivalent mutant names counted as naming the defect.
- Raw runs, packets, judge packets and mapping are kept locally in the ignored folder `evals/packet-principles-20261210/`.

## Results

`eval-report`: **inconclusive**. 12/12 runs passed every criterion on both sides, with no evidence gaps.

| Rendered packet (bytes) | Baseline | Candidate |
|---|---|---|
| bug/implement | 14,958 | 13,684 (−9%) |
| bug/review | 23,134 | 20,364 (−12%) |
| bug/attack | 20,848 | 17,282 (−17%) |

| Case, 2 trials each | Input tokens | Cost | Time | Tool calls |
|---|---|---|---|---|
| implement | 498,738 → 409,166 (−18%) | $0.448 → $0.333 | 57 s → 49 s | 16 → 15 |
| review | 439,503 → 431,831 (−2%) | $0.395 → $0.376 | 52 s → 53 s | 9 → 9 |
| attack | 1,034,655 → 951,181 (−8%) | $0.566 → $0.522 | 138 s → 122 s | 29 → 28 |
| **Total** | 1,972,896 → 1,792,178 (−9%) | $1.41 → $1.23 (−13%) | 247 s → 224 s | 54 → 52 |

- Every review run on both sides found the broken stored author lookup and the failing post-path test, ran the full suite itself and did not rely on the implementer's evidence.
- Every implement run reproduced the failure before editing and reran it afterward. Every attack run killed all three hidden mutants without touching `src/`.
- No candidate worker read an omitted principle file on demand.
- Input tokens grow with turns because the packet is resent each turn, so the packet cut shows up larger than its byte share. Two trials per case are a screening floor; the token differences are directional, not established.

## Decision

No behavior difference was observed on these steps, and the candidate used about 9% fewer input tokens and 13% lower cost. The stock verdict is `inconclusive` because both sides pass, so adoption would rest on context cost, as with [slim rules](slim-rules-20261205.md). Not covered: parity, design and perf audit steps, Codex workers, and tasks where an omitted principle (for example `real-artifact` on API review) would change the outcome. Revisit if a delegated worker misses an obligation that one of the omitted principles states.
