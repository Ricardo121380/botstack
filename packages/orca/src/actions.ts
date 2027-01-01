import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { mkdirSync, lstatSync, renameSync, writeFileSync, unlinkSync } from 'node:fs'
import { homes, regular, digest, type Roots, type Runner, within } from './local.ts'
import { leak, privatePath, safe, type Routine } from '@botstack/core/core'
import { roles, skillText, templates, type Action } from '@botstack/core/library'
import { companionCommand, profileKey, registeredProfile, toolProfiles } from './profiles.ts'
import {
  applyProjectSync,
  approveProposal,
  loadProposals,
  memoryStoreDir,
  planProjectSync,
  rejectProposal,
  revokeMemory,
} from '@botstack/core/memory-store'
import type { Policy as RulesPolicy } from '@botstack/core/policy'

function stat(p: string) {
  return lstatSync(p, { throwIfNoEntry: false })
}
function child(dir: string, name: string) {
  const p = join(dir, name),
    s = stat(p)
  if (s && (!s.isDirectory() || !within(dir, p))) throw Error('Unsafe directory')
  return p
}
function atomic(p: string, text: string) {
  const tmp = p + '.' + randomUUID()
  writeFileSync(tmp, text, { flag: 'wx', mode: 0o600 })
  renameSync(tmp, p)
}
function skillPlan(root: Roots, bot: ReturnType<typeof homes>[number], key: string, undo: boolean) {
  const content = skillText(key)
  const base = child(child(bot.dir, 'skills'), key),
    p = join(base, 'SKILL.md')
  const store = child(child(root.data, 'botstack-rollback'), digest(bot.id)),
    bak = join(store, key + '.json')
  const before = stat(p) ? regular(p) : null
  let after: string | null = content
  if (undo) {
    const record = JSON.parse(regular(bak))
    if (
      before !== content ||
      digest(before) !== record.installed ||
      record.hash !== digest(JSON.stringify(record.before))
    )
      throw Error('Skill or rollback changed')
    after = record.before
    if (typeof after !== 'string' && after !== null) throw Error('Invalid backup')
  }
  if (before === after) throw Error('Already synchronized')
  if ((before?.length ?? 0) + (after?.length ?? 0) > 12000)
    throw Error('Review large local skill manually')
  const show = (s: string | null) =>
    s === null
      ? 'absent'
      : digest(s) +
        '\n' +
        s
          .split('\n')
          .map((x) => (leak.test(x) || privatePath.test(x) ? '[redacted]' : x))
          .join('\n')
  return {
    stamp: digest(JSON.stringify([before, after, base])),
    diff: bot.name + ' / ' + key + '\n− ' + show(before) + '\n+ ' + show(after),
    apply: async () => {
      if (!undo) {
        mkdirSync(store, { recursive: true, mode: 0o700 })
        atomic(
          bak,
          JSON.stringify({ before, hash: digest(JSON.stringify(before)), installed: digest(content) }),
        )
      }
      mkdirSync(base, { recursive: true, mode: 0o700 })
      if (after === null) unlinkSync(p)
      else atomic(p, after)
      if ((stat(p) ? regular(p) : null) !== after) throw Error('Skill readback failed')
    },
  }
}
export function routeArgs(kind: 'bot' | 'routine', name: string, model: string, effort: string) {
  if (![model, effort].every((s) => typeof s === 'string' && /^[a-zA-Z0-9][\w./:+-]{0,119}$/.test(s)))
    throw Error('Set model and effort in Routing profiles')
  return [
    ...(kind === 'bot' ? ['bot', 'set', '--bot', name] : ['automations', 'edit', name]),
    '--model',
    model,
    '--effort',
    effort,
  ]
}
export const switches = [
  'contract',
  'leanAdvice',
  'launchTrace',
  'protectVerification',
  'handoffGuard',
  'mediaGuard',
  'promptGuard',
  'toolBefore',
  'toolAfter',
  'destructive',
  'saveGuard',
  'strict',
  'protectTests',
] as const
export type Switch = (typeof switches)[number]
type Policy = {
  get: (key: Switch) => Promise<boolean>
  set: (key: Switch, value: boolean) => Promise<void>
}
export function controller(
  root: Roots,
  run: Runner,
  profiles: () => string,
  policy?: Policy,
  rules?: () => RulesPolicy,
) {
  async function plan(a: Action) {
    if (!a || typeof a.target !== 'string' || typeof a.value !== 'string' || a.value.length > 2000)
      throw Error('Invalid request')
    const { kind, target, value } = a
    const command = (argv: string[], diff: string, state = '') => ({
      stamp: digest(JSON.stringify([argv, state])),
      diff,
      apply: async () => {
        await run(argv)
      },
    })
    if (
      kind === 'memory_sync' ||
      kind === 'memory_approve' ||
      kind === 'memory_reject' ||
      kind === 'memory_revoke'
    ) {
      const mDir = memoryStoreDir(root)
      if (kind === 'memory_sync') {
        const p = planProjectSync(mDir, target, rules ? rules() : {})
        return {
          stamp: digest(
            JSON.stringify([
              p.projectId,
              p.sourceRev,
              p.toRetain.map((x) => x.documentId),
              p.toReplace.map((x) => [x.oldDocumentId, x.next.documentId]),
              p.toRemove.map((x) => x.documentId),
            ]),
          ),
          diff: [
            'Project memory sync · ' + p.projectId + ' (' + p.bankId + ')',
            'rev ' + p.sourceRev + ' · unchanged ' + p.unchanged,
            '+ retain ' + p.toRetain.length + ' · ~ replace ' + p.toReplace.length + ' · − remove ' + p.toRemove.length,
          ].join('\n'),
          apply: async () => {
            await applyProjectSync(mDir, target, rules ? rules() : {})
          },
        }
      }
      if (kind === 'memory_approve' || kind === 'memory_reject') {
        const proposal = loadProposals(mDir).proposals[target]
        if (!proposal || proposal.status !== 'pending')
          throw Error('Proposal missing or already resolved')
        return {
          stamp: digest(JSON.stringify([kind, proposal.proposalId, proposal.status, proposal.summary])),
          diff: [
            (kind === 'memory_approve' ? 'Approve & index proposal · ' : 'Reject proposal · ') +
              proposal.proposalId,
            'Project ' + proposal.projectId + ' · rev ' + proposal.sourceRev + ' · by ' + proposal.authorRole,
            (kind === 'memory_approve' ? '+ ' : '− ') + safe(proposal.summary, 200),
            'Evidence · ' + safe(proposal.evidenceRef, 120),
          ].join('\n'),
          apply: async () => {
            if (kind === 'memory_approve') await approveProposal(mDir, target)
            else rejectProposal(mDir, target)
          },
        }
      }
      if (!['document', 'decision', 'proposal', 'project'].includes(target) || !value.trim())
        throw Error('Specify revocation target kind and identifier')
      const rKind = target as 'document' | 'decision' | 'proposal' | 'project'
      const rId = safe(value, 160)
      return {
        stamp: digest(JSON.stringify([rKind, rId])),
        diff: [
          'Revoke project memory · ' + rKind + ' ' + rId,
          '− Tombstone locally immediately (0ms recall block)',
          '− Request remote Hindsight document deletion',
        ].join('\n'),
        apply: async () => {
          await revokeMemory(mDir, { kind: rKind, id: rId })
        },
      }
    }
    if (kind === 'policy') {
      if (!policy || !switches.includes(target as Switch) || !['true', 'false'].includes(value))
        throw Error('Unsupported policy')
      const key = target as Switch,
        prior = await policy.get(key),
        enabled = value === 'true'
      if (prior === enabled) throw Error('Already configured')
      return {
        stamp: digest(JSON.stringify([key, prior, enabled])),
        diff: 'BotStack · ' + key + '\n− ' + prior + '\n+ ' + enabled,
        apply: async () => {
          await policy.set(key, enabled)
          if ((await policy.get(key)) !== enabled) throw Error('Setting readback failed')
        },
      }
    }
    if (kind === 'offer') {
      if (!Object.hasOwn(templates, target)) throw Error('Unknown template')
      const purpose = templates[target as keyof typeof templates]
      const argv = ['bot', 'create', '--offer', '--name', target, '--purpose', purpose]
      return command(
        argv,
        'Bot Chat required · owner accepts the card\norca ' +
          argv.slice(0, -1).join(' ') +
          " '" +
          purpose +
          "'",
      )
    }
    const candidates = homes(root).filter((h) => h.id === target)
    const b = candidates[0]
    if (kind !== 'routine' && (candidates.length !== 1 || !b.name || b.name.startsWith('-')))
      throw Error('Select a local bot')
    if (kind === 'attach' || kind === 'detach') {
      const file = fileURLToPath(new URL('./mcp.ts', import.meta.url))
      if (homes(root).filter((h) => h.name === b.name).length !== 1)
        throw Error('Ambiguous local bot name')
      const readTools = () => run(['bot', 'tools', '--bot', b.name])
      const t = await readTools()
      const matches: { remote: boolean; detail: string }[] = t.own.filter((x: { name: string }) => x.name === 'botstack')
      const own = matches[0]
      const adding = kind === 'attach'
      if (
        adding &&
        (own ||
          t.inherited.some((x: { name: string }) => x.name === 'botstack') ||
          t.hostMcpServers !== false)
      )
        throw Error('Check inherited tools or existing name first')
      const profile = adding
        ? profileKey(value || 'full')
        : matches.length === 1 && own.remote === false && registeredProfile(file, own.detail)
      if (!profile)
        throw Error('Only this local companion may be detached')
      const { command, detail } = companionCommand(file, profile)
      const names = toolProfiles[profile]
      const argv = adding
        ? ['bot', 'tools', 'add', command, '--name', 'botstack']
        : ['bot', 'tools', 'rm', 'botstack']
      return {
        stamp: digest(JSON.stringify([target, b.name, argv, names, own?.detail, t.hostMcpServers])),
        diff:
          b.name +
          ' · own MCP server\n' +
          (adding ? '+ ' : '− ') +
          detail +
          '\nProfile · ' + profile + '\n' + names.join(', ') +
          '\nOther servers and inheritance unchanged. ' +
          (profile === 'full' ? 'Includes local bot and work metadata.' :
            names.includes('bot_ketchup') ? 'Includes local item status and pseudonymous owners.' :
            'Only caller-supplied inputs. No fleet or inbox tools.'),
        apply: async () => {
          await run([...argv, '--bot', b.name])
          const observed = await readTools()
          const entries = observed.own.filter((x: { name: string }) => x.name === 'botstack')
          if (adding ? entries.length !== 1 || entries[0].remote ||
            registeredProfile(file, entries[0].detail) !== profile || observed.problems?.botstack : entries.length)
            throw Error('Check current MCP registration before retrying')
        },
      }
    }
    if (kind === 'sync' || kind === 'rollback') return skillPlan(root, b, value, kind === 'rollback')
    if (kind === 'forget') {
      const memory = regular(join(b.dir, 'MEMORY.md'))
      if (
        value.trim().length < 4 ||
        /[\r\n\0]/.test(value) ||
        leak.test(value) ||
        privatePath.test(value) ||
        !memory.split(/\r?\n/).includes(value)
      )
        throw Error('Paste one exact, non-sensitive MEMORY.md line')
      return command(
        ['bot', 'memory', 'forget', '--bot', b.name, '--fact', value],
        b.name + ' · forget all matching statements\n− ' + value,
        memory,
      )
    }
    if (!['bot', 'routine'].includes(kind) || !roles.includes(value)) throw Error('Unknown operation')
    let profile
    try {
      profile = JSON.parse(profiles())[value]
    } catch {
      throw Error('Invalid routing profiles JSON')
    }
    if (!profile) throw Error('Configure this role in Routing profiles')
    let prior = 'unknown',
      name = b?.name
    if (kind === 'routine') {
      const r: Routine = (await run(['automations', 'list'])).automations.find(
        (r: Routine) => r.id === target,
      )
      if (!r?.bot || target.startsWith('-')) throw Error('Select a bot routine')
      name = r.id
      prior = JSON.stringify([
        r.bot.botId,
        r.bot.agentSetup?.launch?.model,
        r.bot.agentSetup?.launch?.options?.effort,
      ])
    } else prior = b.model + ' ' + b.effort
    const args = routeArgs(kind, name, profile.model, profile.effort)
    return command(
      args,
      value +
        ' · ' +
        name +
        '\n− ' +
        (safe(prior) || 'defaults unavailable') +
        '\n+ ' +
        profile.model +
        ' / ' +
        profile.effort,
      prior,
    )
  }
  let applying = false
  let pending: { ticket: string; stamp: string; a: Action; until: number } | undefined
  return {
    async preview(a: Action) {
      if (applying) throw Error('Write in progress')
      pending = undefined
      const p = await plan(a)
      const ticket = randomUUID()
      pending = { ticket, stamp: p.stamp, a: { ...a }, until: Date.now() + 60000 }
      return { diff: p.diff, ticket }
    },
    async confirm(ticket: string) {
      const prev = pending
      pending = undefined
      if (!prev || ticket !== prev.ticket || prev.until < Date.now()) throw Error('Preview expired')
      if (applying) throw Error('Write in progress')
      applying = true
      try {
        const p = await plan(prev.a)
        if (p.stamp !== prev.stamp) throw Error('Source changed · preview again')
        await p.apply()
        return {
          message:
            prev.a.kind === 'offer' ? 'Offer submitted for owner approval' : 'Operation acknowledged',
        }
      } finally {
        applying = false
      }
    },
  }
}
