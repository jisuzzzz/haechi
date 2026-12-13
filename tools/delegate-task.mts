// Compose common and method-specific worker guidance. Only assemble writes requested task artifacts.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, realpathSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export interface Brief {
  step: string; contractSha256?: string; objective: string; context: Record<string, string>
  writeScope: 'read-only' | 'scoped'; ownedPaths: string[]; artifactPaths: string[]; constraints: string[]; completion: string[]
}
interface Contract {
  skills: string[]; principles: string[]; checks: string[]; writeScope: Brief['writeScope']; contextRequired: string[]; completion: string[]
}
interface Guidance { path: string; section?: string; sourceSha256: string; text: string }
export interface Packet {
  version: number; brief: Brief; contract: Contract; contractSource: { path: string; sha256: string }; assets: Guidance[]; packetSha256: string
}

const limit = 128 * 1024
const digest = (value: import('node:crypto').BinaryLike) => createHash('sha256').update(value).digest('hex')
const canonical = (value: unknown) => JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v)
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0
const names = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const list = (value: unknown, key: string, allowEmpty = false) => {
  if (!Array.isArray(value) || (!allowEmpty && !value.length) || value.some(v => !nonempty(v))) throw new Error(`${key}: expected ${allowEmpty ? 'an' : 'a nonempty'} array of nonempty strings`)
  if (new Set(value).size !== value.length) throw new Error(`${key}: duplicate entries`)
}
const pathInRoot = (root: string, path: string) => {
  const real = realpathSync(resolve(root, path)), rel = relative(root, real)
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error(`Outside plugin root: ${path}`)
  return real
}
const object = (value: unknown, label: string) => {
  if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error(`${label}: expected object`)
}
const allowedKeys = (value: unknown, keys: string[], label: string) => {
  object(value, label)
  for (const key of Object.keys(value as object)) if (!keys.includes(key)) throw new Error(`${label}: unknown field ${key}`)
}
const bounded = (text: string) => {
  if (Buffer.byteLength(text) > limit) throw new Error('Packet exceeds 128 KiB; narrow the task instead of truncating instructions')
  return text
}
const sectionText = (source: string, path: string, section: string) => {
  const match = source.match(new RegExp(`^## ${section}\\r?\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm'))
  if (!match) throw new Error(`${path}: missing ${section} section`)
  return match[1].trim()
}

export function validateBrief(brief: Brief) {
  allowedKeys(brief, ['step','contractSha256','objective','context','writeScope','ownedPaths','artifactPaths','constraints','completion'], 'brief')
  if (!nonempty(brief.step) || !names.test(brief.step)) throw new Error('Invalid step')
  if (Object.hasOwn(brief, 'contractSha256') && !/^[a-f0-9]{64}$/.test(brief.contractSha256!)) throw new Error('Invalid contractSha256')
  if (!nonempty(brief.objective)) throw new Error('objective is required')
  object(brief.context, 'context')
  if (!Object.keys(brief.context).length || Object.values(brief.context).some(v => !nonempty(v))) throw new Error('context: nonempty named evidence is required')
  for (const key of ['constraints','completion'] as const) list(brief[key], key)
  for (const key of ['ownedPaths','artifactPaths'] as const) list(brief[key], key, true)
  if (!['read-only','scoped'].includes(brief.writeScope)) throw new Error('writeScope must be read-only or scoped')
  if ((brief.writeScope === 'read-only') !== (brief.ownedPaths.length === 0)) throw new Error('ownedPaths must be empty for read-only and nonempty for scoped work')
  for (const path of brief.ownedPaths) {
    if (isAbsolute(path) || path.includes('\\') || path.includes('\0') || /[*?\[\]]/.test(path) || path.replace(/\/$/, '').split('/').some(p => !p || p === '.' || p === '..')) throw new Error(`Invalid owned path: ${path}`)
  }
  for (const path of brief.artifactPaths) {
    if (!isAbsolute(path) || path === '/' || path.includes('\0') || /[*?\[\]\\]/.test(path) || path.slice(1).replace(/\/$/, '').split('/').some(p => !p || p === '.' || p === '..')) throw new Error(`Invalid artifact path: ${path}`)
  }
}

const contractsPath = 'skills/delegate/references/handoffs.md'
const handoffs = (source: string, path: string) => {
  const blocks = [...source.matchAll(/^```haechi-handoffs\r?\n([\s\S]*?)^```\s*$/gm)]
  if (blocks.length !== 1) throw new Error(`${path}: expected one haechi-handoffs block`)
  const contracts = JSON.parse(blocks[0][1]) as Record<string, Partial<Contract>>
  object(contracts, 'contracts')
  return contracts
}

function loadContract(pluginRoot: string, step: string) {
  if (!nonempty(step) || !names.test(step)) throw new Error('Invalid step')
  const root = realpathSync(pluginRoot)
  const source = readFileSync(pathInRoot(root, contractsPath), 'utf8')
  const contracts = handoffs(source, contractsPath)
  if (!Object.hasOwn(contracts, step)) throw new Error(`Unknown step: ${step}; available: ${Object.keys(contracts).join(', ')}`)
  object(contracts[step], 'contract')
  const contract = contracts[step] as Contract
  allowedKeys(contract, ['skills','principles','checks','writeScope','contextRequired','completion'], 'contract')
  for (const key of ['skills','principles','checks','contextRequired','completion'] as const) list(contract[key], key, ['principles','checks'].includes(key))
  if (!['read-only','scoped'].includes(contract.writeScope)) throw new Error('Invalid contract writeScope')
  for (const key of ['skills','principles','checks'] as const) for (const name of contract[key]) if (!names.test(name)) throw new Error(`Invalid ${key} reference: ${name}`)
  // The canonical contract owns common obligations; compatibility blocks only add task methods.
  const commonPath = 'principles/work-contract.md'
  const common = readFileSync(pathInRoot(root, commonPath), 'utf8')
  // Fail before dispatch when the contract lacks a section the packet delivers.
  for (const section of ['Do', 'Check']) sectionText(common, commonPath, section)
  const unique = (values: string[]) => [...new Set(values)]
  // Each step names the principles its work needs; the contract's other links stay readable on demand.
  const effective = {
    ...contract,
    principles: unique(['work-contract', ...contract.principles]),
    checks: unique(['work-contract', ...contract.checks]),
    completion: unique([...contract.completion, 'Apply principles/work-contract.md#Check to the assigned scope and report the required evidence and gaps.']),
  }
  // The form hash covers only the step contracts, so editing a method skill leaves earlier forms valid.
  return { root, contract: effective, contractSource: { path: contractsPath, sha256: digest(source) } }
}

// Coordinator view: task input and acceptance contract, never worker procedure bodies.
export function describeStep(pluginRoot: string, step: string) {
  const { contract, contractSource } = loadContract(pluginRoot, step)
  return {
    status: 'input-required', contractSource,
    input: { step, contractSha256: contractSource.sha256, objective: '',
      context: Object.fromEntries(contract.contextRequired.map(key => [key, ''])),
      writeScope: contract.writeScope, ownedPaths: [], artifactPaths: [], constraints: [], completion: [] },
    requiredGuidance: { skills: contract.skills, principles: contract.principles, checks: contract.checks },
    requiredCompletion: contract.completion,
  }
}

export function preparePacket(pluginRoot: string, brief: Brief): Packet {
  validateBrief(brief)
  const { root, contract, contractSource } = loadContract(pluginRoot, brief.step)
  if (brief.contractSha256 && brief.contractSha256 !== contractSource.sha256) throw new Error('Step contracts changed since input form; describe the step again and review the changed contract')
  if (contract.writeScope !== brief.writeScope) throw new Error('writeScope contradicts the step contract')
  for (const field of contract.contextRequired) if (!Object.hasOwn(brief.context, field) || !nonempty(brief.context[field])) throw new Error(`Missing step context: ${field}`)
  const assets: Guidance[] = [], seen = new Set<string>()
  const add = (path: string, section?: string) => {
    const key = `${path}${section ? `#${section}` : ''}`
    if (seen.has(key)) return
    const source = readFileSync(pathInRoot(root, path), 'utf8')
    let text = section ? sectionText(source, path, section) : source
    text = text.replaceAll('{{PLUGIN_ROOT}}', root).replaceAll('${PLUGIN_ROOT}', root).replaceAll('${CLAUDE_PLUGIN_ROOT}', root)
    assets.push({ path, ...(section ? { section } : {}), sourceSha256: digest(source), text })
    seen.add(key)
  }
  for (const key of ['skills','principles','checks'] as const) for (const name of contract[key]) {
    add(key === 'skills' ? `skills/${name}/SKILL.md` : `principles/${name}.md`, key === 'skills' ? undefined : key === 'principles' ? 'Do' : 'Check')
  }
  const packet = { version: 1, brief, contract, contractSource, assets }
  const result = { ...packet, packetSha256: digest(canonical(packet)) }
  bounded(JSON.stringify(result, null, 2))
  return result
}

export function renderPacket(pluginRoot: string, packet: Packet) {
  const expected = preparePacket(pluginRoot, packet.brief)
  if (canonical(expected) !== canonical(packet)) throw new Error('Packet does not match its brief and current source; rebuild and review before dispatch')
  const { brief, contract } = packet
  const bullets = (values: string[]) => values.length ? values.map(v => `- ${v}`).join('\n') : '(none)'
  // Preserve every asset body and section, but print a shared source/hash once.
  const sources = new Map<string, Guidance[]>()
  for (const asset of packet.assets) {
    const key = `${asset.path}\0${asset.sourceSha256}`
    sources.set(key, [...(sources.get(key) ?? []), asset])
  }
  const guidance = [...sources.values()].map(assets => {
    const first = assets[0]
    return `---\nSource: ${first.path} · SHA-256: ${first.sourceSha256}\n\n` +
      assets.map(a => `${a.section ? `## ${a.section}\n\n` : ''}${a.text}`).join('\n\n')
  })
  return bounded([
    `# Delegated task\n\nPacket: ${packet.packetSha256}\nStep: ${brief.step}`,
    `## Objective\n${brief.objective}`,
    `## Context\n${Object.entries(brief.context).map(([k,v]) => `- ${k}: ${v}`).join('\n')}`,
    `## Repository write scope\n${brief.writeScope}\n${bullets(brief.ownedPaths)}`,
    `## Authorized artifact paths\n${bullets(brief.artifactPaths)}\nThese paths do not expand repository ownership or grant host permissions.`,
    `## Constraints\n${bullets(brief.constraints)}`,
    `## Completion evidence\n${bullets([...new Set([...contract.completion, ...brief.completion])])}`,
    `## Required task guidance\nApply the common work contract and method-specific guidance within the task boundaries. The named step is a compatible entry point, not an exemption from applicable obligations. You may read additional relevant skills. Principles the contract links but this packet omits are in ${resolve(pluginRoot)}/principles/<name>.md; read one when the work calls for it. Do not restart completed work.`,
    ...guidance,
    `---\nEnd of packet: ${packet.packetSha256}\nReturn this identifier with the actual outcomes and gaps.`,
  ].join('\n\n') + '\n')
}

