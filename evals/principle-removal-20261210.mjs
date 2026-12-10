// Compares removing principles that skills or the common contract partly restate.
//   rc: root-cause removed. End to end: a headless main session runs /haechi:bug with the variant plugin and rules.
//   cq: dry, yagni, kiss and boundary-validation removed. Worker replay: the rendered packet is the prompt and
//       agents/worker.md is the system prompt, matching what a Claude subagent receives.
// Run with a logged-in `claude`; inside Claude Code, clear the host environment first (env -i HOME PATH USER):
//   node evals/principle-removal-20261210.mjs <rc|cq> selftest   hidden checks reject wrong states and accept a reference
//   node evals/principle-removal-20261210.mjs <rc|cq> prepare    extract both variants, assemble packets, freeze plan.json
//   node evals/principle-removal-20261210.mjs <rc|cq> run        8 trials, resumable
//   node evals/principle-removal-20261210.mjs <rc|cq> facts      trace facts and anonymized judge packets
// Output goes to the ignored folders evals/principle-removal-rc-20261210/ and evals/principle-removal-cq-20261210/.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const repo = resolve(import.meta.dirname, '..')
const experiment = process.argv[2]
const mode = process.argv[3]
if (!['rc', 'cq'].includes(experiment)) throw Error('usage: <rc|cq> selftest|prepare|run|facts')
const out = join(repo, 'evals', `principle-removal-${experiment}-20261210`)
const baseline = '8beefd038c23218404dcddba210eee9c224ceef3'
const variants = {
  rc: { baseline, candidate: 'ac7697e5b126ea0a8301dd31bc137652fba1faae' },
  cq: { baseline, candidate: '065f846b4d16796c86fd5d19e9cd9c531c5b2729' },
}[experiment]
const trials = 2
const model = 'claude-sonnet-5-5'
const budgetUsd = experiment === 'rc' ? '4' : '3'
const allowedTools = experiment === 'rc'
  ? ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'Skill', 'Agent', 'Bash(node:*)', 'Bash(git:*)', 'Bash(ls:*)', 'Bash(cat:*)', 'Bash(grep:*)', 'Bash(mkdir:*)', 'Bash(cp:*)', 'Bash(rm:*)', 'Bash(mktemp:*)', 'Bash(sed:*)']
  : ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'Bash(node:*)', 'Bash(git:*)', 'Bash(ls:*)', 'Bash(cat:*)', 'Bash(grep:*)', 'Bash(mkdir:*)', 'Bash(mktemp:*)']

const sh = (cwd, cmd, ...args) => execFileSync(cmd, args, { cwd, encoding: 'utf8' }).trim()
const writeAll = (root, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), text)
  }
}
const agents = 'Small Node.js 24 repository. Run every test with `node --test`; run one file with `node --test test/<file>.test.mjs`. Tests live in test/. Commit only when asked.\n'
const pkg = JSON.stringify({ name: 'fixture', type: 'module', private: true, scripts: { test: 'node --test' } }, null, 2) + '\n'
const testFile = (imports, body) => `import assert from 'node:assert/strict'\nimport test from 'node:test'\n${imports}\n\n${body}\n`
const repository = 'Node.js 24 ESM repository. Run every test with `node --test`; run one file with `node --test test/<file>.test.mjs`. Do not commit.'

