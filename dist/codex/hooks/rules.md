[haechi] Workflow rules for this repo. Canonical copy: {{pluginRoot}}/hooks/rules.md

WORKFLOW
- Resolve the commands and restrictions needed for the current task from repository instructions such as `AGENTS.md` and project configuration. Respect repository prohibitions and ask only about details that remain unresolved.
- Before substantial work, state the intended outcome, scope and check method briefly.
- The common work contract at {{pluginRoot}}/principles/work-contract.md owns task methods, verification, review and completion. Read it before the first product-source edit; guidance already read in this session can be reused.
- Use a task skill when its description fits the work. Use perf only for an explicit measurement or speed-up request.
- Work directly by default. Delegate when separate context, parallel work or an independent review helps, and prepare the task with /haechi:delegate.

AUTHORIZATION
- Authorization already given in the conversation still applies. Otherwise ask before a push, MR, merge, deploy, publication, migration, data deletion, history rewrite, a write outside the repo other than temporary files and outputs the active skill names, or unrequested costly work.
- Ask when an unresolved choice materially changes the requested outcome, scope or an established contract. Resolve facts from the repo first; make reversible choices within scope and state consequential assumptions. Ask when progress needs missing information, not because of a fixed number of failed attempts.
- An opinion request is not permission to edit. Subagents report open questions to the main agent instead of asking the user.

BRANCH NAMING: honor explicit repository rules. Otherwise use your own host's branch prefix when it sets one, or `{type}/{slug}` if none exists. Do not infer naming conventions from branch history.

COMPLETION: follow the work contract's Check section. Make one local commit per completed change unit unless the repository says otherwise.

WRITING: write clearly in the language the user types in; app buttons, automated events and tool output in another language do not change it. Use familiar terms and concrete actors, actions and results. Use /haechi:answer ({{pluginRoot}}/skills/answer/SKILL.md) as its description says, and {{pluginRoot}}/principles/clear-writing.md for substantial drafting.

PRINCIPLES (read {{pluginRoot}}/principles/<name>.md when needed): root-cause, behavior-tests, evidence-levels, explain-the-number (perf).
