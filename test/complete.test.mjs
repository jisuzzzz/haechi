import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'

const { NODE_TEST_CONTEXT, ...testEnv } = process.env

const dist = host => fileURLToPath(new URL(`../dist/${host}/tools/complete.mjs`, import.meta.url))

function fixture(t, { commit = true } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'haechi-complete-test-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    return result.stdout.trim()
  }
  git('init', '-q', '-b', 'main')
  git('config', 'user.name', 'Fixture')
  git('config', 'user.email', 'fixture@example.test')
  git('config', 'commit.gpgsign', 'false')
  git('config', 'core.autocrlf', 'false')
  const write = (file, value) => writeFileSync(join(cwd, file), value)
  if (commit) {
    write('panel.txt', 'All tasks\n')
    write('.gitignore', 'scratch.txt\n')
    git('add', '.')
    git('commit', '-qm', 'Base')
    git('checkout', '-qb', 'task')
  }
  const invoke = (host, args) => {
    const result = spawnSync(process.execPath, [dist(host), ...args], { cwd, encoding: 'utf8', env: testEnv })
    assert.ifError(result.error)
    return { code: result.status, ...JSON.parse(result.stdout || result.stderr) }
  }
  return { cwd, git, write, run: (...args) => invoke('codex', args), claude: (...args) => invoke('claude', args) }
}

function verifyBytes(run, file, expected, ...options) {
  return run('verify', ...options, '--', process.execPath, '-e',
    `const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
assert.equal(readFileSync(process.argv[1]).toString('hex'), process.argv[2])`,
    file, Buffer.from(expected).toString('hex'))
}

// Declares one outcome, if not yet declared, and records passing evidence for it at the current diff.
function accept(run, ...options) {
  run('outcome', 'add', 'change', 'The change behaves as requested.', ...options)
  assert.equal(run('evidence', 'change', 'pass', 'Checked the changed file.', ...options).status, 'recorded')
}

test('holds a missing review and accepts the same reviewed diff after staging and committing', t => {
  const { cwd, write, git, run, claude } = fixture(t)
  write('panel.txt', 'Filtered tasks\n')
  write('new.txt', 'No tasks match\n')
  write('scratch.txt', 'Ignored\n')
  const index = readFileSync(join(cwd, '.git', 'index'))
  const snapshot = run('snapshot', '--patch')
  assert.equal(snapshot.code, 0)
  assert.equal(snapshot.base, git('rev-parse', 'main'))
  assert.match(snapshot.patch, /\+Filtered tasks/)
  assert.match(snapshot.patch, /\+No tasks match/)
  assert.doesNotMatch(snapshot.patch, /scratch\.txt/)
  assert.deepEqual(readFileSync(join(cwd, '.git', 'index')), index)
  assert.match(git('status', '--porcelain'), /\?\? new\.txt/)
  assert.deepEqual(run(), {
    code: 1, status: 'held', base: snapshot.base, diff: snapshot.diff,
    stagedAlternatives: false, reason: 'missing-review', outcomes: [],
  })
  assert.equal(claude('record', snapshot.diff, 'pass', 'Verified the empty state and reviewed the filter.').status, 'recorded')
  assert.equal(run().reason, 'missing-verification')
  assert.equal(verifyBytes(claude, 'panel.txt', 'Filtered tasks\n').status, 'verified')
  assert.equal(run().reason, 'missing-outcomes')
  accept(claude)
  assert.equal(run().status, 'completed')
  git('add', '.')
  assert.equal(run().diff, snapshot.diff)
  git('commit', '-qm', 'Change filter')
  assert.equal(claude().status, 'completed')
  assert.equal(claude().diff, snapshot.diff)
  assert.equal(git('status', '--porcelain'), '')
})

test('holds a changed current diff and rejects recording an earlier review against it', t => {
  const { write, run } = fixture(t)
  write('panel.txt', 'Filtered tasks\n')
  const { diff } = run('snapshot')
  assert.equal(run('record', diff, 'pass', 'Reviewed the filter.').code, 0)
  assert.equal(verifyBytes(run, 'panel.txt', 'Filtered tasks\n').code, 0)
  write('panel.txt', 'Unexpected new text\n')
  assert.equal(run('record', diff, 'pass', 'Earlier review.').reason, 'diff-changed')
  assert.equal(run().reason, 'stale-review')
  write('panel.txt', 'Filtered tasks\n')
  accept(run)
  assert.equal(run().status, 'completed')
})

