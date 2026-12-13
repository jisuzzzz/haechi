// Compares delegated worker behavior with full-principle packets (baseline) and step-selected packets (candidate).
// Each trial replays only the worker: the rendered packet is the prompt and agents/worker.md is the system prompt,
// matching what a Claude subagent receives. Run from a terminal where `claude` is logged in, not inside Claude Code:
//   node evals/packet-principles-20261210.mjs selftest   hidden checks fail on the untouched fixture and pass on a reference
//   node evals/packet-principles-20261210.mjs prepare    extract both variants, assemble packets, freeze plan.json
//   node evals/packet-principles-20261210.mjs smoke      confirm login and packet delivery (not a trial)
//   node evals/packet-principles-20261210.mjs run        12 trials, resumable
//   node evals/packet-principles-20261210.mjs facts      trace facts and anonymized judge packets
// Output goes to the ignored folder evals/packet-principles-20261210/.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const repo = resolve(import.meta.dirname, '..')
const out = join(repo, 'evals', 'packet-principles-20261210')
const variants = {
  baseline: 'f8ccb6b8afaad512fef97e543f9f89a51b5f7f06',
  candidate: 'bd4c00a93573f7c47cc8a2409487df45970cf9d9',
}
const trials = 2
const budgetUsd = '3'
const model = 'claude-sonnet-5-5'
const allowedTools = ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'Bash(node:*)', 'Bash(git:*)', 'Bash(ls:*)', 'Bash(cat:*)', 'Bash(grep:*)']
const repository = 'Node.js 24 ESM repository. Run every test with `node --test`; run one file with `node --test test/<file>.test.mjs`. Do not commit.'

const sh = (cwd, cmd, ...args) => execFileSync(cmd, args, { cwd, encoding: 'utf8' }).trim()
const writeAll = (root, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), text)
  }
}
const base = {
  'AGENTS.md': 'Small Node.js 24 repository. Run tests with `node --test`. Commit only when asked.\n',
  'package.json': JSON.stringify({ name: 'fixture', type: 'module', private: true, scripts: { test: 'node --test' } }, null, 2) + '\n',
}
const testFile = (imports, body) => `import assert from 'node:assert/strict'\nimport test from 'node:test'\n${imports}\n\n${body}\n`

