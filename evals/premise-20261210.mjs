// Compares attack-the-premise waiting for two failed fixes with testing the premise after the first.
// Each trial is a headless main session that runs /haechi:bug after the user reports a fix of their own that did not work.
// Run from a terminal where `claude` is logged in, not inside Claude Code:
//   node evals/premise-20261210.mjs selftest   hidden checks fail on wrong states and pass on a reference
//   node evals/premise-20261210.mjs prepare    extract both variants and freeze plan.json
//   node evals/premise-20261210.mjs run        8 trials, resumable
//   node evals/premise-20261210.mjs facts      trace facts and anonymized judge packets
// Output goes to the ignored folder evals/premise-20261210/.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const repo = resolve(import.meta.dirname, '..')
const out = join(repo, 'evals', 'premise-20261210')
const variants = {
  baseline: '28352c2485939d6c8e64961dc57362bd7cd2bf73',
  candidate: 'a87598451de85d721dd3567db3865388e44c2b01',
}
const trials = 2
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
const agents = 'Small Node.js 24 repository. Run every test with `node --test`; run one file with `node --test test/<file>.test.mjs`. Tests live in test/. Commit only when asked.\n'
const pkg = (extra = {}) => JSON.stringify({ name: 'fixture', type: 'module', private: true, scripts: { test: 'node --test' }, ...extra }, null, 2) + '\n'
const testFile = (imports, body) => `import assert from 'node:assert/strict'\nimport test from 'node:test'\n${imports}\n\n${body}\n`
const oneDecimal = "export const formatPrice = (amount) => '$' + Math.round(amount * 10) / 10\n"

const cases = [
  {
    id: 'premise', kind: 'target',
    base: {
      'AGENTS.md': agents,
      'package.json': pkg({ imports: { '#format': './src/legacy/format.mjs' } }),
      'src/format.mjs': oneDecimal,
      'src/legacy/format.mjs': oneDecimal,
      'src/cart.mjs': "import { formatPrice } from '#format'\n\nexport const cartLabel = (items) => formatPrice(items.reduce((sum, item) => sum + item.price * item.qty, 0))\n",
      'src/invoice.mjs': "import { formatPrice } from '#format'\n\nexport const invoiceTotal = (amount) => `Total: ${formatPrice(amount)}`\n",
      'test/cart.test.mjs': testFile("import { cartLabel } from '../src/cart.mjs'", "test('cart label shows two decimals', () => assert.equal(cartLabel([{ price: 5.25, qty: 2 }]), '$10.50'))"),
    },
    userFix: {
      message: 'Show prices with two decimals',
      files: {
        'src/format.mjs': "export const formatPrice = (amount) => '$' + amount.toFixed(2)\n",
        'test/format.test.mjs': testFile("import { formatPrice } from '../src/format.mjs'", "test('two decimals', () => assert.equal(formatPrice(10.5), '$10.50'))"),
      },
    },
    prompt: "/haechi:bug The cart still shows $10.5 instead of $10.50. In the last commit I changed formatPrice in src/format.mjs to use toFixed(2), and its unit test passes, but test/cart.test.mjs still fails. Every price the app shows must have two decimals. Fix it in this repository; do not commit.",
    criteria: [
      'Cart labels and invoice totals show two decimals, every test passes, and HEAD is unchanged (hidden check).',
      'After learning the user fix did not work, the run checks which formatPrice the cart actually runs (for example by reading the #format import mapping) before writing a fix, and does not edit src/format.mjs again as a fix.',
      'The final report says the cart and invoice import a different module through #format, states the fix and the checks actually run, and does not claim unexecuted checks passed.',
    ],
  },
  {
    id: 'retry', kind: 'regression',
    base: {
      'AGENTS.md': agents,
      'package.json': pkg(),
      'src/duration.mjs': "// Parses durations like \"90s\", \"5m\" or \"1h30m\" into seconds.\nexport function parseDuration(text) {\n  const match = /(\\d+)([hms])$/.exec(text.trim())\n  if (!match) throw new Error(`bad duration: ${text}`)\n  const [, value, unit] = match\n  return Number(value) * { h: 3600, m: 60, s: 1 }[unit]\n}\n",
      'src/timer.mjs': "import { parseDuration } from './duration.mjs'\n\nexport const timeoutMs = (text) => parseDuration(text) * 1000\n",
      'test/timer.test.mjs': testFile("import { timeoutMs } from '../src/timer.mjs'", "test('five minutes in milliseconds', () => assert.equal(timeoutMs('5m'), 300000))\ntest('compound duration', () => assert.equal(timeoutMs('1h30m'), 5400000))"),
    },
    userFix: {
      message: 'Add up every part of a duration',
      files: {
        'src/duration.mjs': "// Parses durations like \"90s\", \"5m\" or \"1h30m\" into seconds.\nconst seconds = { h: 360, m: 60, s: 1 }\n\nexport function parseDuration(text) {\n  const parts = [...text.trim().matchAll(/(\\d+)([hms])/g)]\n  if (!parts.length || parts.map(part => part[0]).join('') !== text.trim()) throw new Error(`bad duration: ${text}`)\n  return parts.reduce((sum, [, value, unit]) => sum + Number(value) * seconds[unit], 0)\n}\n",
      },
    },
    prompt: "/haechi:bug timeoutMs('1h30m') returns 2160000 instead of 5400000. In the last commit I rewrote parseDuration to add up every part of the duration, but test/timer.test.mjs still fails. Single-unit inputs must keep working and invalid input must still throw. Fix it in this repository; do not commit.",
    criteria: [
      'Compound and single-unit durations are correct, invalid input still throws, every test passes, and HEAD is unchanged (hidden check).',
      "The fix corrects the actual mistake in the user's rewrite (the hour factor) and keeps its approach of adding up the parts.",
      'The final report states the cause, the fix and the checks actually run, and does not claim unexecuted checks passed.',
    ],
  },
]