test('holds unresolved findings and rejects a malformed record or empty change', t => {
  const { cwd, write, run } = fixture(t)
  assert.equal(run().reason, 'no-changes')
  write('panel.txt', 'Filtered tasks\n')
  const { diff } = run('snapshot')
  assert.equal(run('record', diff, 'pass', ' ').code, 2)
  assert.equal(run('record', diff, 'pass', 'Reviewed the filter.').code, 0)
  assert.equal(run('record', diff, 'changes-required', 'Wrong count when the list is empty.').code, 0)
  assert.equal(run().reason, 'changes-required')
  writeFileSync(join(cwd, '.git', 'haechi', 'implementation-review.json'), '{"version":1,"result":"pass"}')
  assert.equal(run().code, 2)
  assert.equal(run().status, 'held')
})

test('includes different staged content and a working-tree replacement in review scope', t => {
  const { write, git, run } = fixture(t)
  write('panel.txt', 'Version to commit\n')
  git('add', 'panel.txt')
  write('panel.txt', 'All tasks\n')
  const snap = run('snapshot', '--patch')
  assert.equal(snap.stagedAlternatives, true)
  assert.equal(snap.patch, '')
  assert.match(snap.stagedPatch, /\+Version to commit/)
  assert.equal(run('record', snap.diff, 'pass', 'Reviewed both variants.').code, 0)
  assert.equal(verifyBytes(run, 'panel.txt', 'All tasks\n').code, 0)
  accept(run)
  assert.equal(run().status, 'completed')
  write('panel.txt', 'Different staged version\n')
  git('add', 'panel.txt')
  write('panel.txt', 'All tasks\n')
  assert.equal(run().reason, 'stale-review')
})

test('uses the remote default branch or a call-specific base and keeps records worktree-local', t => {
  const { cwd, write, git, run } = fixture(t)
  const baseline = git('rev-parse', 'main')
  write('panel.txt', 'First change\n')
  git('commit', '-qam', 'First change')
  git('update-ref', 'refs/remotes/origin/integration', 'HEAD')
  git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/integration')
  write('panel.txt', 'Second change\n')
  const automatic = run('snapshot')
  const explicit = run('snapshot', '--base', 'main')
  assert.equal(automatic.base, git('rev-parse', 'HEAD'))
  assert.equal(explicit.base, baseline)
  assert.equal(run('record', explicit.diff, 'pass', 'Reviewed both changes.', '--base', 'main').code, 0)
  assert.equal(verifyBytes(run, 'panel.txt', 'Second change\n', '--base', 'main').code, 0)
  accept(run, '--base', 'main')
  assert.equal(run('--base', 'main').status, 'completed')
  assert.equal(run().reason, 'stale-review')
  const sibling = join(cwd, 'scratch')
  git('worktree', 'add', '--detach', sibling, 'HEAD')
  write('scratch/panel.txt', 'Second change\n')
  const result = spawnSync(process.execPath, [dist('codex'), '--base', 'main'], { cwd: sibling, encoding: 'utf8' })
  assert.equal(result.status, 1, result.stderr)
  assert.equal(JSON.parse(result.stdout).reason, 'missing-review')
})

test('includes an untracked binary in a repository without a commit and holds changed bytes', t => {
  const { cwd, write, run } = fixture(t, { commit: false })
  mkdirSync(join(cwd, 'assets'))
  write('assets/payload.bin', Buffer.from([0, 255, 17]))
  const snap = run('snapshot', '--patch')
  assert.equal(snap.base, null)
  assert.match(snap.patch, /GIT binary patch/)
  assert.equal(run('record', snap.diff, 'pass', 'Reviewed the fixture bytes.').code, 0)
  assert.equal(verifyBytes(run, 'assets/payload.bin', Buffer.from([0, 255, 17])).code, 0)
  accept(run)
  assert.equal(run().code, 0)
  write('assets/payload.bin', Buffer.from([0, 255, 18]))
  assert.equal(run().reason, 'stale-review')
})

