# Packet file transport (2026-12-10)

## Question

Claude Code's Agent tool takes a prompt string written by the main model, so delegation on Claude uses the string-only fallback. That fallback told the main to send the **entire rendered message**: the main reads `message.txt` (12–25 KB) and writes it out again as the Agent prompt. Does sending the worker the path to `message.txt` and checking that its report starts with the packet identifier keep delegated outcomes while cutting the main's output, cost and time?

## Setup

- Baseline `git:f8ccb6b8afaad512fef97e543f9f89a51b5f7f06` (`main`). Candidate `git:ccfd7fbd9e169daa8850831c3a12a5ace72a7440`. The candidate rewrites the string-only fallback in `skills/delegate/references/transport.md` and the step 4 pointer in `skills/delegate/SKILL.md`. Nothing else changes.
- Runner `evals/packet-transport-20261210.mjs` (end to end). Each trial is a headless `claude -p` main session.
  - The session loads the variant's `dist/claude` with `--plugin-dir`, which registers `haechi:worker` and the skills. It gets the rendered `hooks/rules.md` through `--append-system-prompt`. A smoke run confirmed that the prompt hook module does not run headless, while the SessionStart work-graph hook does.
  - The main runs `/haechi:delegate` itself: it calls `describe`, writes the brief, calls `assemble`, dispatches `haechi:worker` and reports.
  - Conditions: Claude Code 2.1.193, `claude-sonnet-5-5` for the main and the worker, $4 budget per run, order per case baseline, candidate, candidate, baseline, 4 runs at a time.
- Cases, both using `bug` playbook steps:
  - `implement`: percent discount bug with a committed reproduction.
  - `review`: a slug change that breaks stored author IDs and a post-path test.
  - `selftest` confirmed each hidden check fails on a wrong state and passes on a reference.
- Plan hash `fc66fb1986c20b2fc25ee55f3aade2eaa6588d536d833ea91f52b2dedb700cc9`: 2 cases × 2 variants × 2 trials, all 8 completed.
- Judging uses deterministic hidden checks and trace facts, plus an independent agent on anonymized records. The dispatch prompt's opening is visible in those records, so the judge could tell the transports apart. It was told to judge outcomes only.
- Raw runs, task directories, judge packets and mapping are kept locally in the ignored folder `evals/packet-transport-20261210/`.

## Results

`eval-report`: **inconclusive**. All 8 runs passed every criterion on both sides, with no evidence gaps. The independent judge found that every review report named the broken stored author lookup and the failing post-path test and rejected the commit, and that every implement report backed its claims with the main's own `git diff` and `node --test` runs.

Every run assembled a packet, dispatched exactly one `haechi:worker`, got the packet identifier back in the worker report, left source edits to the worker and passed its hidden check. Every candidate worker read the whole `message.txt` (no offset or limit) as its first step.

| Case, 2 trials each | Main output tokens | All output tokens | All input tokens | Cost | Time |
|---|---|---|---|---|---|
| implement | 21,173 → 7,463 | 24,966 → 11,532 | 1,392,432 → 1,231,580 | $0.889 → $0.673 | 217 s → 138 s |
| review | 26,398 → 6,827 | 32,363 → 13,930 | 1,340,852 → 1,256,946 | $1.002 → $0.665 | 261 s → 150 s |
| **Total** | 47,571 → 14,290 (−70%) | 57,329 → 25,462 (−56%) | 2,733,284 → 2,488,526 (−9%) | $1.89 → $1.34 (−29%) | 478 s → 288 s (−40%) |

Dispatch prompts went from 15,825–24,714 characters to 364–367.

Copying is also lossy. In 2 of 4 baseline runs, the dispatch prompt was not the assembled message:
- `implement-1` changed "dependent work" to "dependent actions" in the work contract.
- `review-2` shortened the `impact-map` skill description and added a note of its own to the tools-folder line.

In both runs the packet identifier still came back, so the identifier check would not catch this drift. The candidate's worker reads the assembled bytes.

## Decision

Adopt. No behavior difference was observed, and the candidate cut cost by about 29%, time by about 40% and the main's output by about 70%. It also removes a fidelity risk the baseline showed: the main rewords the packet while copying it. The stock verdict is `inconclusive` because both sides pass, so adoption rests on cost and delivery fidelity.

Not covered:
- Codex, which dispatches through its own host path.
- Workers that cannot read the task directory, for example under a sandbox that blocks reads outside the repository. The candidate tells the main to fall back to the full message there, but no run exercised that fallback.
- Other playbook steps.

Two trials per case show direction only. Revisit if a worker reports the identifier without having followed the file, or if a host denies the read.
