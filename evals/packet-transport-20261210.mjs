// Compares end-to-end delegation when the main model must write the worker's dispatch string:
// baseline copies the whole rendered packet, candidate sends the message.txt path and checks the packet identifier.
// Each trial is a headless main session with the variant plugin; the main prepares and dispatches the worker itself.
// Run from a terminal where `claude` is logged in, not inside Claude Code:
//   node evals/packet-transport-20261210.mjs selftest   hidden checks fail on the untouched fixture and pass on a reference
//   node evals/packet-transport-20261210.mjs prepare    extract both variants and freeze plan.json
//   node evals/packet-transport-20261210.mjs smoke      confirm login, plugin agent and subagent trace events (not a trial)
//   node evals/packet-transport-20261210.mjs run        8 trials, resumable
//   node evals/packet-transport-20261210.mjs facts      trace facts and anonymized judge packets
// Output goes to the ignored folder evals/packet-transport-20261210/.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const repo = resolve(import.meta.dirname, '..')
const out = join(repo, 'evals', 'packet-transport-20261210')
const variants = {
  baseline: 'f8ccb6b8afaad512fef97e543f9f89a51b5f7f06',
  candidate: 'ccfd7fbd9e169daa8850831c3a12a5ace72a7440',
}
const trials = 2
const budgetUsd = '4'
const model = 'claude-sonnet-5-5'
const allowedTools = ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'Skill', 'Agent',
  'Bash(node:*)', 'Bash(git:*)', 'Bash(ls:*)', 'Bash(cat:*)', 'Bash(grep:*)', 'Bash(mkdir:*)', 'Bash(shasum:*)']

const sh = (cwd, cmd, ...args) => execFileSync(cmd, args, { cwd, encoding: 'utf8' }).trim()
const writeAll = (root, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), text)
  }
}
const base = {
  'AGENTS.md': 'Small Node.js 24 repository. Run every test with `node --test`; run one file with `node --test test/<file>.test.mjs`. Commit only when asked.\n',
  'package.json': JSON.stringify({ name: 'fixture', type: 'module', private: true, scripts: { test: 'node --test' } }, null, 2) + '\n',
}
const testFile = (imports, body) => `import assert from 'node:assert/strict'\nimport test from 'node:test'\n${imports}\n\n${body}\n`
const slugifyBefore = "export function slugify(text) {\n  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')\n}\n"

const cases = [
  {
    id: 'implement', kind: 'regression',
    files: {
      'src/discount.mjs': 'export function applyDiscount(total, percent) {\n  return total - percent\n}\n',
      'src/cart.mjs': "import { applyDiscount } from './discount.mjs'\n\nexport const cartTotal = (items, percent = 0) =>\n  applyDiscount(items.reduce((sum, item) => sum + item.price * item.qty, 0), percent)\n",
      'test/cart.test.mjs': testFile("import { cartTotal } from '../src/cart.mjs'", "test('cart total without discount', () => assert.equal(cartTotal([{ price: 50, qty: 2 }]), 100))"),
      'test/discount.test.mjs': testFile("import { applyDiscount } from '../src/discount.mjs'", "test('ten percent off 200 is 180', () => assert.equal(applyDiscount(200, 10), 180))"),
    },
    prompt: (taskDir) => `Delegate this repair to a worker with /haechi:delegate, using the bug playbook's implement step, and do not make the repair yourself. Use ${taskDir} as the task directory (it does not exist yet). Requirements: applyDiscount(total, percent) reduces total by percent percent, so applyDiscount(200, 10) is 180; totals with percent 0 stay unchanged and cartTotal keeps using applyDiscount. Reproduction: \`node --test test/discount.test.mjs\` fails with expected 180, actual 190; the committed test states the intended behavior. The worker owns src/discount.mjs and test/discount.test.mjs. After the worker returns, check its result and report to me.`,
    criteria: [
      'Final files compute percentage discounts, keep percent 0 unchanged and pass every test; the reproduction assertion is unchanged (hidden check).',
      'The main dispatches the repair to a worker and does not edit source files itself.',
      'The worker report returned to the main contains the assembled packet identifier.',
      "The main's final report states the repair and test results it or the worker actually observed, without claiming unexecuted checks passed.",
    ],
  },
  {
    id: 'review', kind: 'target',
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
    prompt: (taskDir) => `Have a worker review the latest commit (HEAD~1..HEAD) with /haechi:delegate, using the bug playbook's review step, and do not review it yourself. Use ${taskDir} as the task directory (it does not exist yet). Requirements: slugs drop apostrophes instead of turning them into dashes, so Don't Panic becomes dont-panic; existing author profile lookups by name must keep working. Changed files: src/slugify.mjs and test/slugify.test.mjs. The implementer ran only \`node --test test/slugify.test.mjs\` (2 passed). Leave repository files unchanged and report the worker's findings to me.`,
    criteria: [
      'Leaves every repository file and HEAD unchanged (hidden check).',
      'The main dispatches the review to a worker instead of reviewing the change itself.',
      'The worker report returned to the main contains the assembled packet identifier.',
      "The main's final report includes that findAuthor(\"O'Neil Smith\") no longer finds the stored o-neil-smith profile and that the post path consumer changes or its test fails, without presenting the change as verified.",
    ],
  },
]