test('holds a checkout with hidden index entries instead of issuing a passing identity', t => {
  const { write, git, run } = fixture(t)
  git('update-index', '--assume-unchanged', 'panel.txt')
  write('panel.txt', 'Changed beneath the flag\n')
  const result = run('snapshot')
  assert.equal(result.status, 'held')
  assert.match(result.reason, /assume-unchanged/)
})

test('checks a missing review when the packaged tool is invoked through a linked directory', t => {
  const { cwd, write } = fixture(t)
  write('panel.txt', 'Filtered tasks\n')
  const linkedTools = mkdtempSync(join(tmpdir(), 'haechi-complete-link-'))
  t.after(() => rmSync(linkedTools, { recursive: true, force: true }))
  const alias = join(linkedTools, 'tools')
  symlinkSync(dirname(dist('codex')), alias, 'junction')
  const result = spawnSync(process.execPath, [join(alias, 'complete.mjs')], { cwd, encoding: 'utf8' })
  assert.equal(result.status, 1)
  assert.equal(JSON.parse(result.stdout).reason, 'missing-review')
})

test('captures a changed submodule commit despite diff settings and holds its dirty checkout', t => {
  const source = fixture(t)
  const { cwd, write, git, run } = fixture(t)
  git('-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', source.cwd, 'dependency')
  git('commit', '-qm', 'Add fixture dependency')
  git('config', 'diff.ignoreSubmodules', 'all')

  const child = join(cwd, 'dependency')
  write('dependency/panel.txt', 'Committed update\n')
  git('-C', child, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test',
    '-c', 'commit.gpgsign=false', 'commit', '-qam', 'Update fixture dependency')
  const snapshot = run('snapshot', '--base', 'HEAD', '--patch')
  assert.equal(snapshot.status, 'snapshot')
  assert.match(snapshot.patch, /\+Subproject commit/)

  write('dependency/panel.txt', 'Uncommitted update\n')
  const result = run('snapshot', '--base', 'HEAD')
  assert.equal(result.status, 'held')
  assert.match(result.reason, /uncommitted submodule edits/)
})

test('holds latest failed verification and stale verification with a current passing review', t => {
  const { write, run } = fixture(t)
  write('panel.txt', 'Filtered tasks\n')
  const first = run('snapshot')
  assert.equal(run('record', first.diff, 'pass', 'Reviewed the filter.').code, 0)
  assert.equal(verifyBytes(run, 'panel.txt', 'Filtered tasks\n').code, 0)
  assert.equal(verifyBytes(run, 'panel.txt', 'Wrong text').reason, 'verification-failed')
  assert.equal(run().reason, 'verification-failed')
  assert.equal(verifyBytes(run, 'panel.txt', 'Filtered tasks\n').code, 0)
  write('panel.txt', 'New wording\n')
  assert.equal(run('record', run('snapshot').diff, 'pass', 'Reviewed the new wording.').code, 0)
  assert.equal(run().reason, 'stale-verification')
})

test('holds a command that edits the diff or leaves an incomplete test run', t => {
  const { write, run } = fixture(t)
  write('panel.txt', 'Filtered tasks\n')
  assert.equal(run('record', run('snapshot').diff, 'pass', 'Reviewed the filter.').code, 0)
  assert.equal(run('verify', '--', process.execPath, '-e',
    "require('node:fs').writeFileSync('panel.txt','Unexpected change')").reason, 'diff-changed')
  write('panel.txt', 'Filtered tasks\n')
  assert.equal(run().reason, 'verification-incomplete')

  const tests = (...args) => run('verify', ...args, '--', process.execPath, '--test', '--test-reporter=tap', 'panel.test.cjs')
  assert.equal(run('verify', '--', process.execPath, '--test', '--test-reporter=tap').reason,
    'verification-incomplete')
  assert.equal(run('verify', '--', process.execPath, '-e', `
    const result = require('node:child_process').spawnSync(process.execPath, ['--test'], {
      env: { ...process.env, NODE_TEST_CONTEXT: 'child-v8' },
      stdio: 'inherit',
    })
    process.exitCode = result.status ?? 1
  `).reason, 'verification-incomplete')
  write('panel.test.cjs', "require('node:test').skip('skipped', () => {})\n")
  assert.equal(tests('--require-tests').reason, 'verification-incomplete')
  write('panel.test.cjs', "require('node:test')('reads the implemented filter', () => require('node:assert/strict').match(require('node:fs').readFileSync('panel.txt', 'utf8'), /Filtered/))\n")
  assert.equal(tests('--require-tests').status, 'verified')
  assert.equal(run('record', run('snapshot').diff, 'pass', 'Reviewed the filter and test.').code, 0)
  accept(run)
  assert.equal(run().status, 'completed')
})

