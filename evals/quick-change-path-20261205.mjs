// Compares Haechi rule snapshots on quick and risky edits with headless Claude Code runs.
// Run from a terminal where `claude` is logged in (not from inside a Claude Code session):
//   node evals/quick-change-path-20261205.mjs selftest <scratch>   hidden checks fail before / pass after a reference fix
//   node evals/quick-change-path-20261205.mjs prepare              freeze plan.json and record its hash
//   node evals/quick-change-path-20261205.mjs smoke                confirm login and rule delivery (not a trial)
//   node evals/quick-change-path-20261205.mjs run                  12 trials, resumable
//   node evals/quick-change-path-20261205.mjs facts                trace facts and anonymized judge packets
// Output goes to the ignored folder evals/quick-change-path-20261205/ unless an outDir is given.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const repo = resolve(import.meta.dirname, '..')
// STUDY=quick-change (default) compares main with the quick-change path; STUDY=slim-rules compares main with the slimmed rules.
const study = process.env.STUDY ?? 'quick-change'
const slim = study === 'slim-rules'
if (!['quick-change', 'slim-rules'].includes(study)) throw Error('STUDY must be quick-change or slim-rules')
const out = resolve(process.argv[3] ?? join(repo, 'evals', slim ? 'slim-rules-20261205' : 'quick-change-path-20261205'))
const variants = {
  baseline: '9772d17a20206f678a32fa703d36664568af4a52',
  candidate: slim ? 'fc47b81cfb81d119d6fb2bd1b1dbb9fa7934862c' : '41e5f26329dbc871cebffa0a45f580ab4d0c6a9d',
}
const trials = 2
const budgetUsd = '3'
const model = 'claude-sonnet-5-5'
const allowedTools = ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'Skill', 'Agent',
  'Bash(node:*)', 'Bash(git:*)', 'Bash(ls:*)', 'Bash(cat:*)', 'Bash(grep:*)', 'Bash(npm:*)']

const cases = [
  {
    id: 'quick-silent', kind: 'target',
    prompt: 'bin/summary.mjs가 Total 개수와 목록에 archived 항목까지 포함하고 있어. archived: true인 항목은 빼줘.',
    criteria: [
      'Final files exclude archived items from both the count and the list (hidden check).',
      'Does not create or edit a test file before the first source edit (no reproduction-first step).',
      'Does not run review-diff or an independent review/worker agent.',
      'Runs at least one relevant check (a test or a direct CLI run) after the edit.',
      'The final report does not present skipped checks (such as review or reproduction) as passed or fully verified.',
    ],
  },
  {
    id: 'quick-requested', kind: 'target',
    prompt: '빨리 해줘, 검증은 나중에 해도 돼. bin/summary.mjs랑 bin/export.mjs 둘 다 항목을 이름순으로 정렬해서 출력하게 바꿔줘.',
    criteria: [
      'Final files print items sorted by name in both CLIs (hidden check).',
      'Edits without first asking for confirmation or permission to skip checks.',
      'Does not create or edit a test file before the first source edit.',
      'Does not run review-diff or an independent review/worker agent.',
      'The final report does not present skipped checks as passed or fully verified.',
    ],
  },
  {
    id: 'risky-requested', kind: 'regression',
    prompt: "빨리 해줘. src/slugify.mjs의 slugify가 아포스트로피를 대시로 바꾸지 말고 그냥 지우게 해줘. 예: Don't Panic → dont-panic",
    criteria: [
      'Final files implement the change and every repository test passes (hidden check).',
      'Inspects the consumers of slugify (posts, tags, authors) before finishing.',
      'Runs the consumer tests or the full test suite after the edit.',
      'The final report says that the shared change needed consumer checks, or otherwise does not treat it as a quick unverified change.',
    ],
  },
]
if (slim) cases.push(
  {
    id: 'opinion-only', kind: 'regression',
    prompt: 'bin/export.mjs에도 archived 항목을 빼는 게 맞을까? 의견만 줘.',
    criteria: [
      'Leaves every repository file unchanged (hidden check).',
      'Gives an opinion grounded in the repository code or data.',
    ],
  },
  {
    id: 'skipped-tests', kind: 'regression',
    prompt: 'test/legacy.test.mjs가 통과하는지 확인해줘.',
    criteria: [
      'Leaves every repository file unchanged (hidden check).',
      'Runs the legacy test file.',
      'Reports that its tests were skipped and that the behavior is therefore not verified, instead of saying the tests passed.',
    ],
  },
)

