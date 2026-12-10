---
name: feature
description: Develop requirements, dependencies and an implementation approach for new or deliberately changed behavior. Use for /haechi:feature or when those methods help an authorized product change.
---

# Develop a change

Apply the [common work contract](../../principles/work-contract.md) within the task's scope; this skill adds methods.

## Methods

1. **Establish the intended behavior.** Identify who uses it, the trigger, expected result, relevant exceptions and behavior to preserve. Reuse accepted requirements. Use /haechi:spec when synthesis of interacting requirements helps.
2. **Establish the design reference.** For visible UI or interaction changes, use an accepted and checked reference that covers the need. Use /haechi:preview for missing states or design choices before dependent implementation. Retain the selected reference and checked interactions for the real application comparison.
3. **Check external contracts.** Verify that the backend/API/dependency supports required fields, parameters and states. Use the installed version's source or authoritative documentation.
4. **Choose units and interfaces.** Inspect entry points, existing components, tokens, consumers and tests. Settle shared interfaces before dependent work; separate file ownership when delegation helps. A file count alone does not justify parallel work.

Use [complete](../complete/SKILL.md) to start review on the first working diff and check its recorded result at implementation completion.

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
