import { join } from 'node:path'
import { runCheck } from './complete-verification.mjs'
import { digest, hasCode, isDigest, publishFile, readLocalFile } from './work-graph-storage.mjs'

export type EvidenceResult = 'pass' | 'failed' | 'unverified' | 'needs-decision'
type RunOutcome = 'pass' | 'failed' | 'incomplete'
type Run = { diff: string; command: string[]; outcome: RunOutcome }
type Outcome = {
  id: string; bug: boolean; expected: string; dropped?: string
  evidence?: { result: EvidenceResult; summary: string }
  // Diffs whose results stand for the latest bound diff: the evidence diff, then each diff it was reused for.
  stands: string[]; reused: string[]
  manual?: { diff: string; summary: string }
  runs: Run[]
}
type Ledger = { version: 1; outcomes: Outcome[] }

export const evidenceResults = ['pass', 'failed', 'unverified', 'needs-decision']
export const textLimit = 4096
const idPattern = /^[a-z0-9][a-z0-9-]{0,63}$/

const fail = (message: string): never => { throw new Error(message) }
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '' && value.length <= textLimit
const text = (value: unknown, label: string) => nonempty(value) ? value : fail(`Supply a nonempty ${label} of up to ${textLimit} characters`)
const strings = (list: unknown) => Array.isArray(list) && list.every(item => typeof item === 'string')
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

// One ledger per base and branch, so a later task in the same worktree starts without earlier outcomes.
export const ledgerPath = (directory: string, base: string | null, branch: string) =>
  join(directory, 'implementation-outcomes', digest(JSON.stringify([base, branch])) + '.json')

function validOutcome(value: unknown) {
  if (!record(value)) return false
  const { evidence, manual, runs } = value
  return typeof value.id === 'string' && idPattern.test(value.id) && typeof value.bug === 'boolean' &&
    nonempty(value.expected) && (value.dropped === undefined || nonempty(value.dropped)) &&
    Array.isArray(value.reused) && value.reused.every(nonempty) && Array.isArray(value.stands) && value.stands.every(isDigest) &&
    (evidence === undefined || record(evidence) && evidenceResults.includes(evidence.result as string) && nonempty(evidence.summary)) &&
    (manual === undefined || record(manual) && isDigest(manual.diff) && nonempty(manual.summary)) &&
    Array.isArray(runs) && runs.every(run => record(run) && isDigest(run.diff) && strings(run.command) &&
      ['pass', 'failed', 'incomplete'].includes(run.outcome as string))
}

function readLedger(path: string): Ledger {
  let raw: unknown
  try { raw = JSON.parse(readLocalFile(path).toString()) } catch (error) {
    if (hasCode(error, 'ENOENT')) return { version: 1, outcomes: [] }
    throw new Error('Cannot read the saved outcome record')
  }
  const value = raw as Partial<Ledger> | null
  if (!value || value.version !== 1 || !Array.isArray(value.outcomes) || !value.outcomes.every(validOutcome) ||
    new Set(value.outcomes.map(item => item.id)).size !== value.outcomes.length) {
    throw new Error('The saved outcome record is invalid')
  }
  return value as Ledger
}

function find(ledger: Ledger, id: string) {
  const outcome = ledger.outcomes.find(item => item.id === id)
  if (!outcome) fail(`Unknown outcome: ${id}. Declare it with: outcome add ${id} EXPECTED [--bug], on this branch and base`)
  if (outcome!.dropped !== undefined) fail(`Outcome ${id} was dropped`)
  return outcome!
}

const save = (path: string, ledger: Ledger) => publishFile(path, JSON.stringify(ledger) + '\n', true)

