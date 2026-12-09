---
name: review
description: Review — judge a diff or an area of existing code without changing it, using review-diff for the evidence standard and independent reviewers when useful. Use for /haechi:review, when the user asks to review a merge request, a branch, uncommitted changes or an area of code.
---

# Review requested code

Apply the [common work contract](../../principles/work-contract.md) within the task's scope; this skill adds methods.

How to judge — the order to look in, the three buckets, the evidence each needs, the report shape — is in /haechi:review-diff, so every review uses the same bar. This file adds only what is specific to a review request.

## Task focus

Review without code edits. The easy mistake is fixing what you find during the review. Example: "Review `src/invoices` and report findings; the user decides what to fix."

## Steps

1. **Pick the mode.**
   - Diff review (default): a merge request, a branch against its base, or uncommitted changes.
   - Area review: existing code with no diff, for example "review `src/orders`". Inspect the target and relevant consumers for defects, risks and evidence-backed quality improvements. Separate improvement suggestions from proven defects; taste alone is not a finding.
2. **Establish scope.** Read the target and its intent from the request, merge request description or commit messages. Report unresolved product expectations rather than deciding them yourself. Ask only when unresolved intent would materially change the review; continue independent checks.
3. **Set the focus.** Default: logic defects, excess (code that does more than needed), sensitive data and safety. If the user names a focus, use that instead.
4. **Run.**
   - Diff review: use /haechi:review-diff. Use a separate verifier worker with /haechi:review-diff through /haechi:delegate when risk or separate context makes independent review useful. File and line counts may help estimate scope but do not decide delegation.
   - Area review: use the [code quality rubric](references/code-quality.md) alongside logic review. A base or diff is not required; inspect the target, its dependencies, consumers and relevant tests. Use review-diff's evidence and reporting rules, but skip diff-specific commands and do not invent a change history. Review directly unless independent areas benefit from separate context; then split it with /haechi:delegate into read-only units with the same area scope. Read-only units produce findings, never commits.
5. **Report.** Follow /haechi:review-diff's report rules. The working tree stays unchanged — `git status` shows nothing new from the review.
6. **Follow-up.** Fix nothing during the review. The user decides what to fix; authorized fixes follow the common work contract and relevant repair, implementation or restructuring methods. Posting merge request comments or filing issues is on the ask list.

## Optional: are the tests strong enough?

Only when the user asks. Copy the repo to a temporary folder outside the repository and run /haechi:mutation-check there with `--base <base>` so it mutates the reviewed change, never in the working tree. Report surviving mutants as open questions or test defects, per review-diff.

## Delegation contracts

The block below lists this playbook's delegated steps. [Shared steps](../delegate/references/handoffs.md) explains how entries are merged and what each field means.

```haechi-handoffs
{
  "review": {}
}
```