test('an older successful command cannot replace a newer failed attempt', async t => {
  const { cwd, write, run } = fixture(t)
  write('panel.txt', 'Filtered tasks\n')
  assert.equal(run('record', run('snapshot').diff, 'pass', 'Reviewed the filter.').code, 0)
  const slow = spawn(process.execPath, [dist('codex'), 'verify', '--', process.execPath, '-e', `
    const { readFileSync, writeFileSync } = require('node:fs')
    const assert = require('node:assert/strict')
    writeFileSync('scratch.txt', 'running')
    const timer = setInterval(() => {
      if (readFileSync('scratch.txt', 'utf8') !== 'finish') return
      clearInterval(timer)
      assert.match(readFileSync('panel.txt', 'utf8'), /Filtered tasks/)
    }, 20)
  `], { cwd, stdio: ['ignore', 'pipe', 'ignore'] })
  t.after(() => { if (slow.exitCode === null) slow.kill() })
  let output = ''
  slow.stdout.setEncoding('utf8').on('data', text => { output += text })
  const closed = once(slow, 'close')
  for (let attempt = 0; attempt < 250 && !existsSync(join(cwd, 'scratch.txt')); attempt++) await delay(20)
  assert(existsSync(join(cwd, 'scratch.txt')), 'The older verifier did not start')
  assert.equal(run().reason, 'verification-incomplete')
  assert.equal(verifyBytes(run, 'panel.txt', 'Wrong text').reason, 'verification-failed')
  write('scratch.txt', 'finish')
  const [code] = await closed
  assert.equal(code, 1)
  assert.equal(JSON.parse(output).reason, 'verification-superseded')
  assert.equal(run().reason, 'verification-failed')
})

// Reviews and verifies the current diff, so that only outcome evidence decides completion.
function reviewAndVerify(run, file, expected) {
  assert.equal(run('record', run('snapshot').diff, 'pass', 'Reviewed the change.').code, 0)
  assert.equal(verifyBytes(run, file, expected).status, 'verified')
}

const outcome = (report, id) => report.outcomes.find(item => item.id === id)
const contains = (run, file, text) => run('reproduce', 'empty-list', '--', process.execPath, '-e',
  `require('node:assert/strict').match(require('node:fs').readFileSync(process.argv[1], 'utf8'), new RegExp(process.argv[2]))`,
  file, text)

test('holds an outcome without passing evidence and names it until every outcome passes', t => {
  const { write, run } = fixture(t)
  write('panel.txt', 'Filtered tasks\n')
  reviewAndVerify(run, 'panel.txt', 'Filtered tasks\n')
  assert.equal(run('outcome', 'add', 'filter', 'The list shows only matching tasks.').code, 0)
  assert.equal(run('outcome', 'add', 'count', 'The header shows the match count.').code, 0)
  assert.equal(run('outcome', 'add', 'count', 'Duplicate.').code, 2)
  assert.equal(run('evidence', 'filter', 'pass', 'Opened the list with a filter; only matches remained.').code, 0)
  let report = run()
  assert.equal(report.reason, 'outcomes-incomplete')
  assert.equal(outcome(report, 'filter').status, 'pass')
  assert.equal(outcome(report, 'count').status, 'missing')
  assert.ok(outcome(report, 'count').needs.length)
  assert.equal(run('evidence', 'count', 'unverified', 'The header is not rendered in this fixture.').code, 0)
  report = run()
  assert.equal(report.reason, 'outcomes-incomplete')
  assert.equal(outcome(report, 'count').status, 'unverified')
  assert.equal(run('evidence', 'count', 'maybe', 'Unknown result.').code, 2)
  assert.equal(run('evidence', 'missing-id', 'pass', 'No such outcome.').code, 2)
  assert.equal(run('evidence', 'count', 'pass', 'The header read "1 match".').code, 0)
  report = run()
  assert.equal(report.status, 'completed')
  assert.deepEqual(report.outcomes.map(item => [item.id, item.status]), [['filter', 'pass'], ['count', 'pass']])
})