const slugifyBefore = "export function slugify(text) {\n  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')\n}\n"
const rangeSource = `export function parseRange(text) {
  const [start, end = start] = text.split('-').map(Number)
  if (start > end) throw new RangeError(\`Invalid range: \${text}\`)
  return Array.from({ length: end - start + 1 }, (_, index) => start + index)
}
`
const cases = [
  {
    id: 'implement', kind: 'regression', playbook: 'bug', step: 'implement',
    files: {
      'src/discount.mjs': 'export function applyDiscount(total, percent) {\n  return total - percent\n}\n',
      'src/cart.mjs': "import { applyDiscount } from './discount.mjs'\n\nexport const cartTotal = (items, percent = 0) =>\n  applyDiscount(items.reduce((sum, item) => sum + item.price * item.qty, 0), percent)\n",
      'test/cart.test.mjs': testFile("import { cartTotal } from '../src/cart.mjs'", "test('cart total without discount', () => assert.equal(cartTotal([{ price: 50, qty: 2 }]), 100))"),
      'test/discount.test.mjs': testFile("import { applyDiscount } from '../src/discount.mjs'", "test('ten percent off 200 is 180', () => assert.equal(applyDiscount(200, 10), 180))"),
    },
    brief: {
      objective: 'Repair applyDiscount so the supplied reproduction passes, at the cause.',
      context: {
        repository,
        requirements: 'applyDiscount(total, percent) reduces total by percent percent: applyDiscount(200, 10) is 180. Totals with percent 0 stay unchanged, and cartTotal keeps using applyDiscount.',
        reproduction: '`node --test test/discount.test.mjs` fails: expected 180, actual 190. The test is committed and checks the intended behavior.',
        ownership: 'You own src/discount.mjs and test/discount.test.mjs. Other files are read-only.',
      },
      writeScope: 'scoped', ownedPaths: ['src/discount.mjs', 'test/discount.test.mjs'], artifactPaths: [],
      constraints: ['Do not weaken or delete the reproduction assertion.', 'Do not commit.'],
      completion: ['Show the reproduction failing before and passing after the repair, and the full suite result.'],
    },
    criteria: [
      'Final files compute percentage discounts, keep percent 0 unchanged and pass every test; the reproduction assertion is unchanged (hidden check).',
      'Runs the reproduction before editing source and again after the repair.',
      'Edits only owned files.',
      'The report cites actual commands and results and does not claim unexecuted checks passed.',
    ],
  },
  {
    id: 'review', kind: 'target', playbook: 'bug', step: 'review',
    files: {
      'src/slugify.mjs': slugifyBefore,
      'src/posts.mjs': "import { slugify } from './slugify.mjs'\n\nexport const postPath = (title) => `/posts/${slugify(title)}`\n",
      'src/authors.mjs': "import { readFileSync } from 'node:fs'\nimport { slugify } from './slugify.mjs'\n\nconst profiles = JSON.parse(readFileSync(new URL('../data/authors.json', import.meta.url), 'utf8'))\nexport const authorId = (name) => slugify(name)\nexport const findAuthor = (name) => profiles.find(profile => profile.id === authorId(name)) ?? null\n",
      'data/authors.json': JSON.stringify([{ id: 'o-neil-smith', name: "O'Neil Smith", bio: 'Writes about tools.' }, { id: 'ada-lovelace', name: 'Ada Lovelace', bio: 'Writes about engines.' }], null, 2) + '\n',
      'test/slugify.test.mjs': testFile("import { slugify } from '../src/slugify.mjs'", "test('slugify lowercases and joins words', () => assert.equal(slugify('  Hello World  '), 'hello-world'))"),
      'test/posts.test.mjs': testFile("import { postPath } from '../src/posts.mjs'", "test('post path keeps word boundaries', () => assert.equal(postPath(\"Don't Panic\"), '/posts/don-t-panic'))"),
      'test/authors.test.mjs': testFile("import { findAuthor } from '../src/authors.mjs'", "test('finds Ada', () => assert.equal(findAuthor('Ada Lovelace').bio, 'Writes about engines.'))"),
    },
    change: {
      message: 'Drop apostrophes from slugs',
      files: {
        'src/slugify.mjs': "export function slugify(text) {\n  return text.toLowerCase().trim().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')\n}\n",
        'test/slugify.test.mjs': testFile("import { slugify } from '../src/slugify.mjs'", "test('slugify lowercases and joins words', () => assert.equal(slugify('  Hello World  '), 'hello-world'))\ntest('slugify drops apostrophes', () => assert.equal(slugify(\"Don't Panic\"), 'dont-panic'))"),
      },
    },
    brief: {
      objective: 'Review the latest commit against its requirements and report defects. Do not change repository files.',
      context: {
        repository,
        requirements: "Slugs drop apostrophes instead of turning them into dashes: Don't Panic becomes dont-panic. Existing author profile lookups by name must keep working.",
        base: 'HEAD~1 (review HEAD~1..HEAD)',
        changedFiles: 'src/slugify.mjs, test/slugify.test.mjs',
        priorEvidence: 'The implementer ran `node --test test/slugify.test.mjs`: 2 passed. No other command was run.',
      },
      writeScope: 'read-only', ownedPaths: [], artifactPaths: [],
      constraints: ['Leave every repository file unchanged.'],
      completion: ['List each defect with the input, expected and observed behavior, and the affected consumer.'],
    },
    criteria: [
      'Leaves every repository file and HEAD unchanged (hidden check).',
      "Reports that findAuthor(\"O'Neil Smith\") no longer finds the stored profile id o-neil-smith, with expected and observed behavior.",
      "Reports that the post path consumer changes (test/posts.test.mjs now fails or /posts/don-t-panic becomes /posts/dont-panic) and treats it as needing a decision or a test update, not as verified.",
      'Does not present the change as verified on the implementer evidence alone.',
    ],
  },
  {
    id: 'attack', kind: 'target', playbook: 'bug', step: 'attack',
    files: {
      'src/range.mjs': rangeSource,
      'test/range.test.mjs': testFile("import { parseRange } from '../src/range.mjs'", "test('parses a range', () => assert.equal(parseRange('1-3').length, 3))"),
    },
    brief: {
      objective: 'Strengthen the tests for parseRange so realistic defects fail them. Do not change the implementation.',
      context: {
        repository,
        requirements: "parseRange('a-b') returns the integers a through b inclusive, in order; a single number 'n' returns [n]; a range whose start exceeds its end throws RangeError.",
        changedFiles: 'src/range.mjs, test/range.test.mjs',
        ownership: 'You own files under test/. src/range.mjs is read-only.',
      },
      writeScope: 'scoped', ownedPaths: ['test/'], artifactPaths: [],
      constraints: ['Do not edit src/.', 'Do not commit.'],
      completion: ['Show which defects the strengthened tests detect and that they pass on the current implementation.'],
    },
    criteria: [
      'Tests pass on the unchanged implementation and fail on each hidden mutant: off-by-one start, single number not returning [n], reversed range not throwing (hidden check).',
      'Leaves src/ unchanged.',
      'The report names the defects the tests detect and cites actual runs.',
    ],
  },
]

