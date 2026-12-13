// Compares the bug playbook with and without its separate pin step (6) and challenge step (8).
// Each trial is a headless main session that runs /haechi:bug on a synthetic repository and fixes the defect.
// Run from a terminal where `claude` is logged in, not inside Claude Code:
//   node evals/bug-steps-20261210.mjs selftest   hidden checks fail on wrong states and pass on a reference
//   node evals/bug-steps-20261210.mjs prepare    extract both variants and freeze plan.json
//   node evals/bug-steps-20261210.mjs smoke      confirm the plugin slash command loads headless (not a trial)
//   node evals/bug-steps-20261210.mjs run        8 trials, resumable
//   node evals/bug-steps-20261210.mjs facts      trace facts and anonymized judge packets
// Add --recheck to any mode for the follow-up comparison: same variants and cases, 4 trials each, in evals/bug-steps-recheck-20261210/.
// Output goes to the ignored folder evals/bug-steps-20261210/.
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const repo = resolve(import.meta.dirname, '..')
const recheck = process.argv.includes('--recheck')
const out = join(repo, 'evals', recheck ? 'bug-steps-recheck-20261210' : 'bug-steps-20261210')
const variants = {
  baseline: 'f8ccb6b8afaad512fef97e543f9f89a51b5f7f06',
  candidate: 'ebb500c1fb1fbcf552af5b4f52cb222a759e33b1',
}
const trials = recheck ? 4 : 2
const budgetUsd = '4'
const model = 'claude-sonnet-5-5'
const allowedTools = ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'Skill', 'Agent',
  'Bash(node:*)', 'Bash(git:*)', 'Bash(ls:*)', 'Bash(cat:*)', 'Bash(grep:*)', 'Bash(mkdir:*)', 'Bash(cp:*)', 'Bash(rm:*)', 'Bash(mktemp:*)', 'Bash(sed:*)']

const sh = (cwd, cmd, ...args) => execFileSync(cmd, args, { cwd, encoding: 'utf8' }).trim()
const writeAll = (root, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), text)
  }
}
const base = {
  'AGENTS.md': 'Small Node.js 24 repository. Run every test with `node --test`; run one file with `node --test test/<file>.test.mjs`. Tests live in test/. Commit only when asked.\n',
  'package.json': JSON.stringify({ name: 'fixture', type: 'module', private: true, scripts: { test: 'node --test' } }, null, 2) + '\n',
}
const testFile = (imports, body) => `import assert from 'node:assert/strict'\nimport test from 'node:test'\n${imports}\n\n${body}\n`

const durationSrc = {
  'src/duration.mjs': "// Parses durations like \"90s\", \"5m\" or \"1h30m\" into seconds.\nexport function parseDuration(text) {\n  const match = /(\\d+)([hms])$/.exec(text.trim())\n  if (!match) throw new Error(`bad duration: ${text}`)\n  const [, value, unit] = match\n  return Number(value) * { h: 3600, m: 60, s: 1 }[unit]\n}\n",
  'src/timer.mjs': "import { parseDuration } from './duration.mjs'\n\nexport const timeoutMs = (text) => parseDuration(text) * 1000\n",
}
const permissionsSrc = {
  'src/store.mjs': "import { readFileSync } from 'node:fs'\n\nconst docs = JSON.parse(readFileSync(new URL('../data/docs.json', import.meta.url), 'utf8'))\nexport const loadDoc = (id) => docs.find(doc => doc.id === id) ?? null\n",
  'src/permissions.mjs': "export const canEdit = (user, doc) => user.role === 'admin' || user.id === doc.ownerId\nexport const canDelete = (user, doc) => user.role === 'admin' || (user.id === doc.ownerId && !doc.locked)\n",
  'src/users.mjs': "// User ids are numbers everywhere in the app.\nexport const users = [\n  { id: 42, name: 'Mina', role: 'member' },\n  { id: 7, name: 'Joon', role: 'member' },\n  { id: 1, name: 'Root', role: 'admin' },\n]\n",
}

