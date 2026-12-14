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
import type { Board } from './protocol'
import type { Adoption, WindowDays } from './adoption'
import type { Ledger } from './ledger'
import type { History } from './history'
const data = atom<Adoption | null>(null),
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
    else if (read(mode) === 'Budget') set(costs, await plugin.request('budget'))
    else set(history, await plugin.request('quality'))
  } catch {
    set(problem, 'Could not refresh. Check the local data source and retry.')
  } finally {
    set(loading, false)
  }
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
function usage(s: Board, report: Adoption) {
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
                <Text size="xs" muted>
                  {r.context
                    ? 'Estimated input context · median ' +
                      r.context.median.toLocaleString() +
                      ' · peak ' +
                      r.context.peak.toLocaleString() +
                      ' · ' +
                      r.context.samples +
                      ' samples'
                    : 'No context estimates'}
                </Text>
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
        Context estimates are snapshots, never billed totals. Read and call counts cover BotStack
        only. Missing events are possible. Failed % excludes unresolved calls. A blocked verdict can
        be a successful tool call.
      </Text>
    </Stack>
  )
}
export function insights(s: Board) {
  const busy = read(loading),
    which = read(mode),
    report = read(data),
    bill = read(costs),
    scores = read(history)
  return (
    <Stack gap="sm">
      <Row wrap gap="xs" justify="between">
        <Row gap="xs">
          {['Usage', 'Budget', 'Quality'].map((k) => (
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
        {which === 'Usage' && (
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
        <Callout tone="warning" title="Refresh failed">
          {read(problem)}
        </Callout>
      )}
      {busy && <Text muted>Reading local activity…</Text>}
      {which === 'Usage'
        ? report && report.days === read(days) && usage(s, report)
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
