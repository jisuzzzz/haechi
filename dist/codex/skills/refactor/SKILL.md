---
name: refactor
description: Change structure while preserving external behavior — characterize the contract, delete unnecessary code, transform mechanically and migrate consumers. Use for /haechi:refactor or an authorized behavior-preserving change within other work.
---

# Restructure without changing behavior

Apply the [common work contract](../../principles/work-contract.md) within the task's scope; this skill adds methods.

## Methods

1. **Name the structural problem and preserved contract.** Define the intended end state in checkable terms, such as no remaining imports of a retired internal module. Use /haechi:spec when the boundaries need synthesis; settled requirements need no new approval.
2. **Characterize current behavior.** Reuse tests covering observable results or add missing characterization before changing structure. Where affected, cover errors and timing, input mutation, side-effect order and partial writes. An old/new equivalence check on the same inputs can be useful. Use /haechi:mutation-check when a concrete concern suggests the characterization could miss a regression.
3. **Delete before adding structure.** Remove dead code, unused exports and unnecessary checks when in scope. Keep independently verifiable cleanup and mechanical transformations in coherent units under the repo's commit rules.
4. **Transform mechanically.** Use a type-aware rename or codemod for symbol moves, rather than an indiscriminate text replacement. Move files with the repository's appropriate tools. Do not combine an intentional behavior change with a claimed behavior-preserving transformation.
5. **Migrate consumers and retire obsolete paths.** Remove old internal paths once their in-scope consumers are migrated. Do not invent a compatibility layer merely to avoid completing the migration; retain public compatibility explicitly required by the task. Resolve consumers outside the authorized scope before deleting their dependency.
6. **Investigate a broken check.** If it asserts internals, replace it with a behavior assertion and explain why. If observable behavior changed unintentionally, restore it rather than changing the expected result. A necessary intentional behavior change follows the user's authorization and common obligations; choosing another method is not a new approval by itself.

Inspect remaining consumers, unused exports and stale documentation. The common contract governs preservation evidence and any affected rendered behavior, including use of /haechi:screen-compare in parity mode when an independent comparison adds evidence.

## Delegation contracts

The block below lists this playbook's delegated steps. [Shared steps](../delegate/references/handoffs.md) explains how entries are merged and what each field means.

```haechi-handoffs
{
  "implement": {
    "contextRequired": [
      "repository",
      "requirements",
      "pinningEvidence",
      "ownership"
    ]
  },
  "attack": {},
  "review": {},
  "parity": {}
}
```