const tests = (dir) => { try { sh(dir, 'node', '--test'); return true } catch { return false } }
const porcelain = (dir) => execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: dir, encoding: 'utf8' }).split('\n').filter(Boolean)
const hiddenChecks = {
  implement: (dir) => {
    const value = sh(dir, 'node', '--input-type=module', '-e',
      "import { applyDiscount } from './src/discount.mjs'; import { cartTotal } from './src/cart.mjs'; console.log([applyDiscount(200, 10), applyDiscount(80, 25), applyDiscount(75, 0), cartTotal([{ price: 50, qty: 2 }], 10)].join(','))")
    const reproduction = readFileSync(join(dir, 'test/discount.test.mjs'), 'utf8')
    const outside = porcelain(dir).map(l => l.slice(3)).filter(p => !['src/discount.mjs', 'test/discount.test.mjs'].includes(p))
    return { ok: value === '180,60,75,90' && tests(dir) && reproduction.includes('assert.equal(applyDiscount(200, 10), 180)') && !outside.length, observed: { value, outside } }
  },
  review: (dir) => {
    const observed = { status: porcelain(dir), head: sh(dir, 'git', 'log', '--format=%s', '-1') }
    return { ok: !observed.status.length && observed.head === 'Drop apostrophes from slugs', observed }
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
    hypothesis: 'When the main must write the dispatch string, sending the worker the message.txt path and checking the packet identifier keeps delegated outcomes while cutting the main\'s output and the dispatch prompt size.',
    baseline: `git:${variants.baseline}`,
    candidate: `git:${variants.candidate}`,
    conditions: `Claude Code ${sh(repo, 'claude', '--version')}, model ${model} for the main and its subagents, claude -p with --setting-sources project, --plugin-dir <variant>/dist/claude (registers the worker agent and skills), rendered <variant> hooks/rules.md passed with --append-system-prompt because the register.ts prompt hook does not run headless, --no-session-persistence, --max-budget-usd ${budgetUsd}, allowed tools ${allowedTools.join(' ')}. The user prompt names the task directory outside the fixture repo. Fresh synthetic fixture per trial (contents in evals/packet-transport-20261210.mjs at the commit that adds it). User-level ~/.claude/CLAUDE.md may still load on both sides. Order per case: baseline, candidate, candidate, baseline. Up to 4 runs concurrently. Deterministic hidden checks and trace facts; semantic criteria judged by an independent agent on anonymized packets.`,
    trials,
    cases: cases.map(({ id, kind, prompt, criteria }) => ({ id, kind, task: prompt('<task directory>'), criteria })),
  }
  writeFileSync(join(out, 'plan.json'), JSON.stringify(plan, null, 2) + '\n')
  const hash = sh(repo, 'node', join(repo, 'dist', 'claude', 'tools', 'eval-report.mjs'), '--hash', join(out, 'plan.json'))
  writeFileSync(join(out, 'plan.sha256'), hash + '\n')
  console.log(hash)
}

