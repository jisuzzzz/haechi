// Pure rule logic shared by the Claude Code mod and the Codex hook. No file or process access here:
// connectors read files and pass text in, so both tools render the same block from the same input.

export interface InjectionState {
  shown: boolean
  compacted: boolean
}

// Full block on the first prompt and on the first prompt after a compaction; nothing otherwise, as on Codex
export const nextInjection = (state: InjectionState): { mode: 'full' | 'skip'; state: InjectionState } =>
  !state.shown || state.compacted
    ? { mode: 'full', state: { shown: true, compacted: false } }
    : { mode: 'skip', state }

export const fullBlock = ({ template, pluginRoot }: { template: string; pluginRoot: string }): string =>
  template.replaceAll('{{pluginRoot}}', pluginRoot).trim()

// Prompt-time context does not reach subagents. The task packet carries repository rules and commands.
export const spawnAppendix = (pluginRoot: string): string => [
  '[haechi] Repo facts for this task:',
  `- haechi tools: ${pluginRoot}/tools/`,
  '- use the repository instructions and execution details supplied in the task packet',
  '- resolve missing details from repository instructions and project configuration, then ask the orchestrator if needed',
  '- report open questions to the orchestrator',
].join('\n')
