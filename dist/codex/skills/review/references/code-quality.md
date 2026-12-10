# Code quality review rubric

Use these checks for changes and existing code alongside logic review. They are questions, not a score, a pass/fail gate or permission to edit. Prefer the repository's explicit rules and confirmed contracts over assumed framework conventions. Report through review-diff's buckets: a demonstrated wrong result is a defect; an improvement suggestion is report-only, with its current cost and a smaller alternative.

- **Boundaries and abstraction.** Name the extra steps a reader or caller must follow and their concrete cost. A small file, a single export or one caller is not a problem by itself, and a helper that isolates a dependency can be useful with one caller.
- **Duplication.** Quote both locations and name the shared rule that can drift. Similar markup or repeated calls to the same primitive are not enough; similar code with different reasons to change may belong apart.
- **Reuse and moves.** Before recommending reuse, open the shared implementation and check it supports the required behavior. Before moving state or code, inspect its consumers and tests. An intentional editing draft is not automatically a copy of server state.
- **UI component reuse.** Cite the new and existing components, the shared requirement, and how the existing API or a small compatible extension covers it, with the effect on existing consumers. A separate component is justified when reuse would mix responsibilities; similar appearance alone is not duplication.
- **Boundary validation.** When the target handles user input, files, network responses or configuration, check that data is validated where it enters. Find where it is validated before calling an internal check redundant.
- **Readability.** Point to the ambiguous name, condition or indirection and explain what makes the behavior hard to follow. Import order, file length or comment style alone is taste unless an explicit repository rule says otherwise.

Do not invent a finding for every check. If a needed contract or dependency is unavailable, state the open question and the review's limit. No findings is a valid result.