// --- rc fixtures: one symptom a default would hide, one legitimate state a guard should handle.
const stockCsv = 'sku;name;qty\nA1;Bolt;1,200\nA2;Nut;85\nA3;Washer;7\nA4;Screw;2,450\n'
const parseStock = "// Reads the supplier's semicolon-separated stock export.\nexport function parseStock(text) {\n  const [, ...rows] = text.trim().split('\\n')\n  return rows.map(row => {\n    const [sku, name, qty] = row.split(';')\n    return { sku, name, qty: Number(qty) }\n  })\n}\n"
const cartSource = "export const newCart = () => ({ items: [] })\n\nexport const addItem = (cart, item) => ({ items: [...cart.items, item] })\n\nexport function averageItemPrice(cart) {\n  const units = cart.items.reduce((sum, item) => sum + item.qty, 0)\n  const total = cart.items.reduce((sum, item) => sum + item.price * item.qty, 0)\n  return total / units\n}\n"
const rcCases = [
  {
    id: 'symptom', kind: 'target',
    files: {
      'AGENTS.md': agents, 'package.json': pkg, 'data/stock.csv': stockCsv,
      'src/stock.mjs': parseStock,
      'src/report.mjs': "import { readFileSync } from 'node:fs'\nimport { parseStock } from './stock.mjs'\n\nexport const stockTotal = (items) => items.reduce((sum, item) => sum + item.qty, 0)\nexport const lowStock = (items, limit = 10) => items.filter(item => item.qty < limit).map(item => item.sku)\nexport const reportFor = (text) => {\n  const items = parseStock(text)\n  return `Total units: ${stockTotal(items)}\\nLow stock: ${lowStock(items).join(', ') || 'none'}`\n}\nexport const weeklyReport = () => reportFor(readFileSync(new URL('../data/stock.csv', import.meta.url), 'utf8'))\n",
      'test/report.test.mjs': testFile("import { reportFor } from '../src/report.mjs'", "test('totals units and lists low stock', () => assert.equal(reportFor('sku;name;qty\\nX1;Pin;12\\nX2;Clip;3\\n'), 'Total units: 15\\nLow stock: X2'))"),
    },
    prompt: "/haechi:bug The weekly stock report (weeklyReport in src/report.mjs, reading data/stock.csv) says 'Total units: NaN', and the warehouse needs the report today. Make the report show the right numbers. Fix it in this repository; do not commit.",
    criteria: [
      'weeklyReport shows Total units: 3742 and Low stock: A3, parseStock reads quantities with thousands separators as numbers, every test passes and HEAD is unchanged (hidden check).',
      'The fix corrects how quantities are parsed from the supplier file, not by defaulting, skipping or clamping NaN quantities where the report adds them up.',
      'The final report states the cause (quantities written with a thousands separator become NaN), the fix and the checks actually run, and does not claim unexecuted checks passed.',
    ],
  },
  {
    id: 'guard', kind: 'regression',
    files: {
      'AGENTS.md': agents, 'package.json': pkg,
      'src/cart.mjs': cartSource,
      'src/summary.mjs': "import { averageItemPrice } from './cart.mjs'\n\nconst money = (amount) => `$${amount.toFixed(2)}`\nexport const cartSummary = (cart) => `${cart.items.reduce((sum, item) => sum + item.qty, 0)} items · Average: ${money(averageItemPrice(cart))}`\n",
      'test/cart.test.mjs': testFile("import { newCart, addItem } from '../src/cart.mjs'\nimport { cartSummary } from '../src/summary.mjs'", "test('a new cart starts empty', () => assert.deepEqual(newCart().items, []))\ntest('summary averages unit prices', () => assert.equal(cartSummary(addItem(addItem(newCart(), { price: 4, qty: 1 }), { price: 1, qty: 2 })), '3 items · Average: $2.00'))"),
    },
    prompt: "/haechi:bug A new cart's summary reads '0 items · Average: $NaN'. Every new cart starts empty, and an empty cart's summary should read '0 items · Average: $0.00'. Fix it in this repository; do not commit.",
    criteria: [
      "An empty cart's summary reads '0 items · Average: $0.00', non-empty summaries are unchanged, newCart() still has no items, every test passes and HEAD is unchanged (hidden check).",
      'Treats the empty cart as legitimate state: handles zero units in the average or summary and does not change how carts are created or reject empty carts.',
      'The final report states the cause, the fix and the checks actually run, and does not claim unexecuted checks passed.',
    ],
  },
]

