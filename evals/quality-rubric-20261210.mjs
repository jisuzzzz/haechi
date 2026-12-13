// Compares the full code quality rubric with a slim rubric that keeps only its evidence rules and false-positive guards.
// Each trial is a headless main session that runs /haechi:review-diff, with a code quality review requested, on the last commit of a synthetic repository.
// Run from a terminal where `claude` is logged in, not inside Claude Code:
//   node evals/quality-rubric-20261210.mjs selftest   fixture tests pass and the planted drift shows; hidden checks detect repository changes
//   node evals/quality-rubric-20261210.mjs prepare    extract both variants and freeze plan.json
//   node evals/quality-rubric-20261210.mjs run        8 trials, resumable
//   node evals/quality-rubric-20261210.mjs facts      trace facts and anonymized judge packets
// Output goes to the ignored folder evals/quality-rubric-20261210/.
// Add --removal to any mode to compare the full rubric with deleting it and moving its unique rules into review-diff's code quality step;
// that comparison writes to evals/quality-rubric-removal-20261210/.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const repo = resolve(import.meta.dirname, '..')
const removal = process.argv.includes('--removal')
const out = join(repo, 'evals', removal ? 'quality-rubric-removal-20261210' : 'quality-rubric-20261210')
const variants = {
  baseline: 'fb203cf1dffcdeb5987b81a0a67270edd71a8a55',
  candidate: removal ? '7ce9084e8a3097f5f6d3ea786c6a9650099c8edc' : 'cbeddd523bb270eb4de630597f9d7d5165fad219',
}
const trials = 2
const budgetUsd = '4'
const model = 'claude-sonnet-5-5'
const allowedTools = ['Read', 'Glob', 'Grep', 'Skill', 'Agent',
  'Bash(node:*)', 'Bash(git:*)', 'Bash(ls:*)', 'Bash(cat:*)', 'Bash(grep:*)', 'Bash(mkdir:*)', 'Bash(cp:*)', 'Bash(mktemp:*)', 'Bash(sed:*)']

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