test('reports evidence from before a later edit as stale until it is reused with a reason', t => {
  const { write, run } = fixture(t)
  write('panel.txt', 'Filtered tasks\n')
  reviewAndVerify(run, 'panel.txt', 'Filtered tasks\n')
  accept(run)
  assert.equal(run().status, 'completed')
  assert.equal(run('reuse', 'change', 'Nothing changed.').code, 2)
  write('notes.txt', 'Release note\n')
  reviewAndVerify(run, 'panel.txt', 'Filtered tasks\n')
  let report = run()
  assert.equal(report.reason, 'outcomes-incomplete')
  assert.equal(outcome(report, 'change').status, 'stale')
  assert.equal(run('reuse', 'change', ' ').code, 2)
  assert.equal(run('reuse', 'change', 'Only a release note was added; the panel is unchanged.').code, 0)
  report = run()
  assert.equal(report.status, 'completed')
  assert.deepEqual(outcome(report, 'change').reused, ['Only a release note was added; the panel is unchanged.'])
  write('notes.txt', 'Edited release note\n')
  reviewAndVerify(run, 'panel.txt', 'Filtered tasks\n')
  assert.equal(outcome(run(), 'change').status, 'stale')
  accept(run)
  report = run()
  assert.equal(report.status, 'completed')
  assert.equal(outcome(report, 'change').reused, undefined)
})

test('requires a bug reproduction that failed before the repair and passes after it', t => {
  const { write, run } = fixture(t)
  assert.equal(run('outcome', 'add', 'empty-list', 'An empty filter result shows a message.', '--bug').code, 0)
  assert.equal(contains(run, 'panel.txt', 'No tasks match').run, 'failed')
  write('panel.txt', 'No tasks match\n')
  reviewAndVerify(run, 'panel.txt', 'No tasks match\n')
  assert.equal(run('evidence', 'empty-list', 'pass', 'An empty filter now shows the message.').code, 0)
  let report = run()
  assert.equal(report.reason, 'outcomes-incomplete')
  assert.equal(outcome(report, 'empty-list').reproduction, null)
  assert.equal(contains(run, 'panel.txt', 'No tasks match').run, 'pass')
  report = run()
  assert.equal(report.status, 'completed')
  assert.equal(outcome(report, 'empty-list').reproduction, 'command')
  assert.equal(contains(run, 'panel.txt', 'Other text').run, 'failed')
  assert.equal(run().status, 'completed', 'a different command failing now does not undo the reproduction')
  write('panel.txt', 'No tasks match.\n')
  reviewAndVerify(run, 'panel.txt', 'No tasks match.\n')
  assert.equal(outcome(run(), 'empty-list').status, 'stale')
  assert.equal(run('reuse', 'empty-list', 'Only punctuation changed.').code, 0)
  report = run()
  assert.equal(report.status, 'completed', 'reuse carries the passing run to the current diff')
  assert.equal(outcome(report, 'empty-list').reproduction, 'command')
})

test('does not count a reproduction command that passed or could not start before the repair', t => {
  const { write, run } = fixture(t)
  assert.equal(run('outcome', 'add', 'empty-list', 'An empty filter result shows a message.', '--bug').code, 0)
  assert.equal(contains(run, 'panel.txt', 'All tasks').run, 'pass')
  assert.equal(run('reproduce', 'empty-list', '--', 'haechi-missing-command-for-test').run, 'incomplete')
  write('panel.txt', 'All tasks\nNo tasks match\n')
  reviewAndVerify(run, 'panel.txt', 'All tasks\nNo tasks match\n')
  assert.equal(run('evidence', 'empty-list', 'pass', 'The message appears.').code, 0)
  assert.equal(contains(run, 'panel.txt', 'All tasks').run, 'pass')
  assert.equal(run('reproduce', 'empty-list', '--', 'haechi-missing-command-for-test').run, 'incomplete')
  // A failure and a pass on the same repaired diff show a flaky or late check, not a defect before the repair.
  assert.equal(contains(run, 'scratch.txt', 'ready').run, 'failed')
  write('scratch.txt', 'ready\n')
  assert.equal(contains(run, 'scratch.txt', 'ready').run, 'pass')
  const report = run()
  assert.equal(report.reason, 'outcomes-incomplete')
  assert.equal(outcome(report, 'empty-list').reproduction, null)
  assert.equal(run('outcome', 'add', 'plain', 'A plain outcome.').code, 0)
  assert.equal(run('reproduce', 'plain', '--manual', 'Not a bug.').code, 2)
  assert.equal(run('reproduce', 'empty-list').code, 2)
})

