import { inboxView } from './operations-view'
import { insights, refreshInsights } from './insights'
import { beginHandoff, workbench } from './workbench'
import {
  atom,
  read,
  set,
  plugin,
  Badge,
  Box,
  Button,
  Callout,
  CodeView,
  EmptyState,
  Grid,
  Heading,
  IconButton,
  Input,
  RelativeTime,
  Row,
  Select,
  Separator,
  Stack,
  Text,
  type PanelContext,
} from 'orca'
import { kits, skills, templates, roles, type Action, type Preview } from '@botstack/core/library'
import { toolProfiles, type ToolProfile } from '@botstack/core/profiles'
import type { Board } from './protocol'

const board = atom<Board | null>(null),
  busy = atom(false),
  error = atom(''),
  notice = atom(''),
  preview = atom<Preview | null>(null)
const page = atom('section', 'Inbox', { persist: 'plugin' }),
  query = atom(''),
  bot = atom(''),
  routine = atom(''),
  role = atom('coordinator'),
  kit = atom('all'),
  profile = atom<ToolProfile>('evidence'),
  skill = atom('poteto-bot-core'),
  fact = atom(''),
  revokeKind = atom<'document' | 'decision' | 'proposal' | 'project'>('decision'),
  revokeId = atom(''),
  count = atom(12)