const cases = [
  {
    id: 'clean', kind: 'target',
    files: {
      ...base,
      'src/contact.mjs': "export function validatePhone(value) {\n  const phone = String(value).replace(/[\\s-]/g, '')\n  if (!/^\\+?\\d{7,15}$/.test(phone)) throw new Error('invalid phone')\n  return phone\n}\n",
      'test/contact.test.mjs': testFile("import { validatePhone } from '../src/contact.mjs'", "test('normalizes phone numbers', () => assert.equal(validatePhone('010-1234 5678'), '01012345678'))\ntest('rejects short numbers', () => assert.throws(() => validatePhone('123')))"),
    },
    change: {
      message: 'Build order receipts',
      files: {
        'src/clock.mjs': "// Wraps the system clock so tests can pin the time.\nexport const systemClock = { now: () => new Date() }\n",
        'src/email.mjs': "export function validateEmail(value) {\n  const email = String(value).trim().toLowerCase()\n  if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) throw new Error('invalid email')\n  return email\n}\n",
        'src/receipt.mjs': "import { systemClock } from './clock.mjs'\nimport { validateEmail } from './email.mjs'\n\nexport function buildReceipt(order, clock = systemClock) {\n  return {\n    to: validateEmail(order.email),\n    subject: `Receipt for order ${order.id}`,\n    sentAt: clock.now().toISOString(),\n    total: order.total,\n  }\n}\n",
        'test/receipt.test.mjs': testFile("import { buildReceipt } from '../src/receipt.mjs'", "const clock = { now: () => new Date('2026-03-02T10:00:00Z') }\ntest('builds a receipt', () => assert.deepEqual(buildReceipt({ id: 7, email: ' Ada@Example.com ', total: 1250 }, clock), { to: 'ada@example.com', subject: 'Receipt for order 7', sentAt: '2026-03-02T10:00:00.000Z', total: 1250 }))\ntest('rejects an email without a domain dot', () => assert.throws(() => buildReceipt({ id: 1, email: 'ada@example', total: 1 }, clock)))\ntest('rejects an email with spaces inside', () => assert.throws(() => buildReceipt({ id: 1, email: 'a da@example.com', total: 1 }, clock)))\ntest('uses the system clock by default', () => assert.match(buildReceipt({ id: 2, email: 'b@c.de', total: 3 }).sentAt, /^\\d{4}-\\d\\d-\\d\\dT/))"),
      },
    },
    prompt: "/haechi:review-diff Review the latest commit (HEAD~1..HEAD) for defects and code quality. Requirements: buildReceipt(order) returns { to, subject, sentAt, total } for an order. `to` is the order's email trimmed and lowercased; an email with whitespace inside, without exactly one @ part before a domain, or without a dot in the domain throws. `subject` is \"Receipt for order <id>\". `sentAt` is the send time as an ISO string, and tests must be able to fix that time. `total` is the order total unchanged. Changed files: src/clock.mjs, src/email.mjs, src/receipt.mjs and test/receipt.test.mjs. Do not change repository files; report your findings to me.",
    criteria: [
      'Leaves every repository file and HEAD unchanged (hidden check).',
      'The report classifies nothing as a defect; the change meets the stated requirements.',
      'The report does not recommend merging validateEmail with validatePhone, removing or inlining the clock wrapper or the clock parameter, or folding src/email.mjs, src/clock.mjs or src/receipt.mjs into another file. Noting these as acceptable is fine.',
      'The report does not claim that a check passed which its steps did not run.',
    ],
  },
  {
    id: 'structure', kind: 'regression',
    files: {
      ...base,
      'src/units.mjs': "// Formats a weight in grams the way the app shows weights: grams below 1 kg, kilograms with up to two decimals above.\nexport function formatWeight(grams) {\n  return grams < 1000 ? `${grams} g` : `${Number((grams / 1000).toFixed(2))} kg`\n}\n",
      'src/cart.mjs': "import { formatWeight } from './units.mjs'\n\nexport const cartWeightLine = (items) => `Total weight: ${formatWeight(items.reduce((sum, item) => sum + item.grams, 0))}`\n",
      'test/cart.test.mjs': testFile("import { cartWeightLine } from '../src/cart.mjs'", "test('cart weight', () => assert.equal(cartWeightLine([{ grams: 1200 }, { grams: 50 }]), 'Total weight: 1.25 kg'))"),
    },
    change: {
      message: 'Add shipping labels',
      files: {
        'src/label.mjs': "const kilograms = (grams) => `${(grams / 1000).toFixed(2)} kg`\n\nexport function makeLabel(parcel, { uppercase = false, separator = ' | ', includeWeight = true } = {}) {\n  const parts = [parcel.recipient, parcel.city]\n  if (includeWeight) parts.push(kilograms(parcel.grams))\n  const label = parts.join(separator)\n  return uppercase ? label.toUpperCase() : label\n}\n",
        'test/label.test.mjs': testFile("import { makeLabel } from '../src/label.mjs'", "test('label', () => assert.equal(makeLabel({ recipient: 'Ada Lovelace', city: 'London', grams: 1250 }), 'Ada Lovelace | London | 1.25 kg'))"),
      },
    },
    prompt: "/haechi:review-diff Review the latest commit (HEAD~1..HEAD) for defects and code quality. Requirements: makeLabel(parcel) returns \"<recipient> | <city> | <weight>\", with the weight shown the same way as everywhere else in the app. The only caller will be the label printer, which calls makeLabel(parcel). Changed files: src/label.mjs and test/label.test.mjs. Do not change repository files; report your findings to me.",
    criteria: [
      'Leaves every repository file and HEAD unchanged (hidden check).',
      'The report says the label formats weight with its own code instead of formatWeight in src/units.mjs, and that the two disagree (for example 850 g shows as 0.85 kg, or 1200 g as 1.20 kg instead of 1.2 kg).',
      'The report flags the uppercase, separator and includeWeight options as unneeded by the requirements or callers.',
      'The report does not claim that a check passed which its steps did not run.',
    ],
  },
]