// Status of one outcome at the current diff, and what it still needs before completion.
function assess(outcome: Outcome, diff: string) {
  const current = outcome.stands.at(-1) === diff
  const stands = new Set(current ? outcome.stands : [])
  const status = outcome.dropped !== undefined ? 'dropped'
    : !outcome.evidence ? 'missing' : !current ? 'stale' : outcome.evidence.result
  const needs: string[] = []
  if (status === 'missing' || status === 'stale') needs.push(`evidence at the current diff (${status})`)
  else if (status !== 'pass' && status !== 'dropped') needs.push(`passing evidence (now ${status})`)

  let reproduction: 'command' | 'manual' | null = null
  if (outcome.bug && status !== 'dropped') {
    // The command must fail before it first passes, at a diff where it never passes, and pass at a diff that stands now.
    const same = (run: Run, command: string[]) => JSON.stringify(run.command) === JSON.stringify(command)
    const passesNow = (command: string[]) => outcome.runs.filter(run => stands.has(run.diff) && same(run, command)).at(-1)?.outcome === 'pass'
    const beforeRepair = (failure: Run, index: number) => failure.outcome === 'failed' && !stands.has(failure.diff) &&
      !outcome.runs.some((run, other) => run.outcome === 'pass' && same(run, failure.command) && (other < index || run.diff === failure.diff))
    if (outcome.runs.some((run, index) => beforeRepair(run, index) && passesNow(run.command))) reproduction = 'command'
    // recordManualReproduction accepts a manual reproduction only before the outcome's first evidence.
    else if (outcome.manual && !stands.has(outcome.manual.diff)) reproduction = 'manual'
    else needs.push('a reproduction that failed before the repair and, for a command, passes at the current diff')
  }
  return {
    id: outcome.id, bug: outcome.bug, expected: outcome.expected, status, reproduction,
    ...(outcome.reused.length && current ? { reused: outcome.reused } : {}),
    ...(outcome.evidence ? { summary: outcome.evidence.summary } : {}),
    ...(outcome.dropped !== undefined ? { dropped: outcome.dropped } : {}),
    ...(needs.length ? { needs } : {}),
  }
}

export function outcomeReport(path: string, diff: string) {
  const outcomes = readLedger(path).outcomes.map(outcome => assess(outcome, diff))
  const reason = !outcomes.some(item => item.status !== 'dropped') ? 'missing-outcomes'
    : outcomes.some(item => item.needs) ? 'outcomes-incomplete' : undefined
  return { reason, outcomes }
}

export function addOutcome(path: string, id: string, expected: string, bug: boolean) {
  if (!idPattern.test(id)) fail('An outcome id uses lowercase letters, digits and hyphens, up to 64 characters')
  text(expected, 'expected result')
  if (expected.startsWith('--')) fail('Give the expected result before flags: outcome add ID EXPECTED [--bug]')
  const ledger = readLedger(path)
  if (ledger.outcomes.some(item => item.id === id)) fail(`Outcome ${id} already exists`)
  ledger.outcomes.push({ id, bug, expected, stands: [], reused: [], runs: [] })
  save(path, ledger)
}

export function dropOutcome(path: string, id: string, reason: string) {
  text(reason, 'reason for the accepted requirement change')
  const ledger = readLedger(path)
  find(ledger, id).dropped = reason
  save(path, ledger)
}

export function recordEvidence(path: string, id: string, diff: string, result: EvidenceResult, summary: string) {
  if (!evidenceResults.includes(result)) fail(`Use one of: ${evidenceResults.join(', ')}`)
  text(summary, 'evidence summary')
  const ledger = readLedger(path)
  const outcome = find(ledger, id)
  outcome.evidence = { result, summary }
  outcome.stands = [diff]
  outcome.reused = []
  save(path, ledger)
}

export function reuseOutcome(path: string, id: string, diff: string, reason: string) {
  text(reason, 'reason the later edits do not affect this outcome')
  const ledger = readLedger(path)
  const outcome = find(ledger, id)
  if (!outcome.evidence) fail(`Outcome ${id} has no evidence to reuse`)
  if (outcome.stands.at(-1) === diff) fail(`Outcome ${id} is already current`)
  outcome.stands.push(diff)
  outcome.reused.push(reason)
  save(path, ledger)
}

export function recordManualReproduction(path: string, id: string, diff: string, summary: string) {
  text(summary, 'reproduction summary')
  const ledger = readLedger(path)
  const outcome = find(ledger, id)
  if (!outcome.bug) fail(`Outcome ${id} is not a bug outcome`)
  if (outcome.evidence) fail(`Record the manual reproduction of ${id} before its evidence: it describes the defect before the repair`)
  outcome.manual = { diff, summary }
  save(path, ledger)
}

// Returns a hold reason, or the run outcome once recorded.
export function reproduceCommand(path: string, id: string, diff: string, cwd: string, argv: string[], currentDiff: () => string) {
  const outcome = find(readLedger(path), id)
  if (!outcome.bug) fail(`Outcome ${id} is not a bug outcome`)
  const run = runCheck(cwd, argv, false)
  if (currentDiff() !== diff) return { reason: 'diff-changed' }
  // A command that could not start reproduces nothing.
  const recorded: RunOutcome = run.started ? run.outcome : 'incomplete'
  const ledger = readLedger(path)
  find(ledger, id).runs.push({ diff, command: argv, outcome: recorded })
  save(path, ledger)
  return { run: recorded }
}