// The host reads message.txt directly for dispatch. stdout is only the coordinator receipt.
// Existing prepare/render callers retain their packet shape and message structure.
export function assembleTask(pluginRoot: string, brief: Brief, outputDirectory: string) {
  if (!nonempty(outputDirectory)) throw new Error('A new task output directory is required')
  const packet = preparePacket(pluginRoot, brief), message = renderPacket(pluginRoot, packet)
  const directory = resolve(outputDirectory)
  const files = { packet: resolve(directory, 'packet.json'), message: resolve(directory, 'message.txt') }
  // Require a fresh directory: do not replace an earlier task or partially overwrite its evidence.
  mkdirSync(directory)
  const created = []
  try {
    writeFileSync(files.packet, JSON.stringify(packet, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    created.push(files.packet)
    writeFileSync(files.message, message, { flag: 'wx', mode: 0o600 })
    created.push(files.message)
  } catch (error) {
    for (const file of created) try { unlinkSync(file) } catch { /* retain the original error */ }
    try { rmdirSync(directory) } catch { /* leave unexpected files intact */ }
    throw error
  }
  return {
    status: 'prepared-not-dispatched', packetSha256: packet.packetSha256, files,
    task: { ...brief, completion: [...new Set([...packet.contract.completion, ...brief.completion])] },
    contractSource: packet.contractSource,
    guidance: packet.assets.map(({ path, section, sourceSha256, text }) => ({ path, ...(section ? { section } : {}), sourceSha256, bytes: Buffer.byteLength(text) })),
    messageBytes: Buffer.byteLength(message),
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [mode, root, input, output, ...extra] = process.argv.slice(2)
    const usage = 'Usage: delegate-task.mjs describe ROOT STEP | assemble ROOT BRIEF_JSON NEW_OUTPUT_DIR | prepare|render ROOT INPUT_JSON'
    if (mode === '--help') process.stdout.write(usage + '\n')
    else {
      if (!['describe','assemble','prepare','render'].includes(mode) || !root || !input || extra.length || Boolean(output) !== (mode === 'assemble')) throw new Error(usage)
      const value = mode === 'describe' ? input : JSON.parse(readFileSync(input, 'utf8'))
      const result = mode === 'describe' ? describeStep(root, value)
        : mode === 'assemble' ? assembleTask(root, value, output!)
        : mode === 'prepare' ? preparePacket(root, value) : renderPacket(root, value)
      process.stdout.write(typeof result === 'string' ? result : JSON.stringify(result, null, 2) + '\n')
    }
  } catch (error) { process.stderr.write(`${(error as Error).message}\n`); process.exitCode = 1 }
}