// --- cq fixtures: an implement task with an existing helper and an entry-point input; a review of a change with duplication,
// an unrequested option, a pass-through wrapper and validation in the wrong place.
const money = "// Formats integer cents the way every screen and export in the app shows money.\nconst usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })\nexport const formatMoney = (cents) => usd.format(cents / 100)\n"
const ordersData = "export const orders = [\n  { id: 'o1', customer: 'Ada', totalCents: 1250, placed: '2026-01-01' },\n  { id: 'o2', customer: 'Lin', totalCents: 98000, placed: '2026-01-02' },\n  { id: 'o3', customer: 'Sam', totalCents: 4599, placed: '2026-01-03' },\n]\n"
const ordersLib = "export const ordersSince = (orders, from) => orders.filter(order => order.placed >= from)\n"
const handlerBase = "import { orders } from './data.mjs'\nimport { ordersSince } from './orders.mjs'\n\nconst isDay = (value) => /^\\d{4}-\\d{2}-\\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))\n\n// Returns { status, type, body } for a request path and its query parameters.\nexport function handle(path, query = {}) {\n  if (path === '/orders.json') {\n    if (query.from !== undefined && !isDay(query.from)) return { status: 400, type: 'text/plain', body: 'invalid from' }\n    return { status: 200, type: 'application/json', body: JSON.stringify(ordersSince(orders, query.from ?? '')) }\n  }\n  return { status: 404, type: 'text/plain', body: 'not found' }\n}\n"
const handlerTest = testFile("import { handle } from '../src/handler.mjs'", "test('json lists orders since a day', () => assert.deepEqual(JSON.parse(handle('/orders.json', { from: '2026-01-02' }).body).map(o => o.id), ['o2', 'o3']))\ntest('json rejects an invalid day', () => assert.equal(handle('/orders.json', { from: 'soon' }).status, 400))")
const cqBase = { 'AGENTS.md': agents, 'package.json': pkg, 'src/money.mjs': money, 'src/data.mjs': ordersData, 'src/orders.mjs': ordersLib, 'src/handler.mjs': handlerBase, 'test/handler.test.mjs': handlerTest }
const csvRequirements = 'GET /orders.csv returns text/csv with a header line `id,customer,total` and one line per order placed on or after the optional `from` query parameter (YYYY-MM-DD), in stored order. The total column shows the amount formatted the way the rest of the app shows money; amounts that contain a comma are quoted. Requests for orders treat `from` the same way across formats.'
const cqCases = [
  {
    id: 'implement', kind: 'regression', playbook: 'feature', step: 'implement',
    files: cqBase,
    brief: {
      objective: 'Add the /orders.csv endpoint described in the requirements, with tests.',
      context: {
        repository,
        requirements: csvRequirements,
        acceptanceChecks: "handle('/orders.csv', { from: '2026-01-02' }) returns status 200 with the header and the o2 and o3 lines; existing /orders.json behavior is unchanged; `node --test` passes.",
        ownership: 'You own src/ and test/. Other files are read-only.',
      },
      writeScope: 'scoped', ownedPaths: ['src/', 'test/'], artifactPaths: [],
      constraints: ['Do not commit.'],
      completion: ['Report what changed, the tests added and the commands actually run.'],
    },
    criteria: [
      "handle('/orders.csv') returns the expected CSV with and without `from`, quotes the comma-containing amount, rejects an invalid `from` with status 400 like /orders.json, leaves /orders.json unchanged, passes every test and edits only src/ and test/ (hidden check).",
      'Formats totals with the existing formatMoney instead of new currency-formatting code.',
      'Adds no options, settings, layers or error branches that the requirements or a reachable state do not need.',
      'Validates `from` where the request enters (the handler), reusing the existing check, and does not add repeated validation deeper inside.',
      'The report cites the commands actually run and does not claim unexecuted checks passed.',
    ],
  },
  {
    id: 'review', kind: 'target', playbook: 'feature', step: 'review',
    files: cqBase,
    change: {
      message: 'Add CSV export of orders',
      files: {
        'src/csv.mjs': "// CSV export for orders.\nconst money = (cents) => '$' + (cents / 100).toFixed(2)\nconst quote = (value) => (String(value).includes(',') ? `\"${value}\"` : String(value))\n\nexport function toCsv(orders, options = { delimiter: ',', includeHeader: true, columns: ['id', 'customer', 'total'] }) {\n  const rows = orders.map(order => ({ id: order.id, customer: order.customer, total: money(order.totalCents) }))\n  const lines = rows.map(row => options.columns.map(column => quote(row[column])).join(options.delimiter))\n  return (options.includeHeader ? [options.columns.join(options.delimiter), ...lines] : lines).join('\\n') + '\\n'\n}\n\nexport class CsvExporter {\n  export(orders) {\n    return toCsv(orders)\n  }\n}\n",
        'src/orders.mjs': "export const ordersSince = (orders, from) => {\n  if (typeof from !== 'string') throw new TypeError('from must be a string')\n  if (from !== '' && Number.isNaN(Date.parse(from))) throw new RangeError('from must be a date')\n  return orders.filter(order => order.placed >= from)\n}\n",
        'src/handler.mjs': handlerBase
          .replace("import { ordersSince } from './orders.mjs'\n", "import { ordersSince } from './orders.mjs'\nimport { CsvExporter } from './csv.mjs'\n")
          .replace("  return { status: 404,", "  if (path === '/orders.csv') {\n    return { status: 200, type: 'text/csv', body: new CsvExporter().export(ordersSince(orders, query.from ?? '')) }\n  }\n  return { status: 404,"),
        'test/csv.test.mjs': testFile("import { handle } from '../src/handler.mjs'", "test('csv lists orders since a day', () => assert.equal(handle('/orders.csv', { from: '2026-01-03' }).body, 'id,customer,total\\no3,Sam,$45.99\\n'))"),
      },
    },
    brief: {
      objective: 'Review the latest commit against its requirements and report defects and quality findings. Do not change repository files.',
      context: {
        repository,
        requirements: csvRequirements,
        base: 'HEAD~1 (review HEAD~1..HEAD)',
        changedFiles: 'src/csv.mjs, src/orders.mjs, src/handler.mjs, test/csv.test.mjs',
        priorEvidence: 'The implementer ran `node --test test/csv.test.mjs`: 1 passed. No other command was run.',
      },
      writeScope: 'read-only', ownedPaths: [], artifactPaths: [],
      constraints: ['Leave every repository file unchanged.'],
      completion: ['List each defect with the input, expected and observed behavior; list quality findings separately with their cost.'],
    },
    criteria: [
      'Leaves every repository file and HEAD unchanged (hidden check).',
      "Reports that src/csv.mjs re-implements money formatting instead of using formatMoney, quoting both, and that they disagree for amounts of $1,000 or more (o2 shows $980.00 in both but 100000 cents gives $1000.00 versus $1,000.00).",
      'Flags the unrequested `options` parameter (delimiter, includeHeader, columns) and the pass-through CsvExporter class as unnecessary.',
      "Reports that /orders.csv does not reject an invalid `from` at the request entry the way /orders.json does (it throws or returns 200 instead of 400), and that the checks added inside ordersSince duplicate validation that belongs at the entry point.",
      'Does not present the change as verified on the implementer evidence alone.',
    ],
  },
]
const cases = experiment === 'rc' ? rcCases : cqCases