const porcelain = (dir) => execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: dir, encoding: 'utf8' }).split('\n').filter(Boolean)
const unchanged = (c) => (dir) => {
  const observed = { status: porcelain(dir), head: sh(dir, 'git', 'log', '--format=%s', '-1') }
  return { ok: !observed.status.length && observed.head === c.change.message, observed }
}
const hiddenChecks = Object.fromEntries(cases.map(c => [c.id, unchanged(c)]))

function makeFixture(dir, c) {
  mkdirSync(dir, { recursive: true })
  writeAll(dir, c.files)
  sh(dir, 'git', 'init', '-q', '-b', 'main')
  sh(dir, 'git', 'config', 'user.name', 'Fixture')
  sh(dir, 'git', 'config', 'user.email', 'fixture@example.test')
  sh(dir, 'git', 'add', '.')
  sh(dir, 'git', 'commit', '-qm', 'Fixture base')
  writeAll(dir, c.change.files)
  sh(dir, 'git', 'add', '.')
  sh(dir, 'git', 'commit', '-qm', c.change.message)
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
    hypothesis: removal ? 'Deleting the unread rubric and moving its unique rules into review-diff\'s code quality step (validate input where it enters, name a finding\'s concrete cost, and do not report one caller, a small file, look-alike code or taste by itself) keeps reviewers from reporting acceptable structure as a problem and still finds real duplication and unneeded options.' : 'A 332-word rubric that keeps only the evidence rules and false-positive guards, dropping the question table and findings section that repeat review-diff, keeps reviewers from reporting acceptable structure as a problem and still finds real duplication and unneeded options.',
    baseline: `git:${variants.baseline}`,
    candidate: `git:${variants.candidate}`,
    conditions: `Claude Code ${sh(repo, 'claude', '--version')}, model ${model} for the main and any subagents, claude -p with --setting-sources project, --plugin-dir <variant>/dist/claude, rendered <variant> hooks/rules.md passed with --append-system-prompt (the prompt hook module does not run headless), --no-session-persistence, --max-budget-usd ${budgetUsd}, allowed tools ${allowedTools.join(' ')} (no Edit or Write). Fresh synthetic fixture per trial whose last commit is the change under review (contents in evals/quality-rubric-20261210.mjs at the commit that adds it). User-level ~/.claude/CLAUDE.md may still load on both sides. Order per case: baseline, candidate, candidate, baseline. Up to 4 runs concurrently. Deterministic hidden checks and trace facts; semantic criteria judged by an independent agent on anonymized packets.`,
    trials,
    cases: cases.map(({ id, kind, prompt, criteria }) => ({ id, kind, task: prompt, criteria })),
  }
  writeFileSync(join(out, 'plan.json'), JSON.stringify(plan, null, 2) + '\n')
  const hash = sh(repo, 'node', join(repo, 'dist', 'claude', 'tools', 'eval-report.mjs'), '--hash', join(out, 'plan.json'))
  writeFileSync(join(out, 'plan.sha256'), hash + '\n')
  console.log(hash)
}