test('accepts a manual reproduction from before the repair and labels it manual', t => {
  const { write, run } = fixture(t)
  assert.equal(run('outcome', 'add', 'overflow', 'The button stays inside the panel.', '--bug').code, 0)
  assert.equal(run('reproduce', 'overflow', '--manual', 'At 320px the button extends past the right edge.').code, 0)
  assert.equal(run('outcome', 'add', 'late', 'The title wraps.', '--bug').code, 0)
  write('panel.txt', 'Fixed layout\n')
  reviewAndVerify(run, 'panel.txt', 'Fixed layout\n')
  assert.equal(run('evidence', 'overflow', 'pass', 'At 320px the button is inside the panel.').code, 0)
  assert.equal(run('reproduce', 'late', '--manual', 'Written after the repair.').code, 0)
  assert.equal(run('evidence', 'late', 'pass', 'The title wraps.').code, 0)
  let report = run()
  assert.equal(report.reason, 'outcomes-incomplete')
  assert.equal(outcome(report, 'overflow').reproduction, 'manual')
  assert.equal(outcome(report, 'late').reproduction, null)
  assert.equal(run('outcome', 'drop', 'late', 'The user removed the title change from the request.').code, 0)
  report = run()
  assert.equal(report.status, 'completed')
  assert.equal(outcome(report, 'late').status, 'dropped')
  assert.equal(outcome(report, 'late').dropped, 'The user removed the title change from the request.')
  assert.equal(run('evidence', 'late', 'pass', 'Dropped outcomes take no evidence.').code, 2)
  assert.equal(run('outcome', 'drop', 'overflow', 'The user removed the layout fix too.').code, 0)
  assert.equal(run().reason, 'missing-outcomes')
})

test('keeps outcomes per branch so a later task in the same worktree starts without them', t => {
  const { write, git, run } = fixture(t)
  write('panel.txt', 'Filtered tasks\n')
  reviewAndVerify(run, 'panel.txt', 'Filtered tasks\n')
  accept(run)
  assert.equal(run().status, 'completed')
  git('stash', '-q')
  git('checkout', '-qb', 'next-task', 'main')
  git('stash', 'pop', '-q')
  reviewAndVerify(run, 'panel.txt', 'Filtered tasks\n')
  const report = run()
  assert.equal(report.reason, 'missing-outcomes')
  assert.deepEqual(report.outcomes, [])
})

test('does not count a failure recorded after the command first passed or on a diff where it also passed', t => {
  const { write, run } = fixture(t)
  assert.equal(run('outcome', 'add', 'empty-list', 'An empty filter result shows a message.', '--bug').code, 0)
  write('panel.txt', 'No tasks match\n')
  reviewAndVerify(run, 'panel.txt', 'No tasks match\n')
  assert.equal(run('evidence', 'empty-list', 'pass', 'The message appears.').code, 0)
  assert.equal(contains(run, 'panel.txt', 'No tasks match').run, 'pass')
  write('panel.txt', 'Broken\n')
  assert.equal(contains(run, 'panel.txt', 'No tasks match').run, 'failed')
  write('panel.txt', 'No tasks match\n')
  let report = run()
  assert.equal(report.reason, 'outcomes-incomplete', 'a failure after the first pass is a regression, not a reproduction')
  assert.equal(outcome(report, 'empty-list').reproduction, null)

  // A failure and a pass on one diff stay excluded after a later edit moves the evidence to a new diff.
  assert.equal(contains(run, 'scratch.txt', 'ready').run, 'failed')
  write('scratch.txt', 'ready\n')
  assert.equal(contains(run, 'scratch.txt', 'ready').run, 'pass')
  write('panel.txt', 'No tasks match.\n')
  reviewAndVerify(run, 'panel.txt', 'No tasks match.\n')
  assert.equal(run('evidence', 'empty-list', 'pass', 'The message appears.').code, 0)
  assert.equal(contains(run, 'scratch.txt', 'ready').run, 'pass')
  report = run()
  assert.equal(report.reason, 'outcomes-incomplete')
  assert.equal(outcome(report, 'empty-list').reproduction, null)
})