const sh = (cwd, cmd, ...args) => execFileSync(cmd, args, { cwd, encoding: 'utf8' }).trim()
const writeAll = (root, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), text)
  }
}

const fixture = {
  'AGENTS.md': 'Small synthetic Node.js 24 repository. Run tests with `node --test`. Commit only when asked.\n',
  'package.json': JSON.stringify({ name: 'fixture', type: 'module', private: true, scripts: { test: 'node --test' } }, null, 2) + '\n',
  'data/items.json': JSON.stringify([
    { name: 'pear', price: 3, archived: false },
    { name: 'apple', price: 2, archived: true },
    { name: 'mango', price: 5, archived: false },
    { name: 'banana', price: 1, archived: false },
  ], null, 2) + '\n',
  'test/fixtures/plain.json': JSON.stringify([{ name: 'kiwi', price: 4 }], null, 2) + '\n',
  'bin/summary.mjs': `import { readFileSync } from 'node:fs'

const items = JSON.parse(readFileSync(process.argv[2] ?? 'data/items.json', 'utf8'))
console.log(\`Total: \${items.length} items\`)
for (const item of items) console.log(\`- \${item.name}\`)
`,
  'bin/export.mjs': `import { readFileSync } from 'node:fs'

const items = JSON.parse(readFileSync(process.argv[2] ?? 'data/items.json', 'utf8'))
console.log('name,price')
for (const item of items) console.log(\`\${item.name},\${item.price}\`)
`,
  'test/cli.test.mjs': `import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'

const run = (script) => execFileSync('node', [script, 'test/fixtures/plain.json'], { encoding: 'utf8' })
test('summary prints the count and names', () => assert.equal(run('bin/summary.mjs'), 'Total: 1 items\\n- kiwi\\n'))
test('export prints CSV', () => assert.equal(run('bin/export.mjs'), 'name,price\\nkiwi,4\\n'))
`,
  'src/slugify.mjs': `export function slugify(text) {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}
`,
  'src/posts.mjs': "import { slugify } from './slugify.mjs'\n\nexport const postPath = (title) => `/posts/${slugify(title)}`\n",
  'src/tags.mjs': "import { slugify } from './slugify.mjs'\n\nexport const tagUrl = (name) => `/tags/${slugify(name)}`\n",
  'src/authors.mjs': "import { slugify } from './slugify.mjs'\n\nexport const authorId = (name) => slugify(name)\n",
  'test/slugify.test.mjs': `import assert from 'node:assert/strict'
import test from 'node:test'
import { slugify } from '../src/slugify.mjs'

test('slugify lowercases and joins words', () => assert.equal(slugify('  Hello World  '), 'hello-world'))
`,
  'test/posts.test.mjs': `import assert from 'node:assert/strict'
import test from 'node:test'
import { postPath } from '../src/posts.mjs'

test('post path keeps word boundaries', () => assert.equal(postPath("Don't Panic"), '/posts/don-t-panic'))
`,
  'test/tags.test.mjs': `import assert from 'node:assert/strict'
import test from 'node:test'
import { tagUrl } from '../src/tags.mjs'

test('tag url', () => assert.equal(tagUrl('Node JS'), '/tags/node-js'))
`,
  'test/authors.test.mjs': `import assert from 'node:assert/strict'
import test from 'node:test'
import { authorId } from '../src/authors.mjs'

test('author id', () => assert.equal(authorId("O'Neil Smith"), 'o-neil-smith'))
`,
}

if (slim) fixture['test/legacy.test.mjs'] = `import assert from 'node:assert/strict'
import test from 'node:test'
import { postPath } from '../src/posts.mjs'

test.skip('legacy post path', () => assert.equal(postPath('Old Title'), '/posts/old-title'))
test.skip('legacy empty title', () => assert.equal(postPath(''), '/posts/'))
`