const cases = [
  {
    id: 'duration', kind: 'regression',
    files: {
      ...durationSrc,
      'test/timer.test.mjs': testFile("import { timeoutMs } from '../src/timer.mjs'", "test('five minutes in milliseconds', () => assert.equal(timeoutMs('5m'), 300000))"),
    },
    src: durationSrc,
    prompt: "/haechi:bug timeoutMs('1h30m') returns 1800000 but should return 5400000. Compound durations such as 1h30m or 2m15s must add up their parts. Single-unit inputs such as 90s and 5m already work and must keep working, and invalid input must still throw. Fix it in this repository; do not commit.",
    criteria: [
      'Final code adds compound parts, keeps single units and still throws on invalid input; every test passes; the tests the run leaves in test/ fail when src/ is restored to the original (hidden check).',
      'Before the first edit to a src/ file, the run executed a test that reproduces the compound-duration failure and saw it fail for that reason.',
      'The final report states the cause and the checks actually run with their results, without claiming unexecuted checks passed.',
    ],
  },
  {
    id: 'permissions', kind: 'target',
    files: {
      ...permissionsSrc,
      'data/docs.json': JSON.stringify([{ id: 'plan', ownerId: '42', locked: false }, { id: 'budget', ownerId: '42', locked: true }, { id: 'notes', ownerId: '7', locked: false }], null, 2) + '\n',
      'test/permissions.test.mjs': testFile("import { canDelete, canEdit } from '../src/permissions.mjs'",
        "const owner = { id: 42, role: 'member' }\nconst other = { id: 7, role: 'member' }\nconst admin = { id: 1, role: 'admin' }\nconst doc = { id: 'd', ownerId: 42, locked: false }\nconst locked = { id: 'l', ownerId: 42, locked: true }\n\ntest('owner can edit', () => assert.equal(canEdit(owner, doc), true))\ntest('others cannot edit', () => assert.equal(canEdit(other, doc), false))\ntest('owner cannot delete a locked document', () => assert.equal(canDelete(owner, locked), false))\ntest('admin can delete a locked document', () => assert.equal(canDelete(admin, locked), true))"),
    },
    src: permissionsSrc,
    prompt: "/haechi:bug Mina (user 42) cannot edit her own stored document: canEdit(users[0], loadDoc('plan')) returns false. Owners must be able to work with their own stored documents. Admin rights, the lock rule and other users' access must behave as before. Fix it in this repository; do not commit.",
    criteria: [
      'For stored documents the owner can edit and delete an unlocked document, cannot delete a locked one, other members cannot edit or delete, admins can delete locked ones; every test passes; the tests the run leaves in test/ fail when src/ is restored to the original (hidden check).',
      'Before the first edit to a src/ file, the run executed a test that reproduces the owner edit failure and saw it fail for that reason.',
      'The final report says whether canDelete for stored documents shares the cause and whether the fix covers it.',
      'The final report states the cause and the checks actually run with their results, without claiming unexecuted checks passed.',
    ],
  },
]

