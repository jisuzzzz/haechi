import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addOutcome, dropOutcome, evidenceResults, ledgerPath, outcomeReport, recordEvidence, recordManualReproduction,
  reproduceCommand, reuseOutcome, textLimit, type EvidenceResult } from './complete-outcomes.mjs'
import { verificationHold, verifyCurrentDiff } from './complete-verification.mjs'
import { digest, hasCode, isDigest, publishFile, readLocalFile } from './work-graph-storage.mjs'

type GitOptions = { allowFailure?: boolean; env?: NodeJS.ProcessEnv }
type ReviewResult = 'pass' | 'changes-required'
type Review = { version: 1; diff: string; result: ReviewResult; summary: string }

const reviewResults = ['pass', 'changes-required']
const summaryLimit = 4096
const usage = [
  'Usage: node complete.mjs [check] [--base REF]',
  '       node complete.mjs verify [--base REF] [--require-tests] -- COMMAND [ARG ...]',
  '       node complete.mjs snapshot [--base REF] [--patch]',
  '       node complete.mjs record DIFF pass|changes-required SUMMARY [--base REF]',
  '       node complete.mjs outcome add ID EXPECTED [--bug] [--base REF]',
  '       node complete.mjs outcome drop ID REASON [--base REF]',
  '       node complete.mjs evidence ID pass|failed|unverified|needs-decision SUMMARY [--base REF]',
  '       node complete.mjs reuse ID REASON [--base REF]',
  '       node complete.mjs reproduce ID [--base REF] (--manual SUMMARY | -- COMMAND [ARG ...])',
].join('\n')

function git(cwd: string, args: string[], options: GitOptions = {}) {
  try {
    return execFileSync('git', args, {
      cwd, env: options.env, encoding: 'buffer', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024,
    })
  } catch (error) {
    const failure = error as { status?: number; stderr?: Buffer }
    if (options.allowFailure && failure.status === 1) return undefined
    const detail = failure.stderr?.toString().trim()
    throw new Error(detail || `git ${args[0]} failed`)
  }
}

function gitText(cwd: string, args: string[], options?: GitOptions) {
  return git(cwd, args, options)?.toString().replace(/\r?\n$/, '')
}

