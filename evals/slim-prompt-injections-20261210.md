# Slim per-prompt injections (2026-12-10)

## Question

Can the two per-prompt injections named as untested candidates in [the slim-rules evaluation](slim-rules-20261205.md) be removed or reduced: the work-graph context block and Claude's per-turn reminder?

## Changes

- `80a3fa9`: the work-graph hook block drops from about 330 to 83 words. It keeps the trigger to use the work-graph skill, `currentSession`, the untrusted-data notice and the `needsAttention` rule; the recording procedure it repeated is already in `skills/work-graph/SKILL.md` and `references/commands.md`. An unchanged snapshot with unreadable references now repeats a one-line warning instead of the full block on every prompt.
- `686d584`: Claude no longer adds the reminder after the first prompt. It delivers full rules on the first prompt and after compaction or clear, as Codex already did.

## Evidence

- Observed before the change: in one Claude session on 0.5.1, a single stale reference (`referenceIssueCount: 1`) made the full work-graph block arrive on every prompt alongside the reminder.
- [The process comparison](work-contract-process-20261108.md) recorded the current reminder at about +30% actor time in its matched sample. It is a two-trial retrospective analysis, not proof of cause.
- `evals/failures.md` has no failure tied to the absence of the reminder. Codex has run without a per-turn reminder.
- Hook tests cover the new delivery: the second prompt with an unchanged snapshot gets one line, and Claude passes later prompts through unchanged.

## Not measured

Both changes act only from the second prompt onward. The Harbor runner sends one Codex instruction, and the `claude -p` runner in [the quick-change study](quick-change-path-20261205.md) is single-turn, so neither exposes these changes. No behavioral comparison was run.

## Decision

Adopted on 2026-12-10 by the user's decision, for context cost only, not as a demonstrated behavior or speed improvement. If later sessions miss skill selection, completion evidence or work-graph notices, revert `686d584` or `80a3fa9` independently, and build a multi-turn runner before changing per-prompt delivery again.