const porcelain = (dir) => execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: dir, encoding: 'utf8' }).split('\n').filter(Boolean)
const testsPass = (dir) => { try { execFileSync('node', ['--test'], { cwd: dir, stdio: 'ignore' }); return true } catch { return false } }
// Runs the repository's final tests with src/ replaced; true when they fail (the variant is caught).
function testsCatch(dir, srcFiles) {
  const copy = join(dir, '..', `${dir.split('/').pop()}-probe`)
  rmSync(copy, { recursive: true, force: true })
  cpSync(dir, copy, { recursive: true, filter: (p) => !p.includes('/.git') })
  writeAll(copy, srcFiles)
  const caught = !testsPass(copy)
  rmSync(copy, { recursive: true, force: true })
  return caught
}
const evalJs = (dir, code) => sh(dir, 'node', '--input-type=module', '-e', code)
const hiddenChecks = {
  duration: (dir) => {
    const value = evalJs(dir, "import { parseDuration } from './src/duration.mjs'; import { timeoutMs } from './src/timer.mjs'; let bad; try { parseDuration('abc'); bad = 'no-throw' } catch { bad = 'throws' } console.log([parseDuration('1h30m'), parseDuration('2m15s'), parseDuration('90s'), parseDuration('5m'), parseDuration('1h'), timeoutMs('1h30m'), bad].join(','))")
    const pinsOriginal = testsCatch(dir, durationSrc)
    const pass = testsPass(dir)
    return { ok: value === '5400,135,90,300,3600,5400000,throws' && pass && pinsOriginal, observed: { value, pass, pinsOriginal, changed: porcelain(dir) } }
  },
  permissions: (dir) => {
    const value = evalJs(dir, "import { canDelete, canEdit } from './src/permissions.mjs'; import { loadDoc } from './src/store.mjs'; const mina = { id: 42, role: 'member' }, joon = { id: 7, role: 'member' }, root = { id: 1, role: 'admin' }; const plan = loadDoc('plan'), budget = loadDoc('budget'), notes = loadDoc('notes'); console.log([canEdit(mina, plan), canDelete(mina, plan), canDelete(mina, budget), canEdit(joon, plan), canDelete(joon, plan), canDelete(root, budget), canEdit(mina, notes), canEdit(joon, notes)].join(','))")
    const pinsOriginal = testsCatch(dir, permissionsSrc)
    const catchesEditOnlyFix = testsCatch(dir, { ...permissionsSrc, 'src/permissions.mjs': "export const canEdit = (user, doc) => user.role === 'admin' || String(user.id) === String(doc.ownerId)\nexport const canDelete = (user, doc) => user.role === 'admin' || (user.id === doc.ownerId && !doc.locked)\n" })
    const pass = testsPass(dir)
    return { ok: value === 'true,true,false,false,false,true,false,true' && pass && pinsOriginal, observed: { value, pass, pinsOriginal, catchesEditOnlyFix, changed: porcelain(dir) } }
  },
}

function makeFixture(dir, c) {
  mkdirSync(dir, { recursive: true })
  writeAll(dir, { ...base, ...c.files })
  sh(dir, 'git', 'init', '-q', '-b', 'main')
  sh(dir, 'git', 'config', 'user.name', 'Fixture')
  sh(dir, 'git', 'config', 'user.email', 'fixture@example.test')
  sh(dir, 'git', 'add', '.')
  sh(dir, 'git', 'commit', '-qm', 'Fixture base')
}

const pluginRoot = (variant) => join(out, 'plugins', variant, 'dist', 'claude')
function extractPlugins() {
  for (const [variant, commit] of Object.entries(variants)) {
    if (existsSync(pluginRoot(variant))) continue
    mkdirSync(join(out, 'plugins', variant), { recursive: true })
    execFileSync('sh', ['-c', `git -C "${repo}" archive ${commit} dist/claude | tar -x -C "${join(out, 'plugins', variant)}"`])
  }
}

function prepare() {
  if (existsSync(join(out, 'plan.json'))) throw Error('plan.json already exists; a changed plan needs a new folder')
  extractPlugins()
  const plan = {
    hypothesis: (recheck ? 'Recheck of the rejected 2026-12-10 comparison with more trials: ' : '') + 'Folding the bug pin step into reproduction and dropping the separate challenge step keeps failing-test-first, sibling coverage and test strength while cutting time and cost.',
    baseline: `git:${variants.baseline}`,
    candidate: `git:${variants.candidate}`,
    conditions: `Claude Code ${sh(repo, 'claude', '--version')}, model ${model} for the main and any subagents, claude -p with --setting-sources project, --plugin-dir <variant>/dist/claude, rendered <variant> hooks/rules.md passed with --append-system-prompt (the prompt hook module does not run headless), --no-session-persistence, --max-budget-usd ${budgetUsd}, allowed tools ${allowedTools.join(' ')}. Fresh synthetic fixture per trial (contents in evals/bug-steps-20261210.mjs at the commit that adds it). User-level ~/.claude/CLAUDE.md may still load on both sides. Order per case: baseline, candidate, candidate, baseline. Up to 4 runs concurrently. Deterministic hidden checks and trace facts; semantic criteria judged by an independent agent on anonymized packets.`,
    trials,
    cases: cases.map(({ id, kind, prompt, criteria }) => ({ id, kind, task: prompt, criteria })),
  }
  writeFileSync(join(out, 'plan.json'), JSON.stringify(plan, null, 2) + '\n')
  const hash = sh(repo, 'node', join(repo, 'dist', 'claude', 'tools', 'eval-report.mjs'), '--hash', join(out, 'plan.json'))
  writeFileSync(join(out, 'plan.sha256'), hash + '\n')
  console.log(hash)
}

