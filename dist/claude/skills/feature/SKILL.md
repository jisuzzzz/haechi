---
name: feature
description: Develop requirements, dependencies and an implementation approach for new or deliberately changed behavior. Use for /haechi:feature or when those methods help an authorized product change.
---

# Develop a change

Apply the [common work contract](../../principles/work-contract.md) within the task's scope; this skill adds methods.

## Methods

1. **Establish the intended behavior.** Identify who uses it, the trigger, expected result, relevant exceptions and behavior to preserve. Reuse accepted requirements. Use /haechi:spec when synthesis of interacting requirements helps; an existing sufficiently complete account needs no new document or approval.
2. **Establish the design reference.** For visible UI or interaction changes, use an accepted and checked reference that covers the need. Use /haechi:preview for missing states or design choices before dependent implementation. Retain the selected reference and checked interactions for the real application comparison.
3. **Check external contracts.** Verify that the backend/API/dependency supports required fields, parameters and states. Use the installed version's source or authoritative documentation. Identify missing support and resolve any consequential change of scope before relying on a workaround.
4. **Choose units and interfaces.** Inspect entry points, existing components, tokens, consumers and tests. Prefer reuse or a compatible extension when it fits. Settle shared interfaces before dependent work; separate file ownership when delegation helps. A file count alone does not justify parallel work.
5. **Implement the authorized change.** Work directly or assign bounded implementation through /haechi:delegate. Use another task method when a finding changes the next action; do not restart completed requirements or design work merely to enter that method.

Use the common contract's Check section and relevant review/screen methods to decide completion. New behavior and preservation evidence must both cover the final relevant change. Use [complete](../complete/SKILL.md) to start review on the first working diff and check its recorded result at implementation completion.

## Delegation contracts

The block below lists this playbook's delegated steps. [Shared steps](../delegate/references/handoffs.md) explains how entries are merged and what each field means.

```haechi-handoffs
{
  "implement": {},
  "attack": {},
  "review": {},
  "design": {
    "skills": [
      "screen-compare"
    ],
    "principles": [
      "real-artifact"
    ],
    "checks": [],
    "writeScope": "read-only",
    "contextRequired": [
      "repository",
      "designSource",
      "urls",
      "states",
      "artifactLocation",
      "loginContext"
    ],
    "completion": [
      "Use design mode, or variants mode for supplied variant URLs. For a supplied design, return MATCH or MISMATCH with actual rendered comparisons, or BLOCKED with missing evidence."
    ]
  },
  "parity": {}
}
```
