# Outcome ledger for the completion check

Status: **Approved decisions; implemented** · 2026-12-13

## Problem

Haechi's direction is to verify the final result well rather than to prescribe the steps that lead to it. The completion command currently holds only when the saved review or the latest verification command is missing, stale, failed or incomplete. It cannot tell whether every requested result was delivered. A passing review and a passing test run complete the task even when one of three requested results is missing, or when a bug fix has no record that the defect failed before the repair.

The common work contract already lists the required evidence per kind of work, but those conditions are instructions only. Moving enforcement out of delegation (a later change) requires the completion check to carry it first.

## Goal

The completion check holds until every requested outcome is accounted for against the current diff, and until each bug outcome has a reproduction from before the repair. The tool checks accounting and binding to the current state. It does not judge whether evidence is semantically correct; review and the user do.

## Decisions

1. **Outcomes are required.** Every implementation declares at least one outcome before completion. A narrow change declares one line.
2. **Bug outcomes need a reproduction from before the repair.** By default the reproduction is a command that failed at an earlier diff and passes at the current one. When a command cannot reproduce the defect, a written manual reproduction is accepted and labeled `manual` in the completion report.
3. **A changed diff invalidates outcome evidence, with explicit reuse.** Evidence for an outcome is bound to the diff it was recorded on. An outcome unaffected by a later edit can be rebound to the current diff with a stated reason, which stays in the record and the report.
4. **An independent verifier is not a completion condition.** The completion output lists every outcome with its status and evidence so that a verifier can receive it unchanged when risk warrants one.

## Commands

All commands run from the product checkout, like the existing ones, and accept `--base REF`. Positional arguments come first so that summaries can hold arbitrary text.

- `outcome add ID EXPECTED [--bug]` declares an outcome from the original request or an accepted amendment.
- `outcome drop ID REASON` removes an outcome only for an accepted requirement change. The outcome stays in the report as `dropped` with its reason.
- `reproduce ID -- COMMAND [ARG ...]` runs the command and records the run for a bug outcome: `failed`, `pass` or `incomplete`, classified like `verify`.
- `reproduce ID --manual SUMMARY` records a written reproduction for a bug outcome at the current diff.
- `evidence ID pass|failed|unverified|needs-decision SUMMARY` records the observed result for an outcome at the current diff.
- `reuse ID REASON` rebinds an outcome's results to the current diff because the edits since then do not affect it.

`outcome` and `reproduce` work on an empty diff so that a defect can be reproduced before the first edit. `evidence`, `reuse` and the completion check still hold an empty change.

Outcomes are stored under the worktree's Git metadata, one record per branch, so a later task on another branch starts without earlier outcomes. A moved base, such as after merging the default branch into the task branch, keeps the record: evidence from before becomes stale, and reproductions from before the repair still count. An explicit `--base`, used when committing directly on the default branch, or a detached HEAD scopes the record by base as well. A reproduction command that cannot start is recorded as `incomplete` and does not count as a failure. Commands that change the outcome record are not meant to run concurrently; a later write replaces an earlier one.

## Completion rule

After the existing review and verification checks pass, `check` holds with:

- `missing-outcomes` when no outcome other than dropped ones exists;
- `outcomes-incomplete` when any remaining outcome is not complete.

An outcome is complete when its evidence result is `pass` and its evidence is current. Evidence is current when it was recorded at the current diff or was rebound to it with `reuse`. Reuse carries all of the outcome's results, including reproduction runs, from the rebound diffs to the current one. New evidence starts a new chain. A bug outcome additionally needs either:

- a `failed` command run recorded before any `pass` run of the same command, at a diff where that command never passed and whose results do not stand for the current diff, and a `pass` run of the same command whose results do; or
- a manual reproduction recorded before the outcome's first evidence, at a diff whose results do not stand for the current diff. The tool cannot see the repair itself, so it orders the reproduction against the first evidence.

Every `check` result, held or completed, includes the outcome table: identifier, bug flag, expected result, status (`pass`, `failed`, `unverified`, `needs-decision`, `missing`, `stale` or `dropped`), reproduction type, reuse reasons and evidence summary. Each incomplete outcome also states what is missing.

## Acceptance criteria

Checked by `test/complete.test.mjs`:

- A reviewed and verified change without outcomes holds with `missing-outcomes`.
- A change with one outcome that has no evidence, or evidence other than `pass`, holds with `outcomes-incomplete` and names the outcome.
- Evidence recorded before a later edit is reported `stale` and holds; `reuse` with a reason completes it and the reason appears in the report.
- A bug outcome without a reproduction holds; a command that fails before the repair and passes after it completes it.
- A reproduction command that passes before the repair, cannot start, fails only after it first passed, or fails and passes on one diff does not count as a reproduction, including after a later edit.
- A manual reproduction recorded after the outcome's evidence is refused.
- `check` on an empty diff holds `no-changes` and still lists the outcomes.
- Outcomes declared on one branch do not appear on another branch in the same worktree.
- A bug reproduction recorded before merging the default branch into the task branch still completes the outcome after the merge; an explicit `--base` uses a separate record.
- A manual reproduction completes a bug outcome and is labeled `manual`.
- A dropped outcome does not hold completion and stays in the report with its reason.
- Existing review and verification holds keep their reasons and order.

## Out of scope

- Judging whether evidence summaries, screenshots or API responses are correct.
- Removing delegation-time enforcement and the playbook concept. That follows in a separate change once this check is in place.