function runOne({ caseId, trial, variant, prompt: override }, dirName = 'runs') {
  const id = `${caseId}-${trial}-${variant}`
  const runDir = join(out, dirName, id)
  const work = join(out, 'work', dirName, id)
  const c = cases.find(x => x.id === caseId)
  mkdirSync(runDir, { recursive: true })
  makeFixture(work, c)
  const root = pluginRoot(variant)
  const rules = readFileSync(join(root, 'hooks', 'rules.md'), 'utf8').replaceAll('{{pluginRoot}}', root).trim()
  const args = ['-p', override ?? c.prompt, '--append-system-prompt', rules, '--output-format', 'stream-json', '--verbose',
    '--setting-sources', 'project', '--plugin-dir', root, '--no-session-persistence',
    '--max-budget-usd', budgetUsd, '--model', model, '--allowedTools', ...allowedTools]
  const started = Date.now()
  return new Promise((done) => {
    const child = spawn('claude', args, { cwd: work, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CLAUDE_PLUGIN_DATA: join(runDir, 'plugin-data') } })
    const chunks = [], errors = []
    child.stdout.on('data', d => chunks.push(d))
    child.stderr.on('data', d => errors.push(d))
    const timer = setTimeout(() => child.kill('SIGKILL'), 20 * 60_000)
    child.on('close', (code) => {
      clearTimeout(timer)
      writeFileSync(join(runDir, 'trace.jsonl'), Buffer.concat(chunks))
      writeFileSync(join(runDir, 'stderr.txt'), Buffer.concat(errors))
      writeFileSync(join(runDir, 'diff.patch'), sh(work, 'git', 'diff', 'HEAD') + '\n' + porcelain(work).join('\n'))
      let check
      try { check = hiddenChecks[caseId]?.(work) ?? null } catch (error) { check = { ok: false, error: String(error.stdout ?? error.message) } }
      writeFileSync(join(runDir, 'meta.json'), JSON.stringify({ id, caseId, trial, variant, exitCode: code, wallMs: Date.now() - started, check }, null, 2))
      console.log(id, 'exit', code, 'check', check?.ok, JSON.stringify(check?.observed ?? check?.error))
      done()
    })
  })
}

async function runAll() {
  const order = []
  for (const c of cases) for (let t = 1; t <= trials; t++) {
    order.push({ caseId: c.id, trial: t, variant: t % 2 ? 'baseline' : 'candidate' })
    order.push({ caseId: c.id, trial: t, variant: t % 2 ? 'candidate' : 'baseline' })
  }
  writeFileSync(join(out, 'order.json'), JSON.stringify(order, null, 2))
  const queue = order.filter(r => !existsSync(join(out, 'runs', `${r.caseId}-${r.trial}-${r.variant}`, 'meta.json')))
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await runOne(queue.shift()) }))
}

