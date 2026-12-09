# Performance records

## Where records go

| What | Where |
|---|---|
| Measurement record: pre-registration, then problem, method, result, interpretation, next; environment, verdict table, excluded rows, raw-data path, variant hashes | Repository measurement folder, committed |
| One-line conclusion and baseline numbers | the area's main doc — committed |
| Rejected idea / open issue | Repository rejection or issue record, committed |
| Raw data and harness | `<notesDir>/perf-runs/<topic>` — never the scratchpad or a worktree that will be deleted |

## Rejected-idea entry format

`rejected-staleness.mjs` parses exactly this. Each entry starts with a `## ` heading and has no other `## ` line inside it. Each key is one line, written `Key: value` — no bullets, no bold. Required keys: `Base` (a commit in the current branch's history), `Paths` (comma-separated, each must exist at Base or now), `Revisit when`. Optional: `Dependencies` (comma-separated `name@version`, version required), plus free-text keys such as `Tried`, `Result`, `Data`. An entry that breaks these rules is reported `invalid` with the reason — fix the entry.

```markdown
## Virtualize the order list
Base: 3f2a91c
Paths: src/orders/OrderList.tsx, src/orders/useOrders.ts
Dependencies: react-window@1.8.9
Tried: windowed rendering of rows
Result: p50 first row 410 → 395 ms, inside noise (±30 ms)
Data: 5,000-order fixture
Revisit when: the list passes 20,000 rows or react-window 2 ships
```
