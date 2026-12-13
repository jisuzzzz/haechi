# Delegation steps

Each entry is the contract for one delegated step: the skills and principles a worker receives, its write mode, the context fields the main session fills and the fixed completion criteria. `delegate-task.mjs describe <plugin-root> <step>` reads the entry; this file's hash is the form's `contractSha256`, so a change here makes earlier input forms stale. Editing a method skill does not.

Steps identify delegated operations, not an exclusive workflow or a mandatory agent sequence. Any method skill can use any step. Packet assembly also supplies the canonical common work contract. The main session fills the named context fields and task-specific acceptance criteria, for example a bug's failing reproduction or a restructuring's characterization tests in `acceptanceChecks`; detailed procedures and principle bodies stay in their referenced files. `read-only` means repository files remain unchanged; authorized temporary or report outputs must be named separately in `artifactPaths`.

- `implement`: make the assigned change.
- `attack`: challenge an implemented change with adversarial tests.
- `review`: review a diff against the requirements without editing.
- `parity`: compare rendered screens before and after a change.
- `design`: compare rendered screens with a supplied design or variants.
- `measure`: run a pre-registered measurement and return raw results.
- `audit`: re-aggregate a measurement and rate its claims.

```haechi-handoffs
{
  "implement": {
    "skills": [
      "implement-work"
    ],
    "principles": [
      "root-cause",
      "behavior-tests"
    ],
    "checks": [],
    "writeScope": "scoped",
    "contextRequired": [
      "repository",
      "requirements",
      "acceptanceChecks",
      "ownership"
    ],
    "completion": [
      "Report the assigned implement work, its observed results and any remaining scope limitations."
    ]
  },
  "attack": {
    "skills": [
      "attack-tests",
      "sibling-path-map",
      "mutation-check"
    ],
    "principles": [
      "behavior-tests"
    ],
    "checks": [],
    "writeScope": "scoped",
    "contextRequired": [
      "repository",
      "requirements",
      "changedFiles",
      "ownership"
    ],
    "completion": [
      "Demonstrate that tests detect the targeted defects without weakening expected behavior."
    ]
  },
  "review": {
    "skills": [
      "review-diff",
      "impact-map"
    ],
    "principles": [
      "evidence-levels",
      "behavior-tests"
    ],
    "checks": [],
    "writeScope": "read-only",
    "contextRequired": [
      "repository",
      "requirements",
      "base",
      "changedFiles",
      "priorEvidence"
    ],
    "completion": [
      "Report concrete defects with expected and observed behavior and affected consumers.",
      "Distinguish passing checks, failures, missing proof and unresolved expectations."
    ]
  },
  "parity": {
    "skills": [
      "screen-compare"
    ],
    "principles": [],
    "checks": [],
    "writeScope": "read-only",
    "contextRequired": [
      "repository",
      "beforeUrl",
      "afterUrl",
      "states",
      "intendedDifferences",
      "artifactLocation",
      "loginContext"
    ],
    "completion": [
      "Use parity mode. Return PASS or FAIL against real rendered comparisons and the noise baseline, or BLOCKED."
    ]
  },
  "design": {
    "skills": [
      "screen-compare"
    ],
    "principles": [],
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
  "measure": {
    "skills": [
      "run-experiment"
    ],
    "principles": [
      "explain-the-number"
    ],
    "checks": [],
    "writeScope": "read-only",
    "contextRequired": [
      "repository",
      "preregisteredPlan",
      "artifactLocation"
    ],
    "completion": [
      "Return raw tables and execution log without interpretation or an adoption decision."
    ]
  },
  "audit": {
    "skills": [
      "audit-experiment"
    ],
    "principles": [
      "explain-the-number"
    ],
    "checks": [
      "benchmark-checklist"
    ],
    "writeScope": "read-only",
    "contextRequired": [
      "repository",
      "preregisteredPlan",
      "rawData",
      "proposedConclusion",
      "harness",
      "runnerReport"
    ],
    "completion": [
      "Re-aggregate independently and rate claims supported, weak or invalid without a new measurement."
    ]
  }
}
```