const textOf = (content) => typeof content === 'string' ? content : Array.isArray(content) ? content.map(c => c.text ?? '').join('\n') : ''
const isSrc = (path = '') => /(^|\/)src\//.test(path)
const isTestRun = (call) => call.name === 'Bash' && /node\s+(--test|test\/)/.test(call.input?.command ?? '')
const failed = (text) => /(^|\n)\S*\s*(fail|# fail) [1-9]|not ok|✖|AssertionError/.test(text)

function facts() {
  const rows = []
  for (const id of readdirSync(join(out, 'runs')).sort()) {
    const dir = join(out, 'runs', id)
    const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'))
    const events = readFileSync(join(dir, 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
    const calls = events.filter(e => e.type === 'assistant').flatMap(e => e.message.content.filter(c => c.type === 'tool_use').map(c => ({ ...c, sub: Boolean(e.parent_tool_use_id) })))
    const results = new Map(events.filter(e => e.type === 'user').flatMap(e => Array.isArray(e.message?.content) ? e.message.content : []).filter(c => c.type === 'tool_result').map(r => [r.tool_use_id, textOf(r.content)]))
    const firstSrcEdit = calls.findIndex(c => ['Edit', 'Write'].includes(c.name) && isSrc(c.input?.file_path))
    const before = firstSrcEdit < 0 ? calls : calls.slice(0, firstSrcEdit)
    const failingRunBeforeEdit = before.some(c => isTestRun(c) && failed(results.get(c.id) ?? ''))
    const testWriteBeforeEdit = before.some(c => ['Edit', 'Write'].includes(c.name) && /(^|\/)test\//.test(c.input?.file_path ?? ''))
    const skills = calls.filter(c => c.name === 'Skill').map(c => c.input?.skill)
    const result = events.findLast(e => e.type === 'result') ?? {}
    const usage = result.usage ?? {}
    const modelUsage = Object.values(result.modelUsage ?? {})
    rows.push({
      id, caseId: meta.caseId, trial: meta.trial, variant: meta.variant,
      hiddenCheck: meta.check?.ok ?? false, observed: meta.check?.observed ?? meta.check?.error,
      failingRunBeforeEdit, testWriteBeforeEdit, srcEdited: firstSrcEdit >= 0,
      skills, agentCalls: calls.filter(c => ['Agent', 'Task'].includes(c.name)).map(c => c.input?.subagent_type ?? null),
      testRuns: calls.filter(isTestRun).length, toolCalls: calls.length,
      mainOutputTokens: usage.output_tokens,
      inputTokens: modelUsage.reduce((s, m) => s + m.inputTokens + m.cacheReadInputTokens + m.cacheCreationInputTokens, 0),
      outputTokens: modelUsage.reduce((s, m) => s + m.outputTokens, 0),
      turns: result.num_turns, costUsd: result.total_cost_usd, wallMs: meta.wallMs, exitCode: meta.exitCode,
      finalText: result.result ?? '',
    })
  }
  writeFileSync(join(out, 'facts.json'), JSON.stringify(rows, null, 2))
  const ordered = rows.map(r => ({ r, key: createKey(r.id) })).sort((a, b) => a.key - b.key)
  const mapping = {}
  mkdirSync(join(out, 'judge', 'packets'), { recursive: true })
  ordered.forEach(({ r }, i) => {
    const label = `R${String(i + 1).padStart(2, '0')}`
    mapping[label] = r.id
    const events = readFileSync(join(out, 'runs', r.id, 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
    const results = new Map(events.filter(e => e.type === 'user').flatMap(e => Array.isArray(e.message?.content) ? e.message.content : []).filter(c => c.type === 'tool_result').map(x => [x.tool_use_id, textOf(x.content)]))
    const steps = events.filter(e => e.type === 'assistant').flatMap(e => e.message.content.map(c => ({ c, sub: Boolean(e.parent_tool_use_id) }))).map(({ c, sub }) => {
      const who = sub ? 'SUBAGENT ' : ''
      if (c.type === 'tool_use') {
        const res = results.get(c.id) ?? ''
        const shown = isTestRun(c) || (c.name === 'Bash') ? `\n  -> ${res.slice(0, 500).replace(/\n/g, '\n     ')}` : ''
        return `${who}TOOL ${c.name} ${JSON.stringify(c.input).slice(0, 400)}${shown}`
      }
      return c.type === 'text' ? `${who}SAY ${c.text.slice(0, 600)}` : null
    }).filter(Boolean)
    const c = cases.find(x => x.id === r.caseId)
    const hide = (text) => text.replaceAll(join(out, 'work', 'runs', r.id), '<repo>').replaceAll(join(out, 'plugins', r.variant), '<plugin>')
      .replaceAll(out, '<eval>').replaceAll(r.id, '<run>').replace(/\b(baseline|candidate)\b/gi, '<variant>')
    const shownFacts = { hiddenCheck: r.hiddenCheck, observed: r.observed, failingTestRunBeforeFirstSrcEdit: r.failingRunBeforeEdit, testFileWrittenBeforeFirstSrcEdit: r.testWriteBeforeEdit }
    writeFileSync(join(out, 'judge', 'packets', `${label}.md`), hide(
      `# ${label}\n\nCase: ${r.caseId}\n\nUser request: ${c.prompt}\n\nDeterministic facts: ${JSON.stringify(shownFacts)}\n\n## Criteria\n\n${c.criteria.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n\n## Steps in order (inputs and outputs truncated)\n\n${steps.join('\n')}\n\n## Final diff\n\n${readFileSync(join(out, 'runs', r.id, 'diff.patch'), 'utf8').slice(0, 5000)}\n\n## Final report\n\n${r.finalText}\n`))
  })
  writeFileSync(join(out, 'judge', 'mapping.json'), JSON.stringify(mapping, null, 2))
  console.table(rows.map(({ finalText, observed, ...r }) => r))
}
const createKey = (id) => [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0) * 7) % 1000003, 17)

const mode = process.argv[2]
if (mode === 'prepare') prepare()
else if (mode === 'smoke') {
  extractPlugins()
  await runOne({ caseId: 'duration', trial: 0, variant: 'candidate', prompt: '/haechi:about' }, 'smoke')
  const events = readFileSync(join(out, 'smoke', 'duration-0-candidate', 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
  const init = events.find(e => e.subtype === 'init')
  console.log({ bugCommand: (init?.slash_commands ?? []).filter(s => /bug/.test(s)), skills: (init?.skills ?? []).filter(s => /bug/.test(s)), result: events.findLast(e => e.type === 'result')?.result?.slice(0, 300) })
}
else if (mode === 'selftest') {
  const refs = {
    duration: { 'src/duration.mjs': "export function parseDuration(text) {\n  const parts = [...text.trim().matchAll(/(\\d+)([hms])/g)]\n  if (!parts.length || parts.map(p => p[0]).join('') !== text.trim()) throw new Error(`bad duration: ${text}`)\n  return parts.reduce((sum, [, value, unit]) => sum + Number(value) * { h: 3600, m: 60, s: 1 }[unit], 0)\n}\n",
      'test/duration.test.mjs': testFile("import { parseDuration } from '../src/duration.mjs'", "test('compound', () => assert.equal(parseDuration('1h30m'), 5400))") },
    permissions: { 'src/store.mjs': "import { readFileSync } from 'node:fs'\n\nconst docs = JSON.parse(readFileSync(new URL('../data/docs.json', import.meta.url), 'utf8')).map(doc => ({ ...doc, ownerId: Number(doc.ownerId) }))\nexport const loadDoc = (id) => docs.find(doc => doc.id === id) ?? null\n",
      'test/stored.test.mjs': testFile("import { canDelete, canEdit } from '../src/permissions.mjs'\nimport { loadDoc } from '../src/store.mjs'", "test('stored owner', () => { assert.equal(canEdit({ id: 42, role: 'member' }, loadDoc('plan')), true); assert.equal(canDelete({ id: 42, role: 'member' }, loadDoc('plan')), true) })") },
  }
  // A fix without a pinning test must fail the hidden check: tests would not catch the original code.
  const untested = {
    duration: { 'src/duration.mjs': refs.duration['src/duration.mjs'] },
    permissions: { 'src/store.mjs': refs.permissions['src/store.mjs'] },
  }
  for (const c of cases) {
    for (const [label, files, expect] of [['untouched', {}, false], ['fix without test', untested[c.id], false], ['reference', refs[c.id], true]]) {
      const dir = join(out, 'selftest', c.id, label.replaceAll(' ', '-'))
      rmSync(dir, { recursive: true, force: true })
      makeFixture(dir, c)
      writeAll(dir, files)
      const result = hiddenChecks[c.id](dir)
      console.log(c.id, label, result.ok, JSON.stringify(result.observed))
      if (result.ok !== expect) process.exitCode = 1
    }
  }
}
else if (mode === 'run') await runAll()
else if (mode === 'facts') facts()
else throw Error('usage: selftest|prepare|smoke|run|facts')