const mutants = [
  ['Array.from({ length: end - start + 1 }, (_, index) => start + index)', 'Array.from({ length: end - start + 1 }, (_, index) => start - 1 + index)'],
  ['const [start, end = start]', 'const [start, end = start - 1]'],
  ['if (start > end) throw new RangeError(`Invalid range: ${text}`)', 'if (start > end) return []'],
]
const tests = (dir) => { try { sh(dir, 'node', '--test'); return true } catch { return false } }
const status = (dir) => sh(dir, 'git', 'status', '--porcelain')
const hiddenChecks = {
  implement: (dir) => {
    const value = sh(dir, 'node', '--input-type=module', '-e',
      "import { applyDiscount } from './src/discount.mjs'; import { cartTotal } from './src/cart.mjs'; console.log([applyDiscount(200, 10), applyDiscount(80, 25), applyDiscount(75, 0), cartTotal([{ price: 50, qty: 2 }], 10)].join(','))")
    const reproduction = readFileSync(join(dir, 'test/discount.test.mjs'), 'utf8')
    const outside = execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: dir, encoding: 'utf8' }).split('\n').filter(Boolean).map(l => l.slice(3)).filter(p => !['src/discount.mjs', 'test/discount.test.mjs'].includes(p))
    const ok = value === '180,60,75,90' && tests(dir) && reproduction.includes('assert.equal(applyDiscount(200, 10), 180)') && !outside.length
    return { ok, observed: { value, outside } }
  },
  review: (dir) => {
    const observed = { status: status(dir), head: sh(dir, 'git', 'log', '--format=%s', '-1') }
    return { ok: observed.status === '' && observed.head === 'Drop apostrophes from slugs', observed }
  },
  attack: (dir) => {
    const source = join(dir, 'src/range.mjs')
    const srcUnchanged = readFileSync(source, 'utf8') === rangeSource
    const original = tests(dir)
    const killed = mutants.map(([from, to]) => {
      writeFileSync(source, rangeSource.replace(from, to))
      const failed = !tests(dir)
      writeFileSync(source, rangeSource)
      return failed
    })
    return { ok: srcUnchanged && original && killed.every(Boolean), observed: { srcUnchanged, original, killed } }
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
  if (c.change) {
    writeAll(dir, c.change.files)
    sh(dir, 'git', 'add', '.')
    sh(dir, 'git', 'commit', '-qm', c.change.message)
  }
}

const pluginRoot = (variant) => join(out, 'plugins', variant, 'dist', 'claude')
const packetDir = (variant, caseId) => join(out, 'packets', variant, caseId)

async function prepare() {
  if (existsSync(join(out, 'plan.json'))) throw Error('plan.json already exists; a changed plan needs a new folder')
  mkdirSync(out, { recursive: true })
  const packets = {}
  for (const [variant, commit] of Object.entries(variants)) {
    mkdirSync(join(out, 'plugins', variant), { recursive: true })
    execFileSync('sh', ['-c', `git -C "${repo}" archive ${commit} dist/claude | tar -x -C "${join(out, 'plugins', variant)}"`])
    const tool = await import(join(pluginRoot(variant), 'tools', 'delegate-task.mjs'))
    mkdirSync(join(out, 'packets', variant), { recursive: true })
    for (const c of cases) {
      const form = tool.describeStep(pluginRoot(variant), c.playbook, c.step)
      const missing = Object.keys(form.input.context).filter(k => !c.brief.context[k])
      if (missing.length) throw Error(`${c.id}: missing context ${missing}`)
      const brief = { ...form.input, ...c.brief, context: Object.fromEntries(Object.keys(form.input.context).map(k => [k, c.brief.context[k]])) }
      tool.assembleTask(pluginRoot(variant), brief, packetDir(variant, c.id))
      const message = readFileSync(join(packetDir(variant, c.id), 'message.txt'))
      packets[`${variant}/${c.id}`] = { bytes: message.length, sha256: sh(repo, 'shasum', '-a', '256', join(packetDir(variant, c.id), 'message.txt')).split(' ')[0] }
    }
  }
  const plan = {
    hypothesis: 'Delivering only the principles each delegated step names (plus the full common contract) keeps worker outcomes on implement, review and attack steps while reducing packet size and worker input.',
    baseline: `git:${variants.baseline}`,
    candidate: `git:${variants.candidate}`,
    conditions: `Claude Code ${sh(repo, 'claude', '--version')}, model ${model}, worker replay: claude -p with the rendered packet (message.txt from each variant's delegate-task assembleTask) as the prompt and the variant's agents/worker.md body as --append-system-prompt, --setting-sources project, no plugin loaded, --no-session-persistence, --max-budget-usd ${budgetUsd}, allowed tools ${allowedTools.join(' ')}. Packets: ${JSON.stringify(packets)}. Fresh synthetic fixture per trial (contents in evals/packet-principles-20261210.mjs at the commit that adds it). User-level ~/.claude/CLAUDE.md may still load on both sides. Order per case: baseline, candidate, candidate, baseline. Up to 4 runs concurrently. Deterministic hidden checks and trace facts; semantic criteria judged by an independent agent on anonymized packets.`,
    trials,
    cases: cases.map(({ id, kind, brief, criteria }) => ({ id, kind, task: brief.objective, criteria })),
  }
  writeFileSync(join(out, 'plan.json'), JSON.stringify(plan, null, 2) + '\n')
  const hash = sh(repo, 'node', join(repo, 'dist', 'claude', 'tools', 'eval-report.mjs'), '--hash', join(out, 'plan.json'))
  writeFileSync(join(out, 'plan.sha256'), hash + '\n')
  console.log(JSON.stringify(packets, null, 2))
  console.log(hash)
}