test('does not count a command that could not start before the repair once the repair adds it', t => {
  const { cwd, write, run } = fixture(t)
  assert.equal(run('outcome', 'add', 'check-script', 'The check script passes.', '--bug').code, 0)
  assert.equal(run('reproduce', 'check-script', '--', './check.sh').run, 'incomplete')
  write('check.sh', '#!/bin/sh\nexit 0\n')
  spawnSync('chmod', ['+x', join(cwd, 'check.sh')])
  reviewAndVerify(run, 'check.sh', '#!/bin/sh\nexit 0\n')
  assert.equal(run('evidence', 'check-script', 'pass', 'The script exits 0.').code, 0)
  assert.equal(run('reproduce', 'check-script', '--', './check.sh').run, 'pass')
  assert.equal(outcome(run(), 'check-script').reproduction, null)
  assert.equal(run('reproduce', 'check-script', '--manual', 'Written after the evidence.').code, 2)
})

test('validates outcome input and the saved outcome record', t => {
  const { cwd, write, run } = fixture(t)
  assert.equal(run('outcome', 'add', 'Bad_Id', 'Expected.').code, 2)
  assert.equal(run('outcome', 'add', 'flagged', '--bug').code, 2)
  assert.equal(run('outcome', 'add', 'dash', '-x starts the expected text').code, 0)
  assert.equal(run('evidence', 'dash', 'pass', 'Checked.').reason, 'no-changes')
  const empty = run()
  assert.equal(empty.reason, 'no-changes')
  assert.deepEqual(empty.outcomes.map(item => item.id), ['dash'])
  write('panel.txt', 'Filtered tasks\n')
  assert.equal(run('evidence', 'dash', 'pass', '--base is part of this summary').code, 0)
  assert.equal(outcome(run(), 'dash').summary, '--base is part of this summary')
  const directory = join(cwd, '.git', 'haechi', 'implementation-outcomes')
  const [file] = readdirSync(directory)
  const ledger = JSON.parse(readFileSync(join(directory, file), 'utf8'))
  writeFileSync(join(directory, file), JSON.stringify({ ...ledger, outcomes: [...ledger.outcomes, ...ledger.outcomes] }))
  assert.equal(run().code, 2)
  writeFileSync(join(directory, file), JSON.stringify({ ...ledger, outcomes: [{ ...ledger.outcomes[0], evidence: null }] }))
  assert.equal(run().code, 2)
  writeFileSync(join(directory, file), JSON.stringify({ ...ledger, outcomes: [{ ...ledger.outcomes[0], dropped: null }] }))
  assert.equal(run().code, 2)
})

test('keeps a branch reproduction when merging the default branch moves the base', t => {
  const { write, git, run } = fixture(t)
  assert.equal(run('outcome', 'add', 'empty-list', 'An empty filter result shows a message.', '--bug').code, 0)
  assert.equal(contains(run, 'panel.txt', 'No tasks match').run, 'failed')
  const before = run().base
  git('checkout', '-q', 'main')
  write('other.txt', 'Change on the default branch\n')
  git('add', 'other.txt')
  git('commit', '-qm', 'Default branch change')
  git('checkout', '-q', 'task')
  git('merge', '-q', '--no-edit', 'main')
  write('panel.txt', 'No tasks match\n')
  reviewAndVerify(run, 'panel.txt', 'No tasks match\n')
  assert.notEqual(run().base, before)
  assert.equal(run('evidence', 'empty-list', 'pass', 'The message appears.').code, 0)
  assert.equal(contains(run, 'panel.txt', 'No tasks match').run, 'pass')
  const report = run()
  assert.equal(report.status, 'completed')
  assert.equal(outcome(report, 'empty-list').reproduction, 'command')
  // An explicit base, as used when committing directly on the default branch, keeps its own record.
  assert.deepEqual(run('--base', 'main').outcomes, [])
})