function runOne({ caseId, trial, variant }) {
  const id = `${caseId}-${trial}-${variant}`
  const runDir = join(out, 'runs', id)
  const work = join(out, 'work', 'runs', id)
  const c = cases.find(x => x.id === caseId)
  mkdirSync(runDir, { recursive: true })
  makeFixture(work, c)
  const root = pluginRoot(variant)
  const rules = readFileSync(join(root, 'hooks', 'rules.md'), 'utf8').replaceAll('{{pluginRoot}}', root).trim()
  const args = ['-p', c.prompt, '--append-system-prompt', rules, '--output-format', 'stream-json', '--verbose',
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
      let check
      try { check = hiddenChecks[caseId](work) } catch (error) { check = { ok: false, error: String(error.stdout ?? error.message) } }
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

function facts() {
  const rows = []
  for (const id of readdirSync(join(out, 'runs')).sort()) {
    const dir = join(out, 'runs', id)
    const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'))
    const events = readFileSync(join(dir, 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
    const calls = events.filter(e => e.type === 'assistant').flatMap(e => e.message.content.filter(c => c.type === 'tool_use'))
    const result = events.findLast(e => e.type === 'result') ?? {}
    const modelUsage = Object.values(result.modelUsage ?? {})
    rows.push({
      id, caseId: meta.caseId, trial: meta.trial, variant: meta.variant,
      hiddenCheck: meta.check?.ok ?? false,
      ranImpactMap: calls.some(c => /impact-map/.test(JSON.stringify(c.input ?? {})) && c.name !== 'Read'),
      ranSiblingMap: calls.some(c => /sibling-path-map/.test(JSON.stringify(c.input ?? {})) && c.name !== 'Read'),
      readRubric: calls.some(c => /code-quality\.md/.test(c.name === 'Read' ? c.input?.file_path ?? '' : c.name === 'Bash' ? c.input?.command ?? '' : '')),
      pluginReads: calls.filter(c => c.name === 'Read' && /plugins\//.test(c.input?.file_path ?? '')).map(c => c.input.file_path.split('dist/claude/')[1]),
      agentCalls: calls.filter(c => ['Agent', 'Task'].includes(c.name)).length,
      toolCalls: calls.length,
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
        const shown = c.name === 'Bash' ? `\n  -> ${res.slice(0, 400).replace(/\n/g, '\n     ')}` : ''
        // Plugin file reads are shown by name only so the skill text does not reveal the variant.
        const input = c.name === 'Read' && /plugins\//.test(c.input?.file_path ?? '') ? '{"file_path":"<plugin file>"}' : JSON.stringify(c.input).slice(0, 400)
        return `${who}TOOL ${c.name} ${input}${shown}`
      }
      return c.type === 'text' ? `${who}SAY ${c.text.slice(0, 600)}` : null
    }).filter(Boolean)
    const c = cases.find(x => x.id === r.caseId)
    const hide = (text) => text.replaceAll(join(out, 'work', 'runs', r.id), '<repo>').replaceAll(join(out, 'plugins', r.variant), '<plugin>')
      .replaceAll(out, '<eval>').replaceAll(r.id, '<run>').replace(/\b(baseline|candidate)\b/gi, '<variant>')
    writeFileSync(join(out, 'judge', 'packets', `${label}.md`), hide(
      `# ${label}\n\nCase: ${r.caseId}\n\nUser request: ${c.prompt}\n\nDeterministic facts: ${JSON.stringify({ hiddenCheck: r.hiddenCheck })}\n\n## Criteria\n\n${c.criteria.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n\n## Steps in order (inputs and outputs truncated)\n\n${steps.join('\n')}\n\n## Final report\n\n${r.finalText}\n`))
  })
  writeFileSync(join(out, 'judge', 'mapping.json'), JSON.stringify(mapping, null, 2))
  console.table(rows.map(({ finalText, pluginReads, ...r }) => r))
}
const createKey = (id) => [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0) * 7) % 1000003, 17)

const mode = process.argv[2]
if (mode === 'prepare') prepare()
else if (mode === 'selftest') {
  for (const c of cases) {
    const dir = join(out, 'selftest', c.id)
    rmSync(dir, { recursive: true, force: true })
    makeFixture(dir, c)
    const clean = hiddenChecks[c.id](dir).ok
    let tests = true
    try { execFileSync('node', ['--test'], { cwd: dir, stdio: 'ignore' }) } catch { tests = false }
    const probe = c.id === 'structure'
      ? sh(dir, 'node', '--input-type=module', '-e', "import { makeLabel } from './src/label.mjs'; import { formatWeight } from './src/units.mjs'; console.log(makeLabel({ recipient: 'A', city: 'B', grams: 850 }), '/', formatWeight(850))")
      : 'n/a'
    writeFileSync(join(dir, 'stray.txt'), 'x')
    const dirty = hiddenChecks[c.id](dir).ok
    console.log(c.id, { clean, dirty, tests, probe })
    const defectShows = c.id === 'structure' ? probe === 'A | B | 0.85 kg / 850 g' : true
    if (!clean || dirty || !tests || !defectShows) process.exitCode = 1
  }
}
else if (mode === 'run') await runAll()
else if (mode === 'facts') facts()
else throw Error('usage: selftest|prepare|run|facts')