const options = (values: string[]) => values.map((value) => ({ label: value, value }))
async function run(f: () => Promise<void>) {
  if (read(busy)) return
  set(busy, true)
  set(error, '')
  set(notice, '')
  try {
    await f()
  } catch (e) {
    set(error, e instanceof Error ? e.message : 'Request unavailable')
  } finally {
    set(busy, false)
  }
}
function reset() {
  set(preview, null)
  set(notice, '')
  set(error, '')
  set(fact, '')
}
function load() {
  return run(async () => {
    set(board, await plugin.request('fleet'))
  })
}
export function setup(ctx: PanelContext) {
  ctx.subscriptions.push(
    plugin.on('changed', ({ at }) => {
      if (!read(preview) && !read(fact) && !read(notice) && at !== read(board)?.at) void load()
    }),
  )
  void load()
  if (read(page) === 'Adoption') void refreshInsights()
}
function propose(kind: Action['kind'], target: string, value = '') {
  return run(async () => {
    set(preview, null)
    set(preview, await plugin.request('preview', { kind, target, value }))
  })
}
function confirm(ticket: string) {
  return run(async () => {
    set(preview, null)
    set(fact, '')
    const result = await plugin.request('confirm', { ticket })
    set(notice, result.message)
    set(board, await plugin.request('fleet'))
  })
}
function open(kind: 'desk' | 'chat' | 'workspace' | 'file' | 'linked', id: string, index?: number) {
  return run(async () => {
    await plugin.request('open', { kind, id, ...(index === undefined ? {} : { index }) })
  })
}
function metric(label: string, n: number | string, tone: 'accent' | 'warning' | 'neutral') {
  return (
    <Box background="muted" padding="sm" radius="md" gap="xs">
      <Text size="xs" muted>
        {label}
      </Text>
      <Heading level={2}>
        <Text tone={tone}>{String(n)}</Text>
      </Heading>
    </Box>
  )
}
const size = (n: number) => (n / 1024).toFixed(1) + ' KiB'
function content(s: Board) {
  const p = read(page),
    q = read(query).trim().toLowerCase(),
    max = read(count)
  const match = (...v: string[]) => v.join(' ').toLowerCase().includes(q)
  const locals = s.fleet.filter((b) => !b.server && b.prose),
    autos = s.routines.filter((r) => r.bot)
  const b = locals.find((x) => x.id === read(bot)) ?? locals[0],
    r = autos.find((x) => x.id === read(routine)) ?? autos[0]
  if (p === 'Adoption')
    return insights(s, () => {
      reset()
      beginHandoff()
      set(page, 'Plan')
    })
  if (p === 'Plan')
    return workbench(s, (enabled) =>
      run(async () => {
        const result = await plugin.request('sharedEpisodes', { enabled })
        set(board, await plugin.request('fleet'))
        if (result.enabled !== enabled) throw Error('Refresh the local workspace and try again.')
      }),
    )
  if (p === 'Manage')
    return (
      <Stack gap="md">
        {s.policy && (
          <Stack gap="sm">
            <Heading level={3}>Automatic prompts</Heading>
            <Text muted>
              Terminal launches and orchestration only. Personal prompts stay unchanged.
            </Text>
            {(
              [
                'contract',
                'leanAdvice',
                'launchTrace',
                'protectVerification',
                'handoffGuard',
                'mediaGuard',
              ] as const
            ).map(
              (key) => (
                <Row key={key} justify="between" wrap>
                  <Text>
                    {key === 'contract'
                      ? 'Task contract'
                      : key === 'leanAdvice'
                        ? 'Lean advice (needs contract)'
                        : key === 'launchTrace'
                          ? 'Launch trace'
                          : key === 'handoffGuard'
                            ? 'Short dispatch guard (launch + handoff + spec, 1.6 KiB)'
                            : key === 'mediaGuard'
                              ? 'Review image guard (PNG & burst bloat)'
                              : 'Verification test guard'}
                  </Text>
                  <Button
                    size="sm"
                    variant="outline"
                    onPress={() => propose('policy', key, String(!s.policy![key]))}
                  >
                    {s.policy![key] ? 'Disable' : 'Enable'}
                  </Button>
                </Row>
              ),
            )}
            <Text muted size="xs">
              {s.stats.contracts ?? 0} injected · {s.stats.traces ?? 0} traced this worker
            </Text>
            <Text muted size="xs">
              With Task contract on, use [brief] once or enable Lean advice here. Review the trial
              first. Bot Chat is separate.
            </Text>
            <Separator />
          </Stack>
        )}
        <Heading level={3}>Local changes</Heading>
        <Text muted>Preview first. Confirm once within 60 seconds.</Text>
        {b && (
          <Stack gap="sm">
            <Select
              label="Bot"
              value={b.id}
              options={locals.map((x) => ({ value: x.id, label: x.name }))}
              onChange={(v) => {
                reset()
                set(bot, v)
                set(profile, 'evidence')
              }}
            />
            <Select
              label="MCP profile"
              value={read(profile)}
              options={options(Object.keys(toolProfiles))}
              onChange={(v) => {
                reset()
                set(profile, v as ToolProfile)
              }}
            />
            <Text size="sm">{toolProfiles[read(profile)].join(' · ')}</Text>
            <Text muted size="xs">
              {read(profile) === 'full'
                ? 'Includes local fleet, prose audit and inbox access.'
                : toolProfiles[read(profile)].includes('bot_ketchup')
                  ? 'Includes local inbox status and item numbers.'
                  : read(profile) === 'verification'
                    ? 'Workspace policy and blind episode metadata.'
                    : toolProfiles[read(profile)].includes('checkpoint_propose')
                      ? 'Workspace policy and episode state.'
                      : toolProfiles[read(profile)].includes('policy_check')
                        ? 'Can read workspace policy.'
                        : 'Uses supplied data only.'}{' '}
              Skills are reviewed separately.
            </Text>
            <Row gap="xs" wrap>
              <Button
                size="sm"
                variant="outline"
                onPress={() => propose('attach', b.id, read(profile))}
              >
                Preview MCP
              </Button>
              <Button size="sm" variant="ghost" onPress={() => propose('detach', b.id)}>
                Detach MCP
              </Button>
            </Row>
            <Select
              label="Role kit"
              options={options(['all', ...Object.keys(kits)])}
              value={read(kit)}
              onChange={(v) => {
                reset()
                set(kit, v)
                set(skill, v === 'all' ? 'poteto-bot-core' : kits[v as keyof typeof kits][0])
              }}
            />
            <Select
              label="Shared skill"
              value={read(skill)}
              options={options(
                read(kit) === 'all'
                  ? Object.keys(skills)
                  : [...kits[read(kit) as keyof typeof kits]],
              )}
              onChange={(v) => {
                reset()
                set(skill, v)
              }}
            />
            <Row wrap>
              <Button onPress={() => propose('sync', b.id, read(skill))}>Preview sync</Button>
              <Button variant="outline" onPress={() => propose('rollback', b.id, read(skill))}>
                Roll back
              </Button>
            </Row>
            <Input
              label="Forget a fact"
              placeholder="Exact MEMORY.md line"
              value={read(fact)}
              onChange={(v) => {
                set(preview, null)
                set(fact, v)
              }}
            />
            <Button
              variant="outline"
              disabled={!read(fact)}
              onPress={() => propose('forget', b.id, read(fact))}
            >
              Preview forget
            </Button>
            <Separator />
            <Heading level={3}>Routing profiles</Heading>
            <Text muted>
              {s.routes.join(' · ') || 'Set model and effort per role in plugin settings.'}
            </Text>
            {s.bias.map((x, i) => (
              <Text key={String(i)} tone="warning">
                {x}
              </Text>
            ))}
            <Select
              label="Role"
              options={options(roles)}
              value={read(role)}
              onChange={(v) => {
                reset()
                set(role, v)
              }}
            />
            <Button variant="outline" onPress={() => propose('bot', b.id, read(role))}>
              Preview bot route
            </Button>
            {r && (
              <Stack>
                <Select
                  label="Bot routine"
                  options={autos.map((x) => ({ value: x.id, label: x.name }))}
                  value={r.id}
                  onChange={(v) => {
                    reset()
                    set(routine, v)
                  }}
                />
                <Button variant="outline" onPress={() => propose('routine', r.id, read(role))}>
                  Preview routine route
                </Button>
              </Stack>
            )}
          </Stack>
        )}
        <Separator />
        <Heading level={3}>Offer a specialist</Heading>
        <Text muted>
          Requires Bot Chat. Only the owner can accept. If unavailable, use the preview command in
          Bot Chat.
        </Text>
        <Row wrap gap="xs">
          {Object.keys(templates).map((t) => (
            <Button key={t} variant="outline" size="sm" onPress={() => propose('offer', t)}>
              {t}
            </Button>
          ))}
        </Row>
        <Separator />
        <Heading level={3}>Project memory</Heading>
        <Text muted size="sm">
          {s.memoryMeta
            ? (s.memoryMeta.configured
                ? 'Hindsight ' + s.memoryMeta.endpointMode
                : 'Endpoint unconfigured') +
              ' · ' +
              s.memoryMeta.totals.activeBlocks +
              ' active blocks · ' +
              s.memoryMeta.totals.pendingProposals +
              ' proposals · ' +
              s.memoryMeta.totals.pendingCleanup +
              ' pending cleanup'
            : 'Memory store unavailable'}
        </Text>
        {(s.memoryMeta?.projects ?? []).map((mp) => (
          <Row key={mp.projectId} justify="between" wrap>
            <Text size="sm">
              {mp.label} ({mp.status}) · {mp.activeBlocks} blocks
            </Text>
            <Button
              size="sm"
              variant="outline"
              disabled={mp.status !== 'active'}
              onPress={() => propose('memory_sync', mp.projectId)}
            >
              Preview sync
            </Button>
          </Row>
        ))}
        {(s.memoryMeta?.pendingProposalList ?? []).map((pr) => (
          <Box key={pr.proposalId} background="muted" padding="sm" radius="md" gap="xs">
            <Text size="sm" weight="semibold">
              {pr.authorRole} · rev {pr.sourceRev}
            </Text>
            <Text size="sm">{pr.summary}</Text>
            <Row gap="xs" wrap>
              <Button
                size="sm"
                variant="outline"
                onPress={() => propose('memory_approve', pr.proposalId)}
              >
                Preview approve
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onPress={() => propose('memory_reject', pr.proposalId)}
              >
                Reject
              </Button>
            </Row>
          </Box>
        ))}
        <Select
          label="Revoke target"
          value={read(revokeKind)}
          options={options(['decision', 'document', 'proposal', 'project'])}
          onChange={(v) => set(revokeKind, v as 'document' | 'decision' | 'proposal' | 'project')}
        />
        <Input
          label="Target ID"
          placeholder="decisionId, documentId, proposalId or projectId"
          value={read(revokeId)}
          onChange={(v) => {
            set(preview, null)
            set(revokeId, v)
          }}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={!read(revokeId).trim()}
          onPress={() => propose('memory_revoke', read(revokeKind), read(revokeId).trim())}
        >
          Preview revoke
        </Button>
        <Separator />
        <Heading level={3}>Host health</Heading>
        <Text>
          {s.stats.before} calls · {s.stats.after} completions · {s.stats.loops} repeats ·{' '}
          {s.stats.blocks} blocked · {s.stats.warnings} warnings
        </Text>
        <Text muted>{String(s.stats.last || 'No guard alerts')}</Text>
        <Button
          variant="outline"
          onPress={() => run(async () => set(notice, (await plugin.request('health')).text))}
        >
          Inspect hooks, MCP and cleanup
        </Button>
      </Stack>
    )
  const focus = inboxView(s, !!q, (id) => open('desk', id), read(busy))
  const inbox = focus.items.filter((i) => match(i.name, i.title, i.status, i.decision)),
    fleet = s.fleet.filter((x) => match(x.name, x.agent, x.model, x.server, x.latest)),
    routines = s.routines.filter((x) => match(x.name, x.model, ...x.flags))
  const total = p === 'Inbox' ? inbox.length : p === 'Fleet' ? fleet.length : routines.length
  return (
    <Stack gap="md">
      <Input
        label="Filter"
        type="search"
        labelHidden
        placeholder={'Filter ' + p.toLowerCase() + '…'}
        value={read(query)}
        onChange={(v) => {
          set(query, v)
          set(count, 12)
        }}
      />
      {p === 'Inbox' && (
        <Stack gap="md">
          {focus.banner}
          {(s.pending ?? []).map((x, i) => (
            <Callout key={String(i)} title="Pending ask" tone="warning">
              {x}
            </Callout>
          ))}
          {inbox.slice(0, max).map((i) => (
            <Stack key={i.id} gap="sm">
              <Row justify="between" wrap>
                <Row gap="xs">
                  <Badge
                    tone={
                      i.status === 'needs_you'
                        ? 'warning'
                        : i.status === 'working'
                          ? 'success'
                          : 'neutral'
                    }
                  >
                    {i.status === 'needs_you'
                      ? 'Decision'
                      : i.status === 'working'
                        ? 'Working'
                        : 'Waiting'}
                  </Badge>
                  <Text weight="medium">{i.name}</Text>
                  <Text muted size="xs">
                    #{i.number}
                  </Text>
                </Row>
                <RelativeTime at={i.at} muted />
              </Row>
              <Text weight="semibold">{i.title}</Text>
              {i.decision && <Text muted>{i.decision}</Text>}
              <Row wrap>
                {i.chat && (
                  <Button
                    icon="open-external"
                    size="sm"
                    variant="ghost"
                    onPress={() => open('chat', i.id)}
                  >
                    Open chat
                  </Button>
                )}
                {i.refs.slice(0, 4).map((_, index) => (
                  <Button
                    key={String(index)}
                    size="sm"
                    variant="ghost"
                    onPress={() => open('linked', i.id, index)}
                  >
                    File {index + 1}
                  </Button>
                ))}
                {s.routines.some((x) => x.id === i.automation && x.workspace) && (
                  <Button size="sm" variant="ghost" onPress={() => open('workspace', i.id)}>
                    Workspace
                  </Button>
                )}
              </Row>
              <Separator />
            </Stack>
          ))}
          {s.pending === null && (
            <Text muted size="xs">
              Asks require a Bot Chat context.
            </Text>
          )}
        </Stack>
      )}
      {p === 'Fleet' && (
        <Stack gap="md">
          <Heading level={3}>Policy · {s.policyHash || 'unknown'}</Heading>
          {s.memory?.map((m) => (
            <Text key={m.id} tone={m.conflicts ? 'warning' : 'neutral'}>
              {s.fleet.find((b) => !b.server && b.id === m.id)?.name ?? 'Local bot'} · {m.freshness}{' '}
              · MEMORY.md {m.conflicts} conflicts{' '}
              {m.lines.length ? '· L' + m.lines.join(', L') : ''}
            </Text>
          ))}
          {s.workspace && (
            <Stack>
              <Text>
                AGENTS.md · {size(s.workspace.bytes)} · {s.workspace.counts.duplicate} duplicates
              </Text>
              <Text muted>{s.workspace.findings.join(' · ')}</Text>
              <Button size="sm" onPress={() => open('file', s.workspace!.id)}>
                Open instructions
              </Button>
            </Stack>
          )}
          {fleet.slice(0, max).map((x) => (
            <Stack key={x.server + x.id} gap="sm">
              <Row justify="between" wrap>
                <Heading level={3}>{x.name}</Heading>
                <Badge tone={x.score === null ? 'neutral' : x.score < 85 ? 'warning' : 'success'}>
                  {x.score === null ? 'Unscored' : x.score + ' / 100'}
                </Badge>
              </Row>
              <Text>
                {x.server || s.assignments?.find((a) => a.id === x.id)?.role || 'Local'} ·{' '}
                {x.paused === null ? 'Unknown' : x.paused ? 'Paused' : 'Enabled'} · {x.chats ?? '—'}{' '}
                chats
              </Text>
              <Text muted>
                {x.agent} · {x.model || 'Model unknown'} · {x.effort || 'Effort unknown'}
              </Text>
              {x.prose && (
                <Stack gap="xs">
                  <Text tone={x.prose.over ? 'warning' : 'neutral'}>
                    {size(x.prose.bytes)} / {size(s.budget)} · {x.prose.skills} skills ·{' '}
                    {x.prose.backups} backups
                  </Text>
                  {x.prose.resident && (
                    <Text muted size="sm">
                      Resident{' '}
                      {x.prose.resident.residentBytes === null
                        ? 'unknown'
                        : size(x.prose.resident.residentBytes)}{' '}
                      · {x.prose.resident.topics} topic files
                    </Text>
                  )}
                  {!!x.prose.resident?.covered && (
                    <Text tone="warning" size="sm">
                      {x.prose.resident.covered} possible topic copies · review MEMORY.md L
                      {x.prose.resident.reviewLines.join(', L')}
                    </Text>
                  )}
                  {x.prose.resident?.partial && (
                    <Text muted size="xs">
                      Partial topic scan
                    </Text>
                  )}
                  <Text>
                    Tidy · {x.latest} · {x.errors ?? '—'} past errors
                  </Text>
                  <Text muted>
                    {x.prose.counts.duplicate} duplicate hints · {x.prose.counts.expired} expiry
                    hints · {x.prose.counts.mechanical} rules · {x.prose.counts.judgment} judgment
                    candidates · {x.prose.skipped} missing
                  </Text>
                  {x.prose.findings.length > 0 && (
                    <Text muted size="sm">
                      {x.prose.findings.slice(0, 4).join(' · ')}
                    </Text>
                  )}
                  <Row wrap>
                    <Button
                      size="sm"
                      variant="ghost"
                      onPress={() =>
                        set(
                          notice,
                          JSON.stringify(
                            {
                              files: x.prose?.files,
                              counts: x.prose?.counts,
                              plan: x.prose?.findings,
                            },
                            null,
                            2,
                          ).slice(0, 15000),
                        )
                      }
                    >
                      Audit detail
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onPress={() =>
                        run(async () =>
                          set(
                            notice,
                            x.name + '\n' + (await plugin.request('activity', { bot: x.id })).text,
                          ),
                        )
                      }
                    >
                      Tools &amp; recent chats
                    </Button>
                  </Row>
                </Stack>
              )}
              <Separator />
            </Stack>
          ))}
        </Stack>
      )}
      {p === 'Routines' && (
        <Stack>
          {routines.slice(0, max).map((x) => (
            <Stack key={x.id} gap="sm">
              <Heading level={3}>{x.name}</Heading>
              <Text muted>
                {s.fleet.find((b) => !b.server && b.id === x.bot)?.name || 'Workspace routine'}
              </Text>
              <Text>
                {x.enabled ? 'Enabled' : 'Paused'} · {x.model || 'Default'} {x.effort}
              </Text>
              <Text tone={x.schedule && !x.gate ? 'warning' : 'neutral'}>
                {x.gate ? 'Precheck · ' : ''}
                {x.flags.join(' · ') || 'No flags'}
              </Text>
              {x.plans.map((t) => (
                <Text key={t} muted>
                  {t}
                </Text>
              ))}
              {x.workspace && (
                <Button size="sm" variant="ghost" onPress={() => open('workspace', x.id)}>
                  Open workspace
                </Button>
              )}
              <Separator />
            </Stack>
          ))}
        </Stack>
      )}
      {!total && (
        <EmptyState
          title={
            q
              ? 'No matches'
              : s.missing.includes('bot-items') && p === 'Inbox'
                ? 'Item store unavailable'
                : 'Nothing to show'
          }
          icon="search"
        />
      )}
      {total > max && (
        <Button variant="outline" onPress={() => set(count, max + 12)}>
          Show more
        </Button>
      )}
    </Stack>
  )
}
export default function Panel() {
  const s = read(board),
    ticket = read(preview)
  return (
    <Stack gap="md">
      <Row justify="between">
        <Heading>BotStack</Heading>
        <Row gap="xs">
          {read(busy) ? (
            <Text muted>Reading…</Text>
          ) : (
            s && read(page) !== 'Adoption' && <RelativeTime at={s.at} muted />
          )}
          <IconButton
            icon="refresh"
            label="Refresh"
            variant="ghost"
            disabled={read(busy)}
            onPress={() => (read(page) === 'Adoption' && s ? refreshInsights() : load())}
          />
        </Row>
      </Row>
      {s && read(page) !== 'Adoption' && (
        <Grid columns={3} gap="sm">
          {metric('Decisions', s.needs ?? '—', 'warning')}
          {metric('Bots', s.fleet.length, 'accent')}
          {metric('Over budget', s.over, 'neutral')}
        </Grid>
      )}
      <Grid columns={3} gap="xs">
        {['Inbox', 'Fleet', 'Plan', 'Adoption', 'Routines', 'Manage'].map((x) => (
          <Button
            key={x}
            size="sm"
            variant={read(page) === x ? 'solid' : 'ghost'}
            onPress={() => {
              reset()
              set(page, x)
              if (x === 'Adoption') return refreshInsights()
              set(query, '')
              set(count, 12)
            }}
          >
            {x}
          </Button>
        ))}
      </Grid>
      {read(error) && (
        <Callout tone="danger" title="Request failed">
          {read(error)}
        </Callout>
      )}
      {s && (s.unreachable > 0 || s.missing.some((x) => x !== 'bot asks')) && (
        <Callout tone="warning" title="Partial snapshot">
          {s.missing.join(', ')} · {s.unreachable} unreachable
        </Callout>
      )}
      {read(notice) && (
        <Stack>
          <CodeView wrap code={read(notice)} />
          <Button size="sm" onPress={reset}>
            Dismiss
          </Button>
        </Stack>
      )}
      {ticket ? (
        <Stack>
          <Heading level={3}>Review change</Heading>
          <CodeView wrap code={ticket.diff} />
          <Row>
            <Button disabled={read(busy)} onPress={() => confirm(ticket.ticket)}>
              Confirm
            </Button>
            <Button variant="outline" onPress={reset}>
              Cancel
            </Button>
          </Row>
        </Stack>
      ) : s ? (
        content(s)
      ) : (
        <Text muted>{read(busy) ? 'Loading fleet…' : 'Refresh to retry.'}</Text>
      )}
    </Stack>
  )
}