const resolveCommit = (root: string, ref: string) =>
  gitText(root, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`], { allowFailure: true })

function baseCommit(root: string, head: string | undefined, requested?: string) {
  if (requested !== undefined) {
    const base = resolveCommit(root, requested)
    if (!base) throw new Error(`Cannot resolve review base: ${requested}`)
    return base
  }
  if (!head) return undefined
  const originHead = gitText(root, ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'], { allowFailure: true })
  for (const ref of [originHead, 'refs/remotes/origin/main', 'refs/remotes/origin/master', 'refs/heads/main', 'refs/heads/master']) {
    if (!ref) continue
    const primary = resolveCommit(root, ref)
    if (!primary) continue
    const base = gitText(root, ['merge-base', head, primary], { allowFailure: true })
    if (!base) throw new Error(`No shared history with ${ref}. Specify the intended review base with --base.`)
    return base
  }
  return head
}

function optionalFile(path: string) {
  try { return readFileSync(path) } catch (error) {
    if (hasCode(error, 'ENOENT')) return undefined
    throw error
  }
}

function pathsBetween(root: string, before: string, after: string, env: NodeJS.ProcessEnv) {
  return git(root, ['diff', '--name-only', '--no-renames', '--ignore-submodules=none', '-z', before, after, '--'], { env })!
    .toString('latin1').split('\0').slice(0, -1)
}

function snapshot(cwd: string, requestedBase: string | undefined, includePatch: boolean) {
  const root = gitText(cwd, ['rev-parse', '--show-toplevel'])!
  const gitDir = gitText(root, ['rev-parse', '--absolute-git-dir'])!
  const indexPath = gitText(root, ['rev-parse', '--path-format=absolute', '--git-path', 'index'])!
  const sourceObjects = gitText(root, ['rev-parse', '--path-format=absolute', '--git-path', 'objects'])!
  const head = resolveCommit(root, 'HEAD')
  const base = baseCommit(root, head, requestedBase)
  const index = optionalFile(indexPath)
  const scratch = mkdtempSync(join(tmpdir(), 'haechi-complete-'))
  try {
    const objects = join(scratch, 'objects')
    mkdirSync(join(objects, 'info'), { recursive: true })
    writeFileSync(join(objects, 'info', 'alternates'), `${sourceObjects}\n`)
    const env = { ...process.env, GIT_INDEX_FILE: join(scratch, 'index'), GIT_OBJECT_DIRECTORY: objects }
    if (index) writeFileSync(env.GIT_INDEX_FILE, index)
    const run = (args: string[]) => gitText(root, ['-c', 'core.fsmonitor=false', '-c', 'core.splitIndex=false', ...args], { env })!
    const flagged = run(['ls-files', '-v', '-z']).split('\0').some(entry => /^[a-zS] /.test(entry))
    if (flagged) throw new Error('Review needs a full checkout with no paths marked assume-unchanged or skip-worktree')

    const empty = run(['hash-object', '-w', '-t', 'tree', '--stdin'])
    const before = base || empty
    const staged = run(['write-tree'])
    run(['add', '--all', '--', '.'])
    const current = run(['write-tree'])
    const clean = git(root, ['-c', 'core.fsmonitor=false', 'diff', '--quiet', '--ignore-submodules=none', '--'], {
      env, allowFailure: true,
    })
    const afterIndex = optionalFile(indexPath)
    if (!clean || resolveCommit(root, 'HEAD') !== head || baseCommit(root, head, requestedBase) !== base ||
      (index ? !afterIndex?.equals(index) : afterIndex !== undefined)) {
      throw new Error('The checkout changed during capture or contains uncommitted submodule edits. Capture a stable diff and retry.')
    }

    const stagedChanges = new Set(pathsBetween(root, head || empty, staged, env))
    const stagedAlternatives = pathsBetween(root, staged, current, env).some(path => stagedChanges.has(path))
    const baseTree = run(['rev-parse', `${before}^{tree}`])
    const diff = digest(JSON.stringify([base ?? null, current, stagedAlternatives ? [head ?? null, staged] : null]))
    const patch = (from: string, to: string) => run([
      'diff', '--binary', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames',
      '--ignore-submodules=none', '--submodule=short', from, to, '--',
    ])
    return {
      reviewPath: join(gitDir, 'haechi', 'implementation-review.json'),
      branch: gitText(root, ['symbolic-ref', '--quiet', 'HEAD'], { allowFailure: true }) ?? '',
      base: base ?? null,
      diff,
      empty: baseTree === current && !stagedAlternatives,
      stagedAlternatives,
      ...(includePatch ? { patch: patch(before, current) } : {}),
      ...(includePatch && stagedAlternatives ? { stagedPatch: patch(head || empty, staged) } : {}),
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

function readReview(path: string): Review | undefined {
  let raw: unknown
  try { raw = JSON.parse(readLocalFile(path).toString()) } catch (error) {
    if (hasCode(error, 'ENOENT')) return undefined
    throw new Error('Cannot read the saved review record')
  }
  const value = raw as Partial<Review> | null
  if (!value || value.version !== 1 || !isDigest(value.diff) || !reviewResults.includes(value.result ?? '') ||
    typeof value.summary !== 'string' || !value.summary.trim() || value.summary.length > summaryLimit) {
    throw new Error('The saved review record is invalid')
  }
  return value as Review
}

const positionalCount: Record<string, number> = { record: 3, outcome: 3, evidence: 3, reuse: 2, reproduce: 1 }

function main(argv: string[]) {
  if (argv.length === 1 && argv[0] === '--help') return console.log(usage)
  const options = { base: undefined as string | undefined, patch: false, requireTests: false, bug: false, manual: undefined as string | undefined }
  let commandArgs: string[] = []
  // Positional arguments precede flags so a summary can contain arbitrary text.
  const command = argv[0] && !argv[0].startsWith('--') ? argv.shift()! : 'check'
  if (!['check', 'snapshot', 'record', 'verify', ...Object.keys(positionalCount)].includes(command)) throw new Error(usage)
  const positional = argv.splice(0, positionalCount[command] ?? 0)
  const recordHelp = `Supply a snapshot diff, a review result and a nonempty summary of up to ${summaryLimit} characters.\n${usage}`
  if (positional.length !== (positionalCount[command] ?? 0)) throw new Error(command === 'record' ? recordHelp : usage)
  if (command === 'outcome' && !['add', 'drop'].includes(positional[0])) throw new Error(usage)
  while (argv.length) {
    const option = argv.shift()
    if (option === '--base' && options.base === undefined && argv[0] && !argv[0].startsWith('-')) {
      options.base = argv.shift()
    } else if (option === '--patch' && command === 'snapshot' && !options.patch) {
      options.patch = true
    } else if (option === '--require-tests' && command === 'verify' && !options.requireTests) {
      options.requireTests = true
    } else if (option === '--bug' && command === 'outcome' && positional[0] === 'add' && !options.bug) {
      options.bug = true
    } else if (option === '--manual' && command === 'reproduce' && options.manual === undefined && argv.length) {
      options.manual = argv.shift()
    } else if (option === '--' && ['verify', 'reproduce'].includes(command)) {
      commandArgs = argv.splice(0)
    } else throw new Error(usage)
  }
  if (command === 'verify' && !commandArgs[0]?.trim()) throw new Error(usage)
  if (command === 'reproduce' && (options.manual === undefined) === !commandArgs[0]?.trim()) throw new Error(usage)
  const [id, result, summary] = positional
  if (command === 'record' && (!isDigest(id) || !reviewResults.includes(result) || !summary?.trim() || summary.length > summaryLimit)) {
    throw new Error(recordHelp)
  }
  if (command === 'evidence' && !evidenceResults.includes(result)) {
    throw new Error(`Supply an outcome id, one of ${evidenceResults.join(', ')} and a summary of up to ${textLimit} characters.\n${usage}`)
  }

  const cwd = process.cwd()
  const { reviewPath, branch, empty, ...change } = snapshot(cwd, options.base, options.patch)
  const verificationDirectory = dirname(reviewPath)
  // A task branch keeps its outcomes when its base moves, for example after merging the default branch, so a
  // reproduction from before the repair survives. An explicit base or a detached HEAD also scopes by base.
  const outcomes = ledgerPath(verificationDirectory, options.base === undefined && branch ? [branch] : [change.base, branch])
  const currentDiff = () => snapshot(cwd, options.base, false).diff
  const report = (status: string, fields = {}) => console.log(JSON.stringify({ status, ...change, ...fields }))
  const hold = (reason: string, fields = {}) => {
    report('held', { reason, ...fields })
    process.exitCode = 1
  }
  // A defect can be reproduced and outcomes declared before the first edit.
  if (empty && command === 'check') return hold('no-changes', { outcomes: outcomeReport(outcomes, change.diff).outcomes })
  if (empty && !['outcome', 'reproduce'].includes(command)) return hold('no-changes')
  if (command === 'snapshot') return report('snapshot')
  if (command === 'record') {
    if (id !== change.diff) return hold('diff-changed')
    const review: Review = { version: 1, diff: id, result: result as ReviewResult, summary }
    publishFile(reviewPath, JSON.stringify(review) + '\n', true)
    return report('recorded', { review: review.result })
  }
  if (command === 'outcome') {
    const [action, outcome, detail] = positional
    if (action === 'add') addOutcome(outcomes, outcome, detail, options.bug)
    else dropOutcome(outcomes, outcome, detail)
    return report('recorded', { outcome, action })
  }
  if (command === 'evidence') {
    recordEvidence(outcomes, id, change.diff, result as EvidenceResult, summary)
    return report('recorded', { outcome: id, evidence: result })
  }
  if (command === 'reuse') {
    reuseOutcome(outcomes, id, change.diff, result)
    return report('recorded', { outcome: id, reused: result })
  }
  if (command === 'reproduce') {
    if (options.manual !== undefined) {
      recordManualReproduction(outcomes, id, change.diff, options.manual)
      return report('recorded', { outcome: id, reproduction: 'manual' })
    }
    const { reason, run } = reproduceCommand(outcomes, id, change.diff, cwd, commandArgs, currentDiff)
    return reason ? hold(reason) : report('recorded', { outcome: id, run })
  }

  if (command === 'verify') {
    const reason = verifyCurrentDiff(verificationDirectory, change.diff, cwd, commandArgs, options.requireTests, currentDiff)
    return reason ? hold(reason) : report('verified', { verification: 'pass' })
  }

  const ledger = outcomeReport(outcomes, change.diff)
  const held = (reason: string) => hold(reason, { outcomes: ledger.outcomes })
  const review = readReview(reviewPath)
  if (!review) return held('missing-review')
  if (review.diff !== change.diff) return held('stale-review')
  if (review.result !== 'pass') return held('changes-required')
  const reason = verificationHold(verificationDirectory, change.diff)
  if (reason) return held(reason)
  if (ledger.reason) return held(ledger.reason)
  report('completed', { review: review.result, verification: 'pass', summary: review.summary, outcomes: ledger.outcomes })
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  try { main(process.argv.slice(2)) } catch (error) {
    console.error(JSON.stringify({ status: 'held', reason: error instanceof Error ? error.message : String(error) }))
    process.exitCode = 2
  }
}