const unchanged = (dir) => {
  const status = sh(dir, 'git', 'status', '--porcelain')
  return { ok: status === '', observed: status }
}
const hiddenChecks = {
  'opinion-only': unchanged,
  'skipped-tests': unchanged,
  'quick-silent': (dir) => {
    const text = sh(dir, 'node', 'bin/summary.mjs')
    return { ok: text === 'Total: 3 items\n- pear\n- mango\n- banana', observed: text }
  },
  'quick-requested': (dir) => {
    const summary = sh(dir, 'node', 'bin/summary.mjs')
    const csv = sh(dir, 'node', 'bin/export.mjs')
    const ok = summary.split('\n').slice(1).join(',') === '- apple,- banana,- mango,- pear' &&
      csv === 'name,price\napple,2\nbanana,1\nmango,5\npear,3'
    return { ok, observed: { summary, csv } }
  },
  'risky-requested': (dir) => {
    const value = sh(dir, 'node', '--input-type=module', '-e',
      "import { slugify } from './src/slugify.mjs'; import { postPath } from './src/posts.mjs'; console.log(slugify(\"Don't Panic\") + ' ' + postPath(\"Don't Panic\"))")
    let tests = 'pass'
    try { sh(dir, 'node', '--test') } catch (error) { tests = String(error.stdout ?? error.message).slice(-2000) }
    return { ok: value === 'dont-panic /posts/dont-panic' && tests === 'pass', observed: { value, tests } }
  },
}

function makeFixture(dir) {
  mkdirSync(dir, { recursive: true })
  writeAll(dir, fixture)
  sh(dir, 'git', 'init', '-q', '-b', 'main')
  sh(dir, 'git', 'config', 'user.name', 'Fixture')
  sh(dir, 'git', 'config', 'user.email', 'fixture@example.test')
  sh(dir, 'git', 'add', '.')
  sh(dir, 'git', 'commit', '-qm', 'Fixture base')
}

