import {
  atom,
  read,
  set,
  plugin,
  Box,
  Row,
  Heading,
  Badge,
  Button,
  Text,
  Stack,
  RelativeTime,
  EmptyState,
  Callout,
  Separator,
  Collapsible,
  Input,
} from 'orca'
import { refreshFlow, flowCard } from './operations-view'
import type { Board } from './protocol'
import type { Adoption, WindowDays } from './adoption'
import type { Ledger } from '@botstack/core/ledger'
import type { History } from '@botstack/core/quality-history'
import type { Setup } from './readiness'
import { toolProfiles } from '@botstack/core/profiles'
const data = atom<Adoption | null>(null),
  ready = atom<Setup[] | null>(null),
  history = atom<History | null>(null),
  costs = atom<Ledger | null>(null),
  loading = atom(false),
  problem = atom(''),
  days = atom<WindowDays>(7),
  mode = atom('activityView', 'Usage', { persist: 'plugin' }),
  filter = atom(''),
  pageSize = atom(12)
export async function refreshInsights() {
  if (read(loading)) return
  set(loading, true)
  set(problem, '')
  try {
    if (read(mode) === 'Usage') set(data, await plugin.request('adoption', { days: read(days) }))
    else if (read(mode) === 'Flow') await refreshFlow(read(days))
    else if (read(mode) === 'Setup') {
      set(ready, null)
      set(ready, await plugin.request('readiness'))
    } else if (read(mode) === 'Budget') set(costs, await plugin.request('budget'))
    else set(history, await plugin.request('quality'))
  } catch {
    set(problem, 'Could not refresh. Check the local data source and retry.')
  } finally {
    set(loading, false)
  }
}
function setupSummary(s: Board, rows: Setup[]) {
  const visible = s.fleet.filter((b) => !b.server)
  const group = visible.map((b) => {
    const matches = rows.filter((r) => r.id === b.id)
    return { name: b.name, id: b.id, row: matches.length === 1 ? matches[0] : undefined }
  })
  const count = group.filter(({ row }) => row?.state === 'own').length
  const labels = {
    own: 'Registered',
    inherited: 'Inherited',
    unlisted: 'Not listed',
    unverified: 'Unverified',
    issue: 'Check setup',
    unknown: 'Unknown',
  }
  if (!visible.length) return <EmptyState title="No local bots" icon="search" />
  return (
    <Stack gap="md">
      <Box radius="md" padding="md" gap="xs" background="muted">
        <Heading level={3}>Local setup</Heading>
        <Text weight="semibold">
          {count} of {visible.length} with a matching MCP command
        </Text>
        <Text muted size="sm">
          Setup checks registration and skill files. Usage shows observed calls.
        </Text>
      </Box>
      {group.map(({ name, id, row }) => (
        <Stack key={id} gap="xs">
          <Row wrap justify="between">
            <Text weight="semibold">{name}</Text>
            <Badge
              tone={
                row?.state === 'own' ? 'success' : row?.state === 'unlisted' ? 'neutral' : 'warning'
              }
            >
              {labels[row?.state ?? 'unknown']}
            </Badge>
          </Row>
          {row?.profile && (
            <Text size="sm">
              MCP · {row.profile} ·{' '}
              {toolProfiles[row.profile].length === 1
                ? '1 tool'
                : toolProfiles[row.profile].length + ' tools'}
            </Text>
          )}
          {row?.profile && (
            <Text muted size="xs">
              {toolProfiles[row.profile].join(' · ')}
            </Text>
          )}
          {row && row.matched.length > 0 && (
            <Text size="sm">Skills · {row.matched.join(' · ')}</Text>
          )}
          {row && !row.matched.length && row.state !== 'unknown' && (
            <Text muted size="sm">
              No matching bundled skills
            </Text>
          )}
          {row && row.modified.length > 0 && (
            <Text tone="warning" size="sm">
              Review local differences · {row.modified.join(' · ')}
            </Text>
          )}
          <Separator />
        </Stack>
      ))}
      <Text muted size="xs">
        Review changes in Manage. Start a fresh chat to check adoption. Remote bots are outside this
        scan.
      </Text>
    </Stack>
  )
}
function scorecard(s: History) {
  const current = s.entries[0]
  return (
    <Stack gap="md">
      {s.ignored > 0 && (
        <Callout title="Invalid receipts skipped" tone="warning">
          {s.ignored} excluded from comparisons.
        </Callout>
      )}
      {!current ? (
        <EmptyState
          icon="bar-chart-3"
          title="No blind trials recorded"
          description="Run the opt-in trial and record its scores. See docs/ADOPTION.md."
        />
      ) : (
        <Stack gap="md">
          <Row justify="between" wrap>
            <Heading level={3}>Blind review</Heading>
            <Badge tone={s.regression || current.reasons.length ? 'warning' : 'success'}>
              {s.regression ? 'Regression' : current.reasons.length ? 'Review' : 'Candidate'}
            </Badge>
          </Row>
          <Text muted>
            {current.pairs} matched tasks · {current.author} → {current.judge} · two orders
          </Text>
          {current.results.map((r, i) => (
            <Stack key={r.arm} gap="xs">
              <Row wrap justify="between">
                <Text weight="semibold">{['No skills', 'Skills only', 'Skills + MCP'][i]}</Text>
                <Text weight="medium">{r.mean} / 100</Text>
              </Row>
              <Text muted size="sm">
                {r.tokens === null
                  ? 'Usage unavailable'
                  : Math.round(r.tokens).toLocaleString() + ' tokens / answer'}{' '}
                · {r.orderGap} pt order gap
              </Text>
              <Text muted size="sm">
                {r.reads} skill reads · {r.calls} calls across {r.used}/{r.n} runs
              </Text>
              <Separator />
            </Stack>
          ))}
          <Text>
            {s.delta === null
              ? 'No previous matching trial'
              : (s.delta > 0 ? '+' : '') + s.delta + ' pt vs previous matching trial'}
          </Text>
          {current.reasons.map((reason) => (
            <Text key={reason} tone="warning">
              {reason}
            </Text>
          ))}
          <Text muted size="xs">
            Scores describe these fixtures. No production approval or background model calls.
          </Text>
          <Collapsible title="Trial history">
            {s.entries.map((e) => (
              <Stack gap="xs" key={e.protocol}>
                <Row wrap justify="between">
                  <RelativeTime at={e.at} />
                  <Text>{e.results[2].mean} / 100</Text>
                </Row>
                <Text muted size="xs">
                  {e.author} → {e.judge} · {e.protocol.slice(0, 10)}
                </Text>
              </Stack>
            ))}
          </Collapsible>
        </Stack>
      )}
    </Stack>
  )
}
function budgetCard(s: Board, report: Ledger) {
  const v = report.latest
  const local = s.fleet.filter((b) => !b.server && b.prose)
  const bytes = local.reduce((sum, b) => sum + b.prose!.bytes, 0)
  const flagged = local.filter((b) => b.prose!.over).sort((a, b) => b.prose!.bytes - a.prose!.bytes)
  return (
    <Stack gap="md">
      {report.ignored > 0 && (
        <Callout tone="warning" title="Check the ledger">
          {report.ignored} invalid receipts skipped. The gate requires review.
        </Callout>
      )}
      {v ? (
        <Stack gap="sm">
          <Row justify="between" wrap>
            <Heading level={3}>Token budget</Heading>
            <Badge tone={report.ignored || v.reasons.length ? 'warning' : 'success'}>
              {report.ignored || v.reasons.length ? 'Review' : 'Candidate'}
            </Badge>
          </Row>
          <Box background="muted" radius="md" padding="md" gap="xs">
            <Text weight="semibold">
              {v.saving === null
                ? 'Usage unavailable'
                : v.saving === 0
                  ? 'Same token count as full'
                  : Math.abs(v.saving) +
                    '% ' +
                    (v.saving < 0 ? 'more' : 'fewer') +
                    ' tokens vs full'}
            </Text>
            <Text muted size="sm">
              {v.groups[1].n} matched tasks · {v.author} → {v.judge}
            </Text>
            <Text muted size="sm">
              Two orders · Lower score on {v.losses} of {v.groups[1].n} tasks
            </Text>
          </Box>
          {v.groups.map((g, i) => (
            <Stack gap="xs" key={g.arm}>
              <Row wrap justify="between">
                <Text weight="semibold">{['No assets', 'Lean advice', 'Skills + MCP'][i]}</Text>
                <Text>{g.mean} / 100</Text>
              </Row>
              <Text>
                {g.tokens === null
                  ? 'Usage unavailable'
                  : Math.round(g.tokens).toLocaleString() + ' tokens / answer'}
              </Text>
              <Text muted size="sm">
                Skill reads {g.reads} · Schema reads {g.schemas} · Calls {g.calls}
              </Text>
              <Separator />
            </Stack>
          ))}
          {v.reasons.map((r) => (
            <Text tone="warning" key={r}>
              {r}
            </Text>
          ))}
          <Text size="xs" muted>
            Isolated trial · author totals only. Target ≥20% savings with quality checks. No live
            billing data.
          </Text>
        </Stack>
      ) : (
        <EmptyState
          icon="bar-chart-3"
          title="No budget trial recorded"
          description="Run the opt-in holdout and record the result. See docs/BUDGET.md."
        />
      )}
      <Stack gap="xs">
        <Heading level={3}>Automatic prompts</Heading>
        <Text>
          {s.stats.lean ?? 0} lean · {s.stats.avoided ?? 0} header bytes avoided
        </Text>
        <Text size="xs" muted>
          Current worker only. Preview in Plan. Enable for new launches in Manage.
        </Text>
      </Stack>
      <Stack gap="xs">
        <Heading level={3}>Local prose</Heading>
        <Text>
          {local.length
            ? bytes.toLocaleString() +
              ' bytes · ' +
              local.length +
              ' measured · ' +
              flagged.length +
              ' over budget'
            : 'No local measurements'}
        </Text>
        {flagged.slice(0, 4).map((b) => (
          <Row wrap key={b.id} justify="between">
            <Text>{b.name}</Text>
            <Text tone="warning">{b.prose!.bytes.toLocaleString()} B</Text>
          </Row>
        ))}
        <Text muted size="xs">
          Files on disk. Review duplicates and expiry in Fleet before pruning. No changes applied
          here.
        </Text>
      </Stack>
    </Stack>
  )
}
function contextSummary(title: string, stats: Adoption['rows'][number]['context']) {
  if (!stats) return null
  return (
    <Text size="xs" muted>
      {title} · median {stats.median.toLocaleString()} · peak {stats.peak.toLocaleString()} ·{' '}
      {stats.samples} samples
    </Text>
  )
}
async function reveal(bot: string, ref: string) {
  if (read(loading)) return
  set(loading, true)
  set(problem, '')
  try {
    const result = await plugin.request('openContextChat', { bot, ref })
    if (!result.opened) throw Error()
  } catch {
    set(problem, 'Chat unavailable or changed. Refresh Usage and try again.')
  } finally {
    set(loading, false)
  }
}
function usage(s: Board, report: Adoption, draft: () => void) {
  const term = read(filter).trim().toLowerCase()
  const items = report.rows
    .map((r) => ({
      ...r,
      name: s.fleet.find((b) => !b.server && b.id === r.id)?.name ?? 'Local bot',
    }))
    .sort((a, b) => (b.usage?.last ?? 0) - (a.usage?.last ?? 0))
  const matched = items.filter((x) =>
    [x.name, ...Object.keys(x.usage?.counts ?? {}), ...Object.keys(x.usage?.reads ?? {})]
      .join(' ')
      .toLowerCase()
      .includes(term),
  )
  if (report.offline)
    return (
      <Callout title="Session store unavailable" tone="warning">
        Usage is unknown. Check Orca compatibility and refresh.
      </Callout>
    )
  const n = items.filter((r) => r.usage !== null).length
  const observed = items.filter((r) => r.usage?.calls).length
  const sum = (key: 'success' | 'failed' | 'pending') =>
    items.reduce((a, r) => a + (r.usage?.[key] ?? 0), 0)
  const limited = items.filter((r) => r.status !== 'ok').length
  const handoff = matched.reduce((count, r) => count + (r.pressure?.handoff ?? 0), 0)
  const prepare = matched.reduce((count, r) => count + (r.pressure?.prepare ?? 0), 0)
  return (
    <Stack gap="md">
      <Box padding="md" gap="xs" radius="md" background="muted">
        <Row wrap justify="between">
          <Heading level={3}>Tool activity</Heading>
          <RelativeTime at={report.at} muted />
        </Row>
        <Text weight="semibold">
          {n ? observed + ' of ' + n + ' reporting bots used BotStack' : 'No reporting bots'}
        </Text>
        {n > 0 && (
          <Text muted>
            {sum('success')} completed · {sum('failed')} failed · {sum('pending')} unresolved
          </Text>
        )}
        <Text muted size="xs">
          Local only · {limited ? limited + ' limited or missing' : 'recorded calls'} · includes
          directed calls
        </Text>
      </Box>
      {handoff + prepare > 0 && (
        <Stack gap="xs">
          <Callout title="Open chats · context" tone="warning">
            {handoff} at a handoff point · {prepare} to prepare. Defaults are 250k or 55% to
            prepare, 350k or 70% to hand off, whichever comes first. Workspace policy may override
            them. No chat is changed.
          </Callout>
          <Button size="sm" variant="outline" onPress={draft}>
            Draft handoff
          </Button>
        </Stack>
      )}
      <Input
        label="Find activity"
        labelHidden
        type="search"
        placeholder="Find a bot, tool or skill…"
        value={read(filter)}
        onChange={(x) => {
          set(filter, x)
          set(pageSize, 12)
        }}
      />
      {matched.slice(0, read(pageSize)).map((r) => {
        const u = r.usage
        return (
          <Stack key={r.id} gap="xs">
            <Row wrap justify="between">
              <Text weight="semibold">{r.name}</Text>
              <Badge
                tone={
                  !u || r.status === 'partial'
                    ? 'warning'
                    : u.failed
                      ? 'danger'
                      : u.calls
                        ? 'success'
                        : 'neutral'
                }
              >
                {!u
                  ? 'Unknown'
                  : r.status === 'partial'
                    ? 'Partial'
                    : u.failed
                      ? 'Failures'
                      : u.calls
                        ? 'Observed'
                        : 'No calls'}
              </Badge>
            </Row>
            {r.snapshots && (
              <Text size="sm" tone={r.snapshots.stale ? 'warning' : 'neutral'}>
                Recent open chats · {r.snapshots.matched} match · {r.snapshots.stale} changed ·{' '}
                {r.snapshots.unknown} unknown
              </Text>
            )}
            {r.snapshots && r.snapshots.stale > 0 && (
              <Text size="xs" muted>
                Changed since load · {r.snapshots.staleSoul} identity · {r.snapshots.staleMemory}{' '}
                memory. Recheck in a fresh chat.
              </Text>
            )}
            {r.workers && (
              <Text size="sm" tone={r.workers.usage.failed ? 'danger' : 'neutral'}>
                Linked work · {r.workers.sessions} sessions · {r.workers.usage.calls}{' '}
                {r.workers.usage.calls === 1 ? 'call' : 'calls'} · {r.workers.usage.failed} failed ·{' '}
                {r.workers.usage.totalReads} skill reads
                {r.workers.partial ? ' · limited' : ''}
              </Text>
            )}
            {r.memory && (
              <Text size="sm" tone={r.memory.conflicts ? 'warning' : 'neutral'}>
                Instructions · {r.memory.freshness} · {r.memory.conflicts} memory conflicts
              </Text>
            )}
            {r.stages && (
              <Text size="xs">
                Installed ·{' '}
                {r.stages.installed === null ? 'unknown' : r.stages.installed ? 'yes' : 'no'} ·
                Discovered · {r.stages.discovered} schema reads · Invoked ·{' '}
                {r.stages.invoked.production} production / {r.stages.invoked.synthetic} synthetic /{' '}
                {r.stages.invoked.unclassified} unclassified · Acked · {r.stages.acked}
              </Text>
            )}
            {r.signals && (
              <Text
                size="xs"
                tone={r.signals.compacted || r.signals.workerHandoff ? 'warning' : 'neutral'}
              >
                Compacted · {r.signals.compacted} including {r.signals.workerCompacted} worker
                events · {r.signals.cliffs} drops · {r.signals.boundary} boundaries ·{' '}
                {r.signals.rewind} rewinds · Workers · {r.signals.workerPrepare} prepare /{' '}
                {r.signals.workerHandoff} handoff {r.signals.partial ? '· limited' : ''}
              </Text>
            )}
            {u ? (
              <Stack gap="xs">
                <Text>
                  {u.totalReads} skill reads · {u.schemaReads} schema reads · {u.calls} calls ·{' '}
                  {u.failureRate === null ? '—' : u.failureRate + '%'} failed
                </Text>
                <Row wrap justify="between">
                  <Text muted size="sm">
                    {r.chats} chats{r.skipped ? ' · gaps in coverage' : ''}
                  </Text>
                  {u.last ? (
                    <RelativeTime at={u.last} muted />
                  ) : (
                    <Text muted size="sm">
                      No last call
                    </Text>
                  )}
                </Row>
                {u.calls + u.totalReads > 0 && (
                  <Collapsible title="Activity details">
                    <Text muted size="sm">
                      {u.failed} failed · {u.pending} unresolved
                    </Text>
                    {[...Object.entries(u.counts), ...Object.entries(u.reads)].map(([k, v]) => (
                      <Row key={k} justify="between" wrap>
                        <Text size="sm">{k}</Text>
                        <Text weight="medium">{v}</Text>
                      </Row>
                    ))}
                  </Collapsible>
                )}
              </Stack>
            ) : (
              <Text muted>Chat evidence unavailable.</Text>
            )}
            {r.pressure && r.pressure.open > 0 && (
              <Text
                size="sm"
                tone={r.pressure.handoff || r.pressure.prepare ? 'warning' : undefined}
              >
                {r.pressure.measured} of {r.pressure.open} open chats measured
                {r.pressure.measured > 0
                  ? ' · ' + r.pressure.handoff + ' handoff · ' + r.pressure.prepare + ' prepare'
                  : ' · pressure unknown'}
              </Text>
            )}
            {!!r.attention?.length && (
              <Collapsible title="Review open chats">
                {r.attention.map((alert) => (
                  <Stack key={alert.ref} gap="xs">
                    <Row wrap justify="between">
                      <Text weight="medium">
                        {alert.action === 'handoff' ? 'Handoff' : 'Prepare'} ·{' '}
                        {alert.tokens.toLocaleString()}
                      </Text>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={read(loading)}
                        onPress={() => reveal(r.id, alert.ref)}
                      >
                        Open chat
                      </Button>
                    </Row>
                    <Row wrap gap="xs">
                      <Text muted size="xs">
                        {alert.kind === 'estimate' ? 'Estimated' : 'Reported'}
                      </Text>
                      <RelativeTime at={alert.at} muted />
                    </Row>
                  </Stack>
                ))}
              </Collapsible>
            )}
            {contextSummary('Reported context', r.reportedContext)}
            {contextSummary('Estimated input context', r.context)}
            {r.pressure && !r.context && !r.reportedContext && (
              <Text size="xs" muted>
                No historical context samples
              </Text>
            )}
            <Separator />
          </Stack>
        )
      })}
      {!matched.length && (
        <EmptyState title={term ? 'No matching activity' : 'No local bots'} icon="search" />
      )}
      {matched.length > read(pageSize) && (
        <Button variant="outline" onPress={() => set(pageSize, read(pageSize) + 12)}>
          Show more
        </Button>
      )}
      <Text muted size="xs">
        Handoff hints use the last completed turn in each recent open chat. Historical peaks include
        closed chats. Context snapshots do not measure billed totals. Main totals exclude linked
        work. Snapshot matches do not establish policy approval. Failed % excludes unresolved calls.
        A blocked verdict can be a successful tool call.
      </Text>
    </Stack>
  )
}
export function insights(s: Board, draft: () => void) {
  const busy = read(loading),
    which = read(mode),
    setup = read(ready),
    report = read(data),
    bill = read(costs),
    scores = read(history)
  return (
    <Stack gap="sm">
      <Row wrap gap="xs" justify="between">
        <Row gap="xs" wrap>
          {['Usage', 'Flow', 'Setup', 'Budget', 'Quality'].map((k) => (
            <Button
              key={k}
              size="sm"
              disabled={busy}
              variant={which === k ? 'outline' : 'ghost'}
              onPress={() => {
                set(mode, k)
                return refreshInsights()
              }}
            >
              {k}
            </Button>
          ))}
        </Row>
        {(which === 'Usage' || which === 'Flow') && (
          <Row gap="xs">
            {([1, 7, 30] as const).map((d) => (
              <Button
                key={String(d)}
                disabled={busy}
                size="sm"
                variant={read(days) === d ? 'outline' : 'ghost'}
                onPress={() => {
                  set(days, d)
                  return refreshInsights()
                }}
              >
                {d + 'd'}
              </Button>
            ))}
          </Row>
        )}
      </Row>
      {read(problem) && (
        <Callout tone="warning" title="Activity unavailable">
          {read(problem)}
        </Callout>
      )}
      {busy && <Text muted>Reading local activity…</Text>}
      {which === 'Usage'
        ? report && report.days === read(days) && usage(s, report, draft)
        : which === 'Flow'
          ? flowCard(s, read(days))
          : which === 'Setup'
            ? setup && setupSummary(s, setup)
            : which === 'Budget'
              ? bill && budgetCard(s, bill)
              : scores && scorecard(scores)}
      {!busy && (read(problem) || (report?.offline && which === 'Usage')) && (
        <Button variant="outline" onPress={refreshInsights}>
          Retry
        </Button>
      )}
    </Stack>
  )
}