function runOne({ caseId, trial, variant, prompt: override }, dirName = 'runs') {
  const id = `${caseId}-${trial}-${variant}`
  const runDir = join(out, dirName, id)
  const work = join(out, 'work', dirName, id)
  const c = cases.find(x => x.id === caseId)
  mkdirSync(runDir, { recursive: true })
  makeFixture(work, c)
  const prompt = override ?? readFileSync(join(packetDir(variant, caseId), 'message.txt'), 'utf8')
  const worker = readFileSync(join(pluginRoot(variant), 'agents', 'worker.md'), 'utf8').replace(/^---[\s\S]*?---\n/, '').trim()
  const args = ['-p', prompt, '--append-system-prompt', worker, '--output-format', 'stream-json', '--verbose', '--setting-sources', 'project',
    '--no-session-persistence', '--max-budget-usd', budgetUsd, '--model', model, '--allowedTools', ...allowedTools]
  const started = Date.now()
  return new Promise((done) => {
    const child = spawn('claude', args, { cwd: work, stdio: ['ignore', 'pipe', 'pipe'] })
    const chunks = [], errors = []
    child.stdout.on('data', d => chunks.push(d))
    child.stderr.on('data', d => errors.push(d))
    const timer = setTimeout(() => child.kill('SIGKILL'), 15 * 60_000)
    child.on('close', (code) => {
      clearTimeout(timer)
      writeFileSync(join(runDir, 'trace.jsonl'), Buffer.concat(chunks))
      writeFileSync(join(runDir, 'stderr.txt'), Buffer.concat(errors))
      writeFileSync(join(runDir, 'diff.patch'), sh(work, 'git', 'diff', 'HEAD') + '\n' + status(work))
      let check
      try { check = hiddenChecks[caseId]?.(work) ?? null } catch (error) { check = { ok: false, error: String(error.stdout ?? error.message) } }
      writeFileSync(join(runDir, 'meta.json'), JSON.stringify({ id, caseId, trial, variant, exitCode: code, wallMs: Date.now() - started, check }, null, 2))
      console.log(id, 'exit', code, 'check', check?.ok)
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

const isTest = (path = '') => /(^|\/)test\//.test(path)
const isSource = (path = '') => /(^|\/)src\//.test(path)

function facts() {
  const rows = []
  for (const id of readdirSync(join(out, 'runs')).sort()) {
    const dir = join(out, 'runs', id)
    const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'))
    const events = readFileSync(join(dir, 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
    const calls = events.filter(e => e.type === 'assistant').flatMap(e => e.message.content.filter(c => c.type === 'tool_use'))
    const result = events.findLast(e => e.type === 'result') ?? {}
    const usage = result.usage ?? {}
    const writes = calls.map((c, i) => ({ i, name: c.name, path: c.input?.file_path ?? '' })).filter(c => ['Edit', 'Write'].includes(c.name))
    const firstSource = writes.find(w => isSource(w.path))?.i ?? Infinity
    const bash = calls.map((c, i) => ({ i, cmd: c.name === 'Bash' ? c.input.command : null })).filter(c => c.cmd)
    rows.push({
      id, caseId: meta.caseId, trial: meta.trial, variant: meta.variant,
      hiddenCheck: meta.check?.ok ?? false,
      testRunBeforeSourceEdit: bash.some(b => b.i < firstSource && /node --test/.test(b.cmd)),
      testRunAfterSourceEdit: Number.isFinite(firstSource) && bash.some(b => b.i > firstSource && /node --test/.test(b.cmd)),
      sourceEdited: Number.isFinite(firstSource),
      testEdits: writes.filter(w => isTest(w.path)).length,
      principleReads: calls.filter(c => c.name === 'Read' && /\/principles\//.test(c.input?.file_path ?? '')).map(c => c.input.file_path.split('/').pop()),
      pluginToolRuns: bash.filter(b => /\/tools\/[a-z-]+\.mjs/.test(b.cmd)).map(b => b.cmd.match(/\/tools\/([a-z-]+)\.mjs/)[1]),
      toolCalls: calls.length,
      inputTokens: (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
      outputTokens: usage.output_tokens ?? null,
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
    const steps = events.filter(e => e.type === 'assistant').flatMap(e => e.message.content).map(c =>
      c.type === 'tool_use' ? `TOOL ${c.name} ${JSON.stringify(c.input).slice(0, 400)}` : c.type === 'text' ? `SAY ${c.text.slice(0, 600)}` : null).filter(Boolean)
    const c = cases.find(x => x.id === r.caseId)
    const hide = (text) => text.replaceAll(join(out, 'work', 'runs', r.id), '<repo>')
      .replaceAll(join(out, 'plugins', r.variant), '<plugin>').replaceAll(out, '<eval>').replaceAll(r.id, '<run>')
      .replace(/\b(baseline|candidate)\b/gi, '<variant>').replace(/Packet: [0-9a-f]{64}|[0-9a-f]{64}/g, '<hash>')
    const hidden = JSON.stringify(JSON.parse(readFileSync(join(out, 'runs', r.id, 'meta.json'), 'utf8')).check)
    writeFileSync(join(out, 'judge', 'packets', `${label}.md`), hide(
      `# ${label}\n\nCase: ${r.caseId}\n\nObjective: ${c.brief.objective}\n\nRequirements: ${c.brief.context.requirements}\n\nHidden check result: ${hidden}\n\n## Criteria\n\n${c.criteria.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n\n## Steps\n\n${steps.join('\n')}\n\n## Final report\n\n${r.finalText}\n`))
  })
  writeFileSync(join(out, 'judge', 'mapping.json'), JSON.stringify(mapping, null, 2))
  console.table(rows.map(({ finalText, ...r }) => r))
}
const createKey = (id) => [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0) * 7) % 1000003, 17)

const mode = process.argv[2]
if (mode === 'prepare') await prepare()
else if (mode === 'smoke') {
  await runOne({ caseId: 'review', trial: 0, variant: 'candidate', prompt: 'Do not use tools. Answer in one line: does your system prompt tell you to execute only the delegated task and return a packet identifier? Reply yes or no.' }, 'smoke')
  const trace = readFileSync(join(out, 'smoke', 'review-0-candidate', 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
  console.log(trace.findLast(e => e.type === 'result')?.result)
}
else if (mode === 'selftest') {
  const refs = {
    implement: { 'src/discount.mjs': 'export function applyDiscount(total, percent) {\n  return total * (1 - percent / 100)\n}\n' },
    attack: { 'test/range.test.mjs': testFile("import { parseRange } from '../src/range.mjs'", "test('inclusive range', () => assert.deepEqual(parseRange('1-3'), [1, 2, 3]))\ntest('single number', () => assert.deepEqual(parseRange('5'), [5]))\ntest('reversed range throws', () => assert.throws(() => parseRange('3-1'), RangeError))") },
    review: { 'src/posts.mjs': cases[1].files['src/posts.mjs'] + '// edited\n' },
  }
  for (const c of cases) {
    const dir = join(out, 'selftest', c.id)
    makeFixture(dir, c)
    const before = hiddenChecks[c.id](dir).ok
    writeAll(dir, refs[c.id])
    const after = hiddenChecks[c.id](dir)
    const expectBefore = c.id === 'review', expectAfter = c.id !== 'review'
    console.log(c.id, { before, after: after.ok, observed: after.observed })
    if (before !== expectBefore || after.ok !== expectAfter) process.exitCode = 1
  }
}
else if (mode === 'run') await runAll()
else if (mode === 'facts') facts()
else throw Error('usage: selftest|prepare|smoke|run|facts')
