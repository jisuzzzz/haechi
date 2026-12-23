# Repository data

This repository uses no sensitive data. Do not add real personal, patient, or payment data.

## Language

Write plugin-owned instructions, configuration/setup text, generated guidance and maintained documentation in English. Preserve user-provided content, intentional multilingual examples and parser/test literals, and immutable historical evidence in their original language. Chat responses may follow the user's language.

## Development and handoff

Use Node.js 24 for the Cloud development environment. Run `npm run check` to verify generated files. Run relevant tests individually with `node --test test/<file>.test.mjs`; do not run `npm test` or `npm run test`.

Run type checking with `npm run typecheck`. Tests are under `test/`. The build generates `dist/claude` and `dist/codex`. Exclude those directories and `test/` from logic-line counts using Git exclusion pathspecs.

For background on the Cloud migration, read `docs/cloud-handoff-2026-10-30.md`. It records decisions, status, verification and remaining work as of 2026-10-30, with links to the design and historical carryover. Current repository rules take precedence over historical notes.

### Git workflow

Use GitHub with `gh`. The default and protected branch is `main`. Name task branches `<type>/<slug>`, such as `refactor/slim-rules` or `fix/login-redirect`. Use concise imperative English commit subjects. Use Summary, Changes and Validation sections in pull requests. Assign a reviewer only when requested, and enable auto-merge only with user approval.

## Commit attribution

Use `jisuzzzz <meked@naver.com>` as the human Git author for this repository. Set repository-local `user.name` and `user.email` accordingly in each environment before creating commits. Do not add alternate identities for the same person as `Co-authored-by` trailers.

Include `Co-authored-by: Codex <codex@openai.com>` in commits created with Codex assistance, including the final squash merge commit.