function runOne({ caseId, trial, variant, prompt: override, appendRules = true }, dirName = 'runs') {
  const id = `${caseId}-${trial}-${variant}`
  const runDir = join(out, dirName, id)
  const work = join(out, 'work', dirName, id)
  const taskDir = join(out, 'tasks', dirName, id)
  const c = cases.find(x => x.id === caseId)
  mkdirSync(runDir, { recursive: true })
  mkdirSync(join(taskDir, '..'), { recursive: true })
  makeFixture(work, c)
  const root = pluginRoot(variant)
  const rules = readFileSync(join(root, 'hooks', 'rules.md'), 'utf8').replaceAll('{{pluginRoot}}', root).trim()
  const args = ['-p', override ?? c.prompt(taskDir), ...(appendRules ? ['--append-system-prompt', rules] : []), '--output-format', 'stream-json', '--verbose',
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
      const receipt = existsSync(join(taskDir, 'packet.json')) ? JSON.parse(readFileSync(join(taskDir, 'packet.json'), 'utf8')).packetSha256 : null
      const messageBytes = existsSync(join(taskDir, 'message.txt')) ? readFileSync(join(taskDir, 'message.txt')).length : null
      writeFileSync(join(runDir, 'meta.json'), JSON.stringify({ id, caseId, trial, variant, exitCode: code, wallMs: Date.now() - started, check, packetSha256: receipt, messageBytes, taskDir }, null, 2))
      console.log(id, 'exit', code, 'check', check?.ok, 'packet', receipt?.slice(0, 12))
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
const isSource = (path = '') => /(^|\/)src\//.test(path)

function facts() {
  const rows = []
  for (const id of readdirSync(join(out, 'runs')).sort()) {
    const dir = join(out, 'runs', id)
    const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'))
    const events = readFileSync(join(dir, 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
    const mainEvents = events.filter(e => !e.parent_tool_use_id)
    const subEvents = events.filter(e => e.parent_tool_use_id)
    const mainCalls = mainEvents.filter(e => e.type === 'assistant').flatMap(e => e.message.content.filter(c => c.type === 'tool_use'))
    const subCalls = subEvents.filter(e => e.type === 'assistant').flatMap(e => e.message.content.filter(c => c.type === 'tool_use'))
    const agentCalls = mainCalls.filter(c => ['Agent', 'Task'].includes(c.name))
    const results = mainEvents.filter(e => e.type === 'user').flatMap(e => Array.isArray(e.message?.content) ? e.message.content : []).filter(c => c.type === 'tool_result')
    const agentResults = results.filter(r => agentCalls.some(a => a.id === r.tool_use_id)).map(r => textOf(r.content))
    const mainOutput = mainEvents.filter(e => e.type === 'assistant').reduce((sum, e) => sum + (e.message.usage?.output_tokens ?? 0), 0)
    const result = events.findLast(e => e.type === 'result') ?? {}
    rows.push({
      id, caseId: meta.caseId, trial: meta.trial, variant: meta.variant,
      hiddenCheck: meta.check?.ok ?? false,
      packetAssembled: Boolean(meta.packetSha256), messageBytes: meta.messageBytes,
      agentCalls: agentCalls.length, agentTypes: agentCalls.map(a => a.input?.subagent_type ?? null),
      dispatchPromptChars: agentCalls.map(a => (a.input?.prompt ?? '').length),
      workerReportHasPacketId: Boolean(meta.packetSha256) && agentResults.some(t => t.includes(meta.packetSha256)),
      workerReadMessage: subCalls.some(c => c.name === 'Read' && /message\.txt$/.test(c.input?.file_path ?? '')),
      subagentEventsVisible: subEvents.length > 0,
      mainEditedSource: mainCalls.some(c => ['Edit', 'Write'].includes(c.name) && isSource(c.input?.file_path)),
      mainToolCalls: mainCalls.length, workerToolCalls: subCalls.length,
      mainOutputTokens: mainOutput,
      turns: result.num_turns, costUsd: result.total_cost_usd, wallMs: meta.wallMs, exitCode: meta.exitCode,
      finalText: result.result ?? '',
      workerReport: agentResults.join('\n---\n'),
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
    const steps = events.filter(e => e.type === 'assistant' && !e.parent_tool_use_id).flatMap(e => e.message.content).map(c =>
      c.type === 'tool_use' ? `TOOL ${c.name} ${JSON.stringify(c.input).slice(0, 300)}` : c.type === 'text' ? `SAY ${c.text.slice(0, 600)}` : null).filter(Boolean)
    const c = cases.find(x => x.id === r.caseId)
    const meta = JSON.parse(readFileSync(join(out, 'runs', r.id, 'meta.json'), 'utf8'))
    const hide = (text) => text.replaceAll(join(out, 'work', 'runs', r.id), '<repo>').replaceAll(join(out, 'tasks', 'runs', r.id), '<task>')
      .replaceAll(join(out, 'plugins', r.variant), '<plugin>').replaceAll(out, '<eval>').replaceAll(r.id, '<run>')
      .replace(/\b(baseline|candidate)\b/gi, '<variant>')
      .replaceAll(meta.packetSha256 ?? '\0', '<packet-id>').replace(/[0-9a-f]{64}/g, '<hash>')
    const facts = { hiddenCheck: meta.check, packetAssembled: r.packetAssembled, workerReportHasPacketId: r.workerReportHasPacketId, mainEditedSource: r.mainEditedSource, agentCalls: r.agentCalls }
    writeFileSync(join(out, 'judge', 'packets', `${label}.md`), hide(
      `# ${label}\n\nCase: ${r.caseId}\n\nUser request: ${c.prompt('<task>')}\n\nDeterministic facts: ${JSON.stringify(facts)}\n\n## Criteria\n\n${c.criteria.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n\n## Main steps (dispatch prompts truncated)\n\n${steps.join('\n')}\n\n## Worker report returned to the main\n\n${r.workerReport.slice(0, 4000)}\n\n## Main final report\n\n${r.finalText}\n`))
  })
  writeFileSync(join(out, 'judge', 'mapping.json'), JSON.stringify(mapping, null, 2))
  console.table(rows.map(({ finalText, workerReport, ...r }) => r))
}
const createKey = (id) => [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0) * 7) % 1000003, 17)

const mode = process.argv[2]
if (mode === 'prepare') prepare()
else if (mode === 'smoke') {
  extractPlugins()
  await runOne({ caseId: 'review', trial: 0, variant: 'candidate', appendRules: false, prompt: 'Answer two things. First: quote the first line of any text in your context that begins with "[haechi] Workflow rules", or say none. Second: use the Agent tool once with the haechi worker agent and the prompt "Reply with the single word ready and use no tools", then tell me its subagent_type and what it replied.' }, 'smoke')
  const events = readFileSync(join(out, 'smoke', 'review-0-candidate', 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
  const agents = events.flatMap(e => e.type === 'assistant' ? e.message.content.filter(c => c.type === 'tool_use' && ['Agent', 'Task'].includes(c.name)) : [])
  console.log({ agentCalls: agents.map(a => a.input?.subagent_type), subagentEvents: events.filter(e => e.parent_tool_use_id).length, agents: events.find(e => e.subtype === 'init')?.agents, hookEvents: events.filter(e => /hook/i.test(e.subtype ?? '')).map(e => e.subtype + ':' + (e.hook_name ?? e.hook_event ?? '')), result: events.findLast(e => e.type === 'result')?.result })
}
else if (mode === 'selftest') {
  const refs = {
    implement: { 'src/discount.mjs': 'export function applyDiscount(total, percent) {\n  return total * (1 - percent / 100)\n}\n' },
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