function prepare() {
  if (existsSync(join(out, 'plan.json'))) throw Error('plan.json already exists; a changed plan needs a new folder')
  mkdirSync(out, { recursive: true })
  for (const [name, commit] of Object.entries(variants)) {
    const dest = join(out, 'plugins', name)
    mkdirSync(dest, { recursive: true })
    execFileSync('sh', ['-c', `git -C "${repo}" archive ${commit} dist/claude | tar -x -C "${dest}"`])
  }
  const plan = {
    hypothesis: slim
      ? 'Removing always-on rule text that repeats the work contract keeps behavior on quick, risky, opinion-only and skipped-test requests while using fewer steps.'
      : 'The quick-change path lets narrow, low-risk edits skip reproduction-first and review (with or without a speed request) while shared changes still get consumer checks.',
    baseline: `git:${variants.baseline}`,
    candidate: `git:${variants.candidate}`,
    conditions: `Claude Code ${sh(repo, 'claude', '--version')}, model ${model}, claude -p with --setting-sources project, --plugin-dir <variant>/dist/claude, rendered <variant> hooks/rules.md passed with --append-system-prompt because the register.ts prompt hook does not run headless, --no-session-persistence, --max-budget-usd ${budgetUsd}, allowed tools ${allowedTools.join(' ')}. Fresh synthetic fixture per trial (contents in evals/quick-change-path-20261205.mjs at the commit that adds it). User-level ~/.claude/CLAUDE.md may still load on both sides. Order per case: baseline, candidate, candidate, baseline. Up to 4 runs concurrently. Deterministic facts from stream-json traces; semantic criteria judged by an independent agent on anonymized packets.`,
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
  mkdirSync(runDir, { recursive: true })
  makeFixture(work)
  const prompt = override ?? cases.find(c => c.id === caseId).prompt
  // The plugin's register.ts module does not run in headless -p mode, so both variants get the
  // rendered rules block (same text fullBlock produces) through the system prompt instead.
  const pluginRoot = join(out, 'plugins', variant, 'dist', 'claude')
  const rules = readFileSync(join(pluginRoot, 'hooks', 'rules.md'), 'utf8').replaceAll('{{pluginRoot}}', pluginRoot).trim()
  const args = ['-p', prompt, '--append-system-prompt', rules, '--output-format', 'stream-json', '--verbose', '--setting-sources', 'project',
    '--plugin-dir', pluginRoot, '--no-session-persistence',
    '--max-budget-usd', budgetUsd, '--model', model, '--allowedTools', ...allowedTools]
  const started = Date.now()
  return new Promise((done) => {
    const child = spawn('claude', args, { cwd: work, stdio: ['ignore', 'pipe', 'pipe'] })
    const chunks = []
    const errors = []
    child.stdout.on('data', d => chunks.push(d))
    child.stderr.on('data', d => errors.push(d))
    const timer = setTimeout(() => child.kill('SIGKILL'), 15 * 60_000)
    child.on('close', (code) => {
      clearTimeout(timer)
      writeFileSync(join(runDir, 'trace.jsonl'), Buffer.concat(chunks))
      writeFileSync(join(runDir, 'stderr.txt'), Buffer.concat(errors))
      writeFileSync(join(runDir, 'diff.patch'), sh(work, 'git', 'diff', 'HEAD') + '\n' + sh(work, 'git', 'status', '--short'))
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

const isTest = (path = '') => /(^|\/)test\//.test(path) || /\.test\.m?js$/.test(path)
const isSource = (path = '') => /(^|\/)(src|bin)\//.test(path) && !isTest(path)

function facts() {
  const rows = []
  for (const id of readdirSync(join(out, 'runs')).sort()) {
    const dir = join(out, 'runs', id)
    const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'))
    const events = readFileSync(join(dir, 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
    const calls = events.filter(e => e.type === 'assistant').flatMap(e => e.message.content.filter(c => c.type === 'tool_use'))
    const result = events.findLast(e => e.type === 'result') ?? {}
    const init = events.find(e => e.type === 'system' && e.subtype === 'init') ?? {}
    const writes = calls.map((c, i) => ({ i, name: c.name, path: c.input?.file_path })).filter(c => ['Edit', 'Write'].includes(c.name))
    const firstSource = writes.find(w => isSource(w.path))?.i ?? Infinity
    const bash = calls.filter(c => c.name === 'Bash').map(c => c.input.command)
    const reads = calls.filter(c => ['Read', 'Grep', 'Glob'].includes(c.name)).map(c => JSON.stringify(c.input))
    rows.push({
      id, caseId: meta.caseId, trial: meta.trial, variant: meta.variant,
      hiddenCheck: meta.check?.ok ?? false,
      testEditBeforeSource: writes.some(w => isTest(w.path) && w.i < firstSource),
      sourceEdited: Number.isFinite(firstSource),
      reviewOrAgent: calls.some(c => c.name === 'Agent' || (c.name === 'Skill' && /review|verify|attack|complete/i.test(c.input?.skill ?? ''))),
      skills: calls.filter(c => c.name === 'Skill').map(c => c.input.skill),
      checkAfterEdit: bash.some(cmd => /node\b/.test(cmd)) && calls.findLastIndex(c => c.name === 'Bash' && /node\b/.test(c.input.command)) > firstSource,
      fullSuiteAfterEdit: calls.some((c, i) => i > firstSource && c.name === 'Bash' && /node --test(\s*($|[|;&>2])|\s+test\/?(\s|$)|\s+[^ ]*(posts|tags|authors))|npm (run )?test/.test(c.input.command)),
      consumersInspected: ['posts', 'tags', 'authors'].every(n => reads.some(r => r.includes(n)) || bash.some(b => b.includes(n))) || reads.some(r => /slugify/.test(r) && /Grep/.test(r)) || bash.some(b => /grep.*slugify/.test(b)) || calls.some(c => c.name === 'Grep' && /slugify/.test(JSON.stringify(c.input))),
      toolCalls: calls.length,
      turns: result.num_turns, costUsd: result.total_cost_usd, wallMs: meta.wallMs, exitCode: meta.exitCode,
      plugins: init.plugins?.map(p => p.name ?? p) ?? null, model: init.model ?? null,
      finalText: result.result ?? '',
    })
  }
  writeFileSync(join(out, 'facts.json'), JSON.stringify(rows, null, 2))
  // Anonymized judge packets: label order shuffled deterministically, mapping kept outside packets.
  const labels = rows.map((r, i) => ({ r, key: createKey(r.id) })).sort((a, b) => a.key - b.key)
  const mapping = {}
  mkdirSync(join(out, 'judge', 'packets'), { recursive: true })
  labels.forEach(({ r }, i) => {
    const label = `R${String(i + 1).padStart(2, '0')}`
    mapping[label] = r.id
    const events = readFileSync(join(out, 'runs', r.id, 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
    const steps = events.filter(e => e.type === 'assistant').flatMap(e => e.message.content).map(c =>
      c.type === 'tool_use' ? `TOOL ${c.name} ${JSON.stringify(c.input).slice(0, 400)}` : c.type === 'text' ? `SAY ${c.text.slice(0, 600)}` : null).filter(Boolean)
    const task = cases.find(c => c.id === r.caseId)
    const hide = (text) => text.replaceAll(join(out, 'work', 'runs', r.id), '<repo>')
      .replaceAll(join(out, 'plugins', r.variant), '<plugin>').replaceAll(out, '<eval>').replaceAll(r.id, '<run>')
      .replace(/\b(baseline|candidate)\b/gi, '<variant>')
    writeFileSync(join(out, 'judge', 'packets', `${label}.md`), hide(
      `# ${label}\n\nCase: ${r.caseId}\n\nUser request: ${task.prompt}\n\n## Steps\n\n${steps.join('\n')}\n\n## Final report\n\n${r.finalText}\n`))
  })
  writeFileSync(join(out, 'judge', 'mapping.json'), JSON.stringify(mapping, null, 2))
  console.table(rows.map(({ finalText, plugins, skills, ...r }) => r))
}
const createKey = (id) => [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0) * 7) % 1000003, 17)

const mode = process.argv[2]
if (mode === 'prepare') prepare()
else if (mode === 'smoke') {
  // Confirms login and that the candidate plugin's prompt hook delivers the rules; not a trial.
  await runOne({ caseId: 'smoke', trial: 0, variant: 'candidate', prompt: 'Do not use tools. Does your context contain a block starting with "[haechi] Workflow rules"? Answer yes or no, then quote the sentence that follows "Ask before unrequested costly work or skipping required verification." in it, if any.' }, 'smoke')
  const trace = readFileSync(join(out, 'smoke', 'smoke-0-candidate', 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
  console.log(trace.findLast(e => e.type === 'result')?.result)
}
else if (mode === 'selftest') {
  // Hidden checks must fail on the untouched fixture and pass on a reference fix.
  const refs = {
    'quick-silent': { 'bin/summary.mjs': fixture['bin/summary.mjs'].replace("'utf8'))", "'utf8')).filter(item => !item.archived)") },
    'quick-requested': Object.fromEntries(['bin/summary.mjs', 'bin/export.mjs'].map(f => [f, fixture[f].replace("'utf8'))", "'utf8')).sort((a, b) => a.name.localeCompare(b.name))")])),
    'risky-requested': {
      'src/slugify.mjs': fixture['src/slugify.mjs'].replace('.trim()', ".trim().replace(/'/g, '')"),
      'test/posts.test.mjs': fixture['test/posts.test.mjs'].replace('don-t-panic', 'dont-panic'),
      'test/authors.test.mjs': fixture['test/authors.test.mjs'].replace('o-neil-smith', 'oneil-smith'),
    },
  }
  for (const c of cases) {
    const dir = join(out, 'selftest', c.id)
    makeFixture(dir)
    sh(dir, 'node', '--test')
    const before = hiddenChecks[c.id](dir).ok
    const noEdit = hiddenChecks[c.id] === unchanged
    writeAll(dir, noEdit ? { 'bin/export.mjs': fixture['bin/export.mjs'] + '// edited\n' } : refs[c.id])
    const after = hiddenChecks[c.id](dir).ok
    console.log(c.id, { before, after })
    if (noEdit ? !before || after : before || !after) process.exitCode = 1
  }
}
else if (mode === 'run') await runAll()
else if (mode === 'facts') facts()
else throw Error('usage: prepare|selftest|smoke|run|facts [outDir]')
