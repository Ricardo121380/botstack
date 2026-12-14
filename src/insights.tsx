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
import type { History } from './history'
const data = atom<Adoption | null>(null),
  history = atom<History | null>(null),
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
                  {u.totalReads} skill reads · {u.calls} calls ·{' '}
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
        Completed skill reads and recorded BotStack calls only. Missing events are possible. Failed
        % excludes unresolved calls. A blocked verdict can be a successful tool call.
      </Text>
    </Stack>
  )
}
export function insights(s: Board) {
  const busy = read(loading),
    which = read(mode),
    report = read(data),
    scores = read(history)
  return (
    <Stack gap="sm">
      <Row wrap gap="xs" justify="between">
        <Row gap="xs">
          {['Usage', 'Quality'].map((k) => (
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
        : scores && scorecard(scores)}
      {!busy && (read(problem) || (report?.offline && which === 'Usage')) && (
        <Button variant="outline" onPress={refreshInsights}>
          Retry
        </Button>
      )}
    </Stack>
  )
}
