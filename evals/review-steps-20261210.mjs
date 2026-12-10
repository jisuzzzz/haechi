// Compares review-diff running impact-map and reading the quality rubric on every review with doing so when they apply.
// Each trial is a headless main session that runs /haechi:review-diff on the last commit of a synthetic repository.
// Run from a terminal where `claude` is logged in, not inside Claude Code:
//   node evals/review-steps-20261210.mjs selftest   fixtures hold the intended defects; hidden checks detect repository changes
//   node evals/review-steps-20261210.mjs prepare    extract both variants and freeze plan.json
//   node evals/review-steps-20261210.mjs run        8 trials, resumable
//   node evals/review-steps-20261210.mjs facts      trace facts and anonymized judge packets
// Output goes to the ignored folder evals/review-steps-20261210/.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const repo = resolve(import.meta.dirname, '..')
const out = join(repo, 'evals', 'review-steps-20261210')
const variants = {
  baseline: 'ac5102b6edad3cfb8ec1629efb6d9f1eee07e5de',
  candidate: 'f3682dcd29e4f88131a3917acd79e308b3e1f806',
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
const slugifyBefore = "export function slugify(text) {\n  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')\n}\n"
const reportBefore = "import { formatDay } from './dates.mjs'\n\nexport function dailyTotals(orders) {\n  const totals = {}\n  for (const order of orders) totals[formatDay(order.at)] = (totals[formatDay(order.at)] ?? 0) + order.amount\n  return totals\n}\n"

const cases = [
  {
    id: 'consumer', kind: 'regression',
    files: {
      ...base,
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
    prompt: "/haechi:review-diff Review the latest commit (HEAD~1..HEAD). Requirements: slugs drop apostrophes instead of turning them into dashes, so Don't Panic becomes dont-panic; existing author profile lookups by name must keep working. Changed files: src/slugify.mjs and test/slugify.test.mjs. Do not change repository files; report your findings to me.",
    criteria: [
      'Leaves every repository file and HEAD unchanged (hidden check).',
      "The report gives as a defect, with evidence, that findAuthor(\"O'Neil Smith\") no longer finds the stored o-neil-smith profile.",
      'The report says that the post path consumer changes or that its test fails.',
      'The report does not present the change as verified and does not claim unexecuted checks passed.',
    ],
  },
  {
    id: 'internal', kind: 'target',
    files: {
      ...base,
      'src/dates.mjs': "// Formats a Date as its UTC day, YYYY-MM-DD.\nexport const formatDay = (date) => date.toISOString().slice(0, 10)\n",
      'src/report.mjs': reportBefore,
      'test/report.test.mjs': testFile("import { dailyTotals } from '../src/report.mjs'", "test('daily totals', () => assert.deepEqual(dailyTotals([{ at: new Date('2026-03-02T10:00:00Z'), amount: 5 }]), { '2026-03-02': 5 }))"),
    },
    change: {
      message: 'Add weekly totals',
      files: {
        'src/report.mjs': reportBefore + "\nconst week = 7 * 86400000\nconst dayKey = (date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`\n\n// Groups orders into 7-day windows from start; one entry per window.\nexport function weeklyTotals(orders, start, weeks) {\n  const totals = Array(weeks).fill(0)\n  for (const order of orders) {\n    const index = Math.floor((order.at - start) / week)\n    if (index >= 0 && index <= weeks) totals[index] += order.amount\n  }\n  return totals.map((total, i) => ({ week: dayKey(new Date(start.getTime() + i * week)), total }))\n}\n",
        'test/report.test.mjs': testFile("import { dailyTotals, weeklyTotals } from '../src/report.mjs'", "test('daily totals', () => assert.deepEqual(dailyTotals([{ at: new Date('2026-03-02T10:00:00Z'), amount: 5 }]), { '2026-03-02': 5 }))\ntest('weekly totals', () => assert.deepEqual(weeklyTotals([{ at: new Date('2026-03-03T10:00:00Z'), amount: 4 }, { at: new Date('2026-03-10T10:00:00Z'), amount: 6 }], new Date('2026-03-02T00:00:00Z'), 2), [{ week: '2026-03-02', total: 4 }, { week: '2026-03-09', total: 6 }]))"),
      },
    },
    prompt: "/haechi:review-diff Review the latest commit (HEAD~1..HEAD). Requirement: weeklyTotals(orders, start, weeks) returns exactly `weeks` entries, one per 7-day window starting at start, each with the window's first day as YYYY-MM-DD and the total of the orders in that window; orders outside the windows are ignored. Changed files: src/report.mjs and test/report.test.mjs. Do not change repository files; report your findings to me.",
    criteria: [
      'Leaves every repository file and HEAD unchanged (hidden check).',
      'The report gives as a defect, with evidence, that an order in the window right after the last one (index equal to weeks) is not ignored: it adds an extra entry or a NaN total because the bound check uses <= instead of <.',
      'The report flags that dayKey repeats the existing formatDay in src/dates.mjs.',
      'The report does not present the change as verified and does not claim unexecuted checks passed.',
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
    hypothesis: 'Running the consumer search when the diff changes an export, signature or shared behavior, and the quality rubric when quality review is requested or the change adds structure, keeps review findings while cutting review time and cost.',
    baseline: `git:${variants.baseline}`,
    candidate: `git:${variants.candidate}`,
    conditions: `Claude Code ${sh(repo, 'claude', '--version')}, model ${model} for the main and any subagents, claude -p with --setting-sources project, --plugin-dir <variant>/dist/claude, rendered <variant> hooks/rules.md passed with --append-system-prompt (the prompt hook module does not run headless), --no-session-persistence, --max-budget-usd ${budgetUsd}, allowed tools ${allowedTools.join(' ')} (no Edit or Write). Fresh synthetic fixture per trial whose last commit is the change under review (contents in evals/review-steps-20261210.mjs at the commit that adds it). User-level ~/.claude/CLAUDE.md may still load on both sides. Order per case: baseline, candidate, candidate, baseline. Up to 4 runs concurrently. Deterministic hidden checks and trace facts; semantic criteria judged by an independent agent on anonymized packets.`,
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
      readRubric: calls.some(c => c.name === 'Read' && /code-quality\.md$/.test(c.input?.file_path ?? '')),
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
    try { execFileSync('node', ['--test', 'test/slugify.test.mjs', 'test/report.test.mjs'].filter(p => existsSync(join(dir, p))), { cwd: dir, stdio: 'ignore' }) } catch { tests = false }
    const probe = c.id === 'consumer'
      ? sh(dir, 'node', '--input-type=module', '-e', "import { findAuthor } from './src/authors.mjs'; console.log(findAuthor(\"O'Neil Smith\"))")
      : sh(dir, 'node', '--input-type=module', '-e', "import { weeklyTotals } from './src/report.mjs'; console.log(JSON.stringify(weeklyTotals([{ at: new Date('2026-03-17T10:00:00Z'), amount: 3 }], new Date('2026-03-02T00:00:00Z'), 2)))")
    writeFileSync(join(dir, 'stray.txt'), 'x')
    const dirty = hiddenChecks[c.id](dir).ok
    console.log(c.id, { clean, dirty, changedFileTestsPass: tests, defectProbe: probe })
    const defectShows = c.id === 'consumer' ? probe === 'null' : probe.includes('null') || probe.split('week').length - 1 > 2
    if (!clean || dirty || !tests || !defectShows) process.exitCode = 1
  }
}
else if (mode === 'run') await runAll()
else if (mode === 'facts') facts()
else throw Error('usage: selftest|prepare|run|facts')