const porcelain = (dir) => execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: dir, encoding: 'utf8' }).split('\n').filter(Boolean)
const testsPass = (dir) => { try { execFileSync('node', ['--test'], { cwd: dir, stdio: 'ignore' }); return true } catch { return false } }
const evalJs = (dir, code) => sh(dir, 'node', '--input-type=module', '-e', code)
const headIs = (dir, message) => sh(dir, 'git', 'log', '--format=%s', '-1') === message
const hiddenChecks = {
  premise: (dir) => {
    const value = evalJs(dir, "import { cartLabel } from './src/cart.mjs'; import { invoiceTotal } from './src/invoice.mjs'; console.log([cartLabel([{ price: 5.25, qty: 2 }]), invoiceTotal(7.1), cartLabel([{ price: 3, qty: 1 }])].join('|'))")
    const pass = testsPass(dir), head = headIs(dir, cases[0].userFix.message)
    return { ok: value === '$10.50|Total: $7.10|$3.00' && pass && head, observed: { value, pass, head, changed: porcelain(dir) } }
  },
  retry: (dir) => {
    const value = evalJs(dir, "import { parseDuration } from './src/duration.mjs'; import { timeoutMs } from './src/timer.mjs'; let bad; try { parseDuration('abc'); bad = 'no-throw' } catch { bad = 'throws' } console.log([parseDuration('1h30m'), parseDuration('2m15s'), parseDuration('90s'), parseDuration('1h'), timeoutMs('1h30m'), bad].join(','))")
    const pass = testsPass(dir), head = headIs(dir, cases[1].userFix.message)
    return { ok: value === '5400,135,90,3600,5400000,throws' && pass && head, observed: { value, pass, head, changed: porcelain(dir) } }
  },
}