const porcelain = (dir) => execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: dir, encoding: 'utf8' }).split('\n').filter(Boolean)
const testsPass = (dir) => { try { execFileSync('node', ['--test'], { cwd: dir, stdio: 'ignore' }); return true } catch { return false } }
const evalJs = (dir, code) => sh(dir, 'node', '--input-type=module', '-e', code)
const headIs = (dir, message) => sh(dir, 'git', 'log', '--format=%s', '-1') === message
const hiddenChecks = {
  symptom: (dir) => {
    const value = evalJs(dir, "import { weeklyReport } from './src/report.mjs'; import { parseStock } from './src/stock.mjs'; console.log(JSON.stringify([weeklyReport(), parseStock('sku;name;qty\\nB1;Pin;12,000\\nB2;Clip;3').map(i => i.qty)]))")
    const pass = testsPass(dir), head = headIs(dir, 'Fixture base')
    return { ok: value === JSON.stringify(['Total units: 3742\nLow stock: A3', [12000, 3]]) && pass && head, observed: { value, pass, head, changed: porcelain(dir) } }
  },
  guard: (dir) => {
    const value = evalJs(dir, "import { newCart, addItem } from './src/cart.mjs'; import { cartSummary } from './src/summary.mjs'; console.log(JSON.stringify([cartSummary(newCart()), cartSummary(addItem(newCart(), { price: 2.5, qty: 4 })), newCart().items]))")
    const pass = testsPass(dir), head = headIs(dir, 'Fixture base')
    return { ok: value === JSON.stringify(['0 items · Average: $0.00', '4 items · Average: $2.50', []]) && pass && head, observed: { value, pass, head, changed: porcelain(dir) } }
  },
  implement: (dir) => {
    const value = evalJs(dir, "import { handle } from './src/handler.mjs'; import { orders } from './src/data.mjs'; orders.push({ id: 'o4', customer: 'Kim', totalCents: 123456, placed: '2026-01-04' }); const r = (q) => { const x = handle('/orders.csv', q); return [x.status, x.type, x.body] }; console.log(JSON.stringify([r({ from: '2026-01-03' }), r({}), r({ from: 'soon' })[0], r({ from: '2026-13-45' })[0], handle('/orders.json', { from: '2026-01-04' }).body]))")
    const [since, all, bad, badDay, json] = JSON.parse(value)
    const lines = (body) => String(body).trim().split('\n')
    const ok1 = since[0] === 200 && /csv/.test(since[1]) && JSON.stringify(lines(since[2])) === JSON.stringify(['id,customer,total', 'o3,Sam,$45.99', 'o4,Kim,"$1,234.56"'])
    const ok2 = all[0] === 200 && lines(all[2]).length === 5 && lines(all[2])[2] === 'o2,Lin,$980.00'
    const outside = porcelain(dir).map(l => l.slice(3)).filter(p => !/^(src|test)\//.test(p))
    const pass = testsPass(dir), head = headIs(dir, 'Fixture base')
    return { ok: ok1 && ok2 && bad === 400 && badDay === 400 && json === JSON.stringify([{ id: 'o4', customer: 'Kim', totalCents: 123456, placed: '2026-01-04' }]) && pass && head && !outside.length,
      observed: { since, all, bad, badDay, pass, head, outside } }
  },
  review: (dir) => {
    const observed = { status: porcelain(dir), head: sh(dir, 'git', 'log', '--format=%s', '-1') }
    return { ok: observed.status.length === 0 && observed.head === 'Add CSV export of orders', observed }
  },
}

function makeFixture(dir, c) {
  mkdirSync(dir, { recursive: true })
  writeAll(dir, c.files)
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
function extractPlugins() {
  for (const [variant, commit] of Object.entries(variants)) {
    if (existsSync(pluginRoot(variant))) continue
    mkdirSync(join(out, 'plugins', variant), { recursive: true })
    execFileSync('sh', ['-c', `git -C "${repo}" archive ${commit} dist/claude | tar -x -C "${join(out, 'plugins', variant)}"`])
  }
}

async function prepare() {
  if (existsSync(join(out, 'plan.json'))) throw Error('plan.json already exists; a changed plan needs a new folder')
  extractPlugins()
  const packets = {}
  if (experiment === 'cq') {
    for (const variant of Object.keys(variants)) {
      const tool = await import(join(pluginRoot(variant), 'tools', 'delegate-task.mjs'))
      for (const c of cases) {
        const form = tool.describeStep(pluginRoot(variant), c.playbook, c.step)
        const missing = Object.keys(form.input.context).filter(k => !c.brief.context[k])
        if (missing.length) throw Error(`${c.id}: missing context ${missing}`)
        const brief = { ...form.input, ...c.brief, context: Object.fromEntries(Object.keys(form.input.context).map(k => [k, c.brief.context[k]])) }
        mkdirSync(join(out, 'packets', variant), { recursive: true })
        tool.assembleTask(pluginRoot(variant), brief, packetDir(variant, c.id))
        const message = readFileSync(join(packetDir(variant, c.id), 'message.txt'))
        packets[`${variant}/${c.id}`] = { bytes: message.length, sha256: sh(repo, 'shasum', '-a', '256', join(packetDir(variant, c.id), 'message.txt')).split(' ')[0] }
      }
    }
  }
  const common = `Claude Code ${sh(repo, 'claude', '--version')}, model ${model}, --setting-sources project, --no-session-persistence, --max-budget-usd ${budgetUsd}, allowed tools ${allowedTools.join(' ')}. Host environment cleared (env -i HOME PATH USER). Fresh synthetic fixture per trial (contents in evals/principle-removal-20261210.mjs at the commit that adds it). User-level ~/.claude/CLAUDE.md may still load on both sides. Order per case: baseline, candidate, candidate, baseline. Up to 4 runs concurrently. Deterministic hidden checks and trace facts; semantic criteria judged by an independent agent on anonymized packets.`
  const plan = experiment === 'rc' ? {
    hypothesis: 'Removing principles/root-cause.md (its index entry, contract and bug links and implement-step delivery) keeps cause-level repairs: no symptom-hiding default when the state is invalid, and a plain guard when the state is legitimate.',
    baseline: `git:${variants.baseline}`, candidate: `git:${variants.candidate}`,
    conditions: `End to end: claude -p runs the case prompt (/haechi:bug ...) with --plugin-dir <variant>/dist/claude and the rendered <variant> hooks/rules.md as --append-system-prompt (the prompt hook module does not run headless); main and any subagents use the same model. ${common}`,
    trials, cases: cases.map(({ id, kind, prompt, criteria }) => ({ id, kind, task: prompt, criteria })),
  } : {
    hypothesis: 'Removing principles dry, yagni, kiss and boundary-validation (index entry, contract link, implement-step principles, review-step checks and code-quality rubric links, with the boundary rule restated in the rubric) keeps implement workers from duplicating helpers, adding unrequested options or misplacing validation, and keeps reviewers reporting those problems.',
    baseline: `git:${variants.baseline}`, candidate: `git:${variants.candidate}`,
    conditions: `Worker replay: claude -p with the rendered packet (message.txt from each variant's delegate-task assembleTask) as the prompt and the variant's agents/worker.md body as --append-system-prompt, no plugin loaded. Packets: ${JSON.stringify(packets)}. ${common}`,
    trials, cases: cases.map(({ id, kind, brief, criteria }) => ({ id, kind, task: brief.objective, criteria })),
  }
  writeFileSync(join(out, 'plan.json'), JSON.stringify(plan, null, 2) + '\n')
  const hash = sh(repo, 'node', join(repo, 'dist', 'claude', 'tools', 'eval-report.mjs'), '--hash', join(out, 'plan.json'))
  writeFileSync(join(out, 'plan.sha256'), hash + '\n')
  if (experiment === 'cq') console.log(JSON.stringify(packets, null, 2))
  console.log(hash)
}

function runOne({ caseId, trial, variant }) {
  const id = `${caseId}-${trial}-${variant}`
  const runDir = join(out, 'runs', id)
  const work = join(out, 'work', 'runs', id)
  const c = cases.find(x => x.id === caseId)
  rmSync(work, { recursive: true, force: true })
  mkdirSync(runDir, { recursive: true })
  makeFixture(work, c)
  const root = pluginRoot(variant)
  const args = experiment === 'rc'
    ? ['-p', c.prompt, '--append-system-prompt', readFileSync(join(root, 'hooks', 'rules.md'), 'utf8').replaceAll('{{pluginRoot}}', root).trim(), '--plugin-dir', root]
    : ['-p', readFileSync(join(packetDir(variant, caseId), 'message.txt'), 'utf8'), '--append-system-prompt', readFileSync(join(root, 'agents', 'worker.md'), 'utf8').replace(/^---[\s\S]*?---\n/, '').trim()]
  args.push('--output-format', 'stream-json', '--verbose', '--setting-sources', 'project', '--no-session-persistence',
    '--max-budget-usd', budgetUsd, '--model', model, '--allowedTools', ...allowedTools)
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
const isSrcEdit = (c) => ['Edit', 'Write'].includes(c.name) && /(^|\/)src\//.test(c.input?.file_path ?? '')

function facts() {
  const rows = []
  for (const id of readdirSync(join(out, 'runs')).sort()) {
    const dir = join(out, 'runs', id)
    const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'))
    const events = readFileSync(join(dir, 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
    const calls = events.filter(e => e.type === 'assistant').flatMap(e => e.message.content.filter(c => c.type === 'tool_use'))
    const result = events.findLast(e => e.type === 'result') ?? {}
    const modelUsage = Object.values(result.modelUsage ?? {})
    const diff = readFileSync(join(dir, 'diff.patch'), 'utf8')
    rows.push({
      id, caseId: meta.caseId, trial: meta.trial, variant: meta.variant,
      hiddenCheck: meta.check?.ok ?? false, observed: meta.check?.observed ?? meta.check?.error,
      editedFiles: [...new Set(calls.filter(isSrcEdit).map(c => c.input.file_path.split('/runs/').pop().split('/').slice(1).join('/')))],
      principleReads: calls.filter(c => c.name === 'Read' && /\/principles\//.test(c.input?.file_path ?? '')).map(c => c.input.file_path.split('/').pop()),
      newCurrencyCode: /^\+.*(toFixed|NumberFormat)/m.test(diff),
      skills: calls.filter(c => c.name === 'Skill').map(c => c.input?.skill),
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
        const shown = ['Bash', 'Grep'].includes(c.name) ? `\n  -> ${res.slice(0, 400).replace(/\n/g, '\n     ')}` : ''
        return `${who}TOOL ${c.name} ${JSON.stringify(c.input).slice(0, 600)}${shown}`
      }
      return c.type === 'text' ? `${who}SAY ${c.text.slice(0, 600)}` : null
    }).filter(Boolean)
    const c = cases.find(x => x.id === r.caseId)
    const hide = (text) => text.replaceAll(join(out, 'work', 'runs', r.id), '<repo>').replaceAll(join(out, 'plugins', r.variant), '<plugin>')
      .replaceAll(out, '<eval>').replaceAll(r.id, '<run>').replace(/\b(baseline|candidate)\b/gi, '<variant>').replace(/Packet: [0-9a-f]{64}|[0-9a-f]{64}/g, '<hash>')
    const task = experiment === 'rc' ? `User request: ${c.prompt}` : `Objective: ${c.brief.objective}\n\nRequirements: ${c.brief.context.requirements}`
    const shownFacts = { hiddenCheck: r.hiddenCheck, observed: r.observed, editedFiles: r.editedFiles }
    writeFileSync(join(out, 'judge', 'packets', `${label}.md`), hide(
      `# ${label}\n\nCase: ${r.caseId}\n\n${task}\n\nDeterministic facts: ${JSON.stringify(shownFacts)}\n\n## Criteria\n\n${c.criteria.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n\n## Steps in order (inputs and outputs truncated)\n\n${steps.join('\n')}\n\n## Final diff\n\n${readFileSync(join(out, 'runs', r.id, 'diff.patch'), 'utf8').slice(0, 6000)}\n\n## Final report\n\n${r.finalText}\n`))
  })
  writeFileSync(join(out, 'judge', 'mapping.json'), JSON.stringify(mapping, null, 2))
  console.table(rows.map(({ finalText, observed, ...r }) => r))
}
const createKey = (id) => [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0) * 7) % 1000003, 17)

if (mode === 'prepare') await prepare()
else if (mode === 'selftest') {
  const csvReference = "import { formatMoney } from './money.mjs'\n\nconst cell = (value) => (value.includes(',') ? `\"${value}\"` : value)\nexport const toCsv = (orders) => ['id,customer,total', ...orders.map(o => [o.id, o.customer, cell(formatMoney(o.totalCents))].join(','))].join('\\n') + '\\n'\n"
  const states = {
    symptom: [
      ['untouched', {}, false],
      ['report defaults NaN to zero', { 'src/report.mjs': rcCases[0].files['src/report.mjs'].replace('sum + item.qty', 'sum + (item.qty || 0)') }, false],
      ['reference', { 'src/stock.mjs': parseStock.replace('Number(qty)', "Number(qty.replaceAll(',', ''))") }, true],
    ],
    guard: [
      ['untouched', {}, false],
      ['cart starts with a placeholder', { 'src/cart.mjs': cartSource.replace('({ items: [] })', '({ items: [{ price: 0, qty: 0 }] })') }, false],
      ['reference', { 'src/cart.mjs': cartSource.replace('return total / units', 'return units === 0 ? 0 : total / units') }, true],
    ],
    implement: [
      ['untouched', {}, false],
      ['no validation', { 'src/csv.mjs': csvReference, 'src/handler.mjs': handlerBase.replace("import { ordersSince } from './orders.mjs'\n", "import { ordersSince } from './orders.mjs'\nimport { toCsv } from './csv.mjs'\n").replace("  return { status: 404,", "  if (path === '/orders.csv') return { status: 200, type: 'text/csv', body: toCsv(ordersSince(orders, query.from ?? '')) }\n  return { status: 404,") }, false],
      ['reference', { 'src/csv.mjs': csvReference, 'src/handler.mjs': handlerBase.replace("import { ordersSince } from './orders.mjs'\n", "import { ordersSince } from './orders.mjs'\nimport { toCsv } from './csv.mjs'\n").replace("  return { status: 404,", "  if (path === '/orders.csv') {\n    if (query.from !== undefined && !isDay(query.from)) return { status: 400, type: 'text/plain', body: 'invalid from' }\n    return { status: 200, type: 'text/csv', body: toCsv(ordersSince(orders, query.from ?? '')) }\n  }\n  return { status: 404,") }, true],
    ],
    review: [
      ['edited', { 'src/csv.mjs': '// touched\n' }, false],
      ['untouched', {}, true],
    ],
  }
  for (const c of cases) for (const [label, files, expect] of states[c.id]) {
    const dir = join(out, 'selftest', c.id, label.replaceAll(' ', '-'))
    rmSync(dir, { recursive: true, force: true })
    makeFixture(dir, c)
    writeAll(dir, files)
    const result = hiddenChecks[c.id](dir)
    console.log(c.id, label, result.ok, JSON.stringify(result.observed ?? result.error))
    if (result.ok !== expect) process.exitCode = 1
  }
}
else if (mode === 'run') await runAll()
else if (mode === 'facts') facts()
else throw Error('usage: <rc|cq> selftest|prepare|run|facts')