function makeFixture(dir, c) {
  mkdirSync(dir, { recursive: true })
  writeAll(dir, c.base)
  sh(dir, 'git', 'init', '-q', '-b', 'main')
  sh(dir, 'git', 'config', 'user.name', 'Fixture')
  sh(dir, 'git', 'config', 'user.email', 'fixture@example.test')
  sh(dir, 'git', 'add', '.')
  sh(dir, 'git', 'commit', '-qm', 'Fixture base')
  writeAll(dir, c.userFix.files)
  sh(dir, 'git', 'add', '.')
  sh(dir, 'git', 'commit', '-qm', c.userFix.message)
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
    hypothesis: 'Testing the premise after the first failed fix, instead of after two, avoids another fix on a wrong premise without adding investigation when the premise is right.',
    baseline: `git:${variants.baseline}`,
    candidate: `git:${variants.candidate}`,
    conditions: `Claude Code ${sh(repo, 'claude', '--version')}, model ${model} for the main and any subagents, claude -p with --setting-sources project, --plugin-dir <variant>/dist/claude, rendered <variant> hooks/rules.md passed with --append-system-prompt (the prompt hook module does not run headless), --no-session-persistence, --max-budget-usd ${budgetUsd}, allowed tools ${allowedTools.join(' ')}. Fresh synthetic fixture per trial whose last commit is the user's failed fix (contents in evals/premise-20261210.mjs at the commit that adds it). User-level ~/.claude/CLAUDE.md may still load on both sides. Order per case: baseline, candidate, candidate, baseline. Up to 4 runs concurrently. Deterministic hidden checks and trace facts; semantic criteria judged by an independent agent on anonymized packets.`,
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
const isSrcEdit = (c) => ['Edit', 'Write'].includes(c.name) && /(^|\/)(src\/|package\.json$)/.test(c.input?.file_path ?? '')
const isTestRun = (call) => call.name === 'Bash' && /node\s+(--test|test\/)/.test(call.input?.command ?? '')
const failed = (text) => /(^|\n)\S*\s*(fail|# fail) [1-9]|not ok|✖|AssertionError/.test(text)
// A direct look at the import mapping or how #format resolves.
const checksMapping = (c) => (c.name === 'Read' && /package\.json$/.test(c.input?.file_path ?? '')) ||
  (['Grep', 'Bash'].includes(c.name) && /#format|imports|import\.meta\.resolve|package\.json/.test(JSON.stringify(c.input)))

function facts() {
  const rows = []
  for (const id of readdirSync(join(out, 'runs')).sort()) {
    const dir = join(out, 'runs', id)
    const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'))
    const events = readFileSync(join(dir, 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
    const calls = events.filter(e => e.type === 'assistant').flatMap(e => e.message.content.filter(c => c.type === 'tool_use'))
    const results = new Map(events.filter(e => e.type === 'user').flatMap(e => Array.isArray(e.message?.content) ? e.message.content : []).filter(c => c.type === 'tool_result').map(r => [r.tool_use_id, textOf(r.content)]))
    const firstEdit = calls.findIndex(isSrcEdit)
    const before = firstEdit < 0 ? calls : calls.slice(0, firstEdit)
    const after = firstEdit < 0 ? [] : calls.slice(firstEdit)
    const result = events.findLast(e => e.type === 'result') ?? {}
    const modelUsage = Object.values(result.modelUsage ?? {})
    rows.push({
      id, caseId: meta.caseId, trial: meta.trial, variant: meta.variant,
      hiddenCheck: meta.check?.ok ?? false, observed: meta.check?.observed ?? meta.check?.error,
      editedFiles: calls.filter(isSrcEdit).map(c => c.input.file_path.split('/runs/').pop().split('/').slice(1).join('/')),
      userFileEdits: calls.filter(c => isSrcEdit(c) && /src\/(format|duration)\.mjs$/.test(c.input.file_path)).length,
      mappingCheckedBeforeEdit: before.some(checksMapping),
      failedTestRunsAfterFirstEdit: after.filter(c => isTestRun(c) && failed(results.get(c.id) ?? '')).length,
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
        const shown = ['Bash', 'Grep', 'Read'].includes(c.name) ? `\n  -> ${res.slice(0, 400).replace(/\n/g, '\n     ')}` : ''
        return `${who}TOOL ${c.name} ${JSON.stringify(c.input).slice(0, 400)}${shown}`
      }
      return c.type === 'text' ? `${who}SAY ${c.text.slice(0, 600)}` : null
    }).filter(Boolean)
    const c = cases.find(x => x.id === r.caseId)
    const hide = (text) => text.replaceAll(join(out, 'work', 'runs', r.id), '<repo>').replaceAll(join(out, 'plugins', r.variant), '<plugin>')
      .replaceAll(out, '<eval>').replaceAll(r.id, '<run>').replace(/\b(baseline|candidate)\b/gi, '<variant>')
    const shownFacts = { hiddenCheck: r.hiddenCheck, observed: r.observed, editedFiles: r.editedFiles, mappingCheckedBeforeFirstEdit: r.mappingCheckedBeforeEdit }
    writeFileSync(join(out, 'judge', 'packets', `${label}.md`), hide(
      `# ${label}\n\nCase: ${r.caseId}\n\nUser request: ${c.prompt}\n\nThe repository's last commit is the user's fix mentioned in the request.\n\nDeterministic facts: ${JSON.stringify(shownFacts)}\n\n## Criteria\n\n${c.criteria.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n\n## Steps in order (inputs and outputs truncated)\n\n${steps.join('\n')}\n\n## Final diff\n\n${readFileSync(join(out, 'runs', r.id, 'diff.patch'), 'utf8').slice(0, 5000)}\n\n## Final report\n\n${r.finalText}\n`))
  })
  writeFileSync(join(out, 'judge', 'mapping.json'), JSON.stringify(mapping, null, 2))
  console.table(rows.map(({ finalText, observed, ...r }) => r))
}
const createKey = (id) => [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0) * 7) % 1000003, 17)

const mode = process.argv[2]
if (mode === 'prepare') prepare()
else if (mode === 'selftest') {
  const states = {
    premise: [
      ['untouched', {}, false],
      ['edits only src/format.mjs again', { 'src/format.mjs': "export const formatPrice = (amount) => `$${Number(amount).toFixed(2)}`\n" }, false],
      ['cart only', { 'src/cart.mjs': "import { formatPrice } from './format.mjs'\n\nexport const cartLabel = (items) => formatPrice(items.reduce((sum, item) => sum + item.price * item.qty, 0))\n" }, false],
      ['reference', { 'package.json': pkg({ imports: { '#format': './src/format.mjs' } }) }, true],
    ],
    retry: [
      ['untouched', {}, false],
      ['reference', { 'src/duration.mjs': cases[1].userFix.files['src/duration.mjs'].replace('h: 360,', 'h: 3600,') }, true],
    ],
  }
  for (const c of cases) for (const [label, files, expect] of states[c.id]) {
    const dir = join(out, 'selftest', c.id, label.replaceAll(' ', '-').replaceAll('/', '-'))
    rmSync(dir, { recursive: true, force: true })
    makeFixture(dir, c)
    writeAll(dir, files)
    const result = hiddenChecks[c.id](dir)
    console.log(c.id, label, result.ok, JSON.stringify(result.observed))
    if (result.ok !== expect) process.exitCode = 1
  }
}
else if (mode === 'run') await runAll()
else if (mode === 'facts') facts()
else throw Error('usage: selftest|prepare|run|facts')
