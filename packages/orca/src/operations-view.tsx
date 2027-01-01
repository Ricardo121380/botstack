import {
  atom,
  read,
  set,
  plugin,
  Box,
  Row,
  Stack,
  Button,
  Text,
  Badge,
  Heading,
  Callout,
  RelativeTime,
  Separator,
  Collapsible,
} from 'orca'
import type { Board } from './protocol'
import { precheckSavings, type Flow, type RunCosts } from './operations'
import type { WindowDays } from './adoption'

const all = atom(false)
export function inboxView(
  s: Board,
  filtered: boolean,
  focus: (id: string) => void,
  disabled: boolean,
) {
  const groups = s.assignments ?? []
  const front = groups.filter((g) => g.lane === 'front')
  const back = new Set(groups.filter((g) => g.lane !== 'front').map((g) => g.id))
  const names = front
    .flatMap((g) => {
      const entry = s.fleet.find((b) => !b.server && b.id === g.id)
      return entry ? [{ name: entry.name, id: g.id, role: g.role }] : []
    })
    .sort((a, b) => Number(b.role === 'coordinator') - Number(a.role === 'coordinator'))
  const items =
    filtered || read(all) || !names.length
      ? s.inbox
      : s.inbox.filter((i) => i.status !== 'working' || !back.has(i.owner))
  const hidden = s.inbox.length - items.length
  const pendingProposals = s.memoryMeta?.totals.pendingProposals ?? 0
  const banner = names.length ? (
    <Box background="muted" padding="sm" gap="xs" radius="md">
      <Row justify="between" wrap>
        <Text weight="semibold">Front desk</Text>
        {(!!hidden || read(all)) && !filtered && (
          <Button variant="ghost" size="sm" onPress={() => set(all, !read(all))}>
            {read(all) ? 'Focus' : 'Show ' + hidden + ' more'}
          </Button>
        )}
      </Row>
      <Row gap="xs" wrap>
        {names.map((g) => (
          <Button
            disabled={disabled}
            key={g.id}
            variant="outline"
            size="sm"
            onPress={() => focus(g.id)}
          >
            {g.name}
          </Button>
        ))}
      </Row>
      <Text size="xs" muted>
        Open a home chat. Decisions and waits stay visible.
        {pendingProposals > 0
          ? ' · ' + pendingProposals + ' memory proposal' + (pendingProposals === 1 ? '' : 's') + ' in Manage'
          : ''}
      </Text>
    </Box>
  ) : null
  return { items, banner }
}
const report = atom<Flow | null>(null),
  receipt = atom<RunCosts | null>(null),
  pending = atom(false),
  problem = atom(false)
export async function refreshFlow(days: WindowDays) {
  set(receipt, null)
  set(problem, false)
  set(report, null)
  set(report, await plugin.request('flow', { days }))
}
async function readCosts(current: Flow) {
  if (read(pending)) return
  set(pending, true)
  set(problem, false)
  try {
    const v = await plugin.request('runCosts', { days: current.days })
    if (read(report)?.at === current.at && read(report)?.days === current.days) set(receipt, v)
  } catch {
    if (read(report)?.at === current.at) set(problem, true)
  } finally {
    set(pending, false)
  }
}
export function flowCard(s: Board, days: WindowDays) {
  const x = read(report),
    r = read(receipt)
  if (!x || x.days !== days) return null
  const name = (id: string) => s.fleet.find((b) => !b.server && b.id === id)?.name ?? 'Local bot'
  const mail = x.missing.includes('Handoff journal'),
    items = x.missing.includes('Item history')
  return (
    <Stack gap="md">
      <Row justify="between" wrap>
        <Heading level={3}>Team activity</Heading>
        <RelativeTime at={x.at} muted />
      </Row>
      {!!x.missing.length && (
        <Callout tone="warning" title="Partial coverage">
          {x.missing.join(' · ')}
        </Callout>
      )}
      {!x.members.length ? (
        <Text muted>No local bots available.</Text>
      ) : (
        <Stack gap="sm">
          {!items && (
            <Box background="muted" padding="sm" radius="md" gap="xs">
              <Text weight="semibold">
                {x.answers} owner replies · {x.decisions} asks
              </Text>
              {x.decisions > 0 && x.questions !== undefined && (
                <Text muted size="sm">
                  {x.questions} recorded questions · {x.batched ?? 0} multi-question asks
                  {!!x.unmeasuredAsks && ' · ' + x.unmeasuredAsks + ' unknown sizes'}
                </Text>
              )}
              <Text muted>
                {x.answeredCards ?? '—'} cards with replies · {x.finished} done ·{' '}
                {x.reopened ?? '—'} reopened
              </Text>
            </Box>
          )}
          {!mail && (
            <Box background="muted" padding="sm" radius="md" gap="xs">
              <Text weight="semibold">
                {x.handoffs} handoffs · {x.chains} threads
              </Text>
              <Text>
                {x.unanswered} unanswered · {x.pending} unresolved
              </Text>
              <Text muted>
                Median reply {x.replySeconds === null ? 'unknown' : x.replySeconds + 's'} ·{' '}
                {x.repeat} repeats within 2m
              </Text>
              {x.longest && (
                <Text muted>
                  Longest reply · {name(x.longest.roleId)} · {Math.ceil(x.longest.seconds / 60)} min
                </Text>
              )}
              <Text muted>
                Median length {x.medianChars ?? 'unknown'} chars · {x.retained} retained · {x.long}{' '}
                over 4k
              </Text>
              {x.medianBytes != null && (
                <Text muted>
                  UTF-8 median {x.medianBytes} B · p95 {x.p95Bytes ?? '—'} B · {x.over1600 ?? 0}{' '}
                  over 1.6 KiB
                </Text>
              )}
              {x.wakeup && x.wakeup.coverage === 'observed' && (
                <Text tone={x.wakeup.unawakened ? 'warning' : 'neutral'}>
                  Front-desk wake-ups · {x.wakeup.coordinatorWoken}/{x.wakeup.backgroundReturns}{' '}
                  woken · {x.wakeup.unawakened} stalled
                  {x.wakeup.medianWakeSeconds != null
                    ? ' · median ' + x.wakeup.medianWakeSeconds + 's'
                    : ''}
                </Text>
              )}
              {x.receiverReads && x.receiverReads.coverage === 'observed' && (
                <Text muted>
                  Receiver file reads · {x.receiverReads.totalReads} across{' '}
                  {x.receiverReads.sessions} runs (median {x.receiverReads.medianPerSession ?? '—'})
                  {x.receiverReads.partial ? ' · partial' : ''}
                </Text>
              )}
            </Box>
          )}
          <Text size="xs" muted>
            Counts are separate. A repeat may be planned. One owner reply can cover several
            questions.
          </Text>
          {x.workload && (
            <Stack gap="xs">
              <Heading level={3}>Work linked to cards</Heading>
              <Text>
                {x.workload.matched}/{x.workload.linked} traced · {x.workload.cards} cards
                {x.workload.partial ? ' · partial' : ''}
              </Text>
              <Text muted>
                {x.workload.completed} completed · {x.workload.failed} failed · {x.workload.pending}{' '}
                open · {x.workload.retries} retries
              </Text>
              {x.workload.review.slice(0, 3).map((c) => (
                <Text key={c.owner + '-' + c.number} size="sm">
                  {name(c.owner)} #{c.number} · {c.replies} replies · {c.failed} failed ·{' '}
                  {c.retries} retries
                </Text>
              ))}
              <Text muted size="xs">
                Most retries first. Explicit dispatch links only. A retry can succeed.
              </Text>
            </Stack>
          )}
          <Row justify="between" wrap>
            <Heading level={3}>Automation usage</Heading>
            <Button
              variant="outline"
              size="sm"
              disabled={read(pending)}
              onPress={() => readCosts(x)}
            >
              {read(pending) ? 'Reading…' : 'Read runs'}
            </Button>
          </Row>
          {read(problem) && <Text tone="warning">Run history unavailable. Refresh to retry.</Text>}
          {r && (() => {
            const savings = precheckSavings(r)
            return (
            <Stack gap="xs">
              <Text tone={r.partial ? 'warning' : 'neutral'}>
                {r.known}/{r.runs} with usage · {r.skipped} precheck skips
                {savings.skipRate !== null ? ' (' + savings.skipRate + '%)' : ''} · {r.failed}{' '}
                dispatch failures{r.partial ? ' · partial' : ''}
              </Text>
              <Text>
                {r.known ? r.tokens.toLocaleString() + ' known tokens' : 'Token count unknown'} ·{' '}
                {r.costed
                  ? '$' + r.estimatedUsd.toFixed(4) + ' estimated for ' + r.costed + ' runs'
                  : 'Cost unknown'}
                {savings.estimatedSavedTokens !== null
                  ? ' · ~' + savings.estimatedSavedTokens.toLocaleString() + ' tokens saved by precheck'
                  : ''}
              </Text>
              {r.groups?.slice(0, 8).map((g, i) => (
                <Stack gap="xs" key={String(i)}>
                  <Text size="sm" weight="semibold">
                    {g.owner ? name(g.owner) : 'Unknown'} ·{' '}
                    {g.workspace ? 'Workspace ' + g.workspace : 'Workspace unknown'}
                  </Text>
                  <Text muted size="sm">
                    {g.known}/{g.runs} ·{' '}
                    {g.known ? g.tokens.toLocaleString() + ' tokens' : 'usage unknown'} ·{' '}
                    {g.costed ? '$' + g.estimatedUsd.toFixed(4) + ' estimate' : 'cost unknown'}
                  </Text>
                </Stack>
              ))}
              <Text size="xs" muted>
                Top groups by known tokens. Grouped by current bot and run workspace. Local
                automation runs only. Missing usage is excluded. Chat context is separate.
              </Text>
            </Stack>
            )
          })()}
          <Separator />
          <Collapsible title="Activity by bot">
            {x.members.map((m) => {
              const g = s.assignments?.find((a) => a.id === m.id)
              return (
                <Stack key={m.id} gap="xs">
                  <Row justify="between" wrap>
                    <Text weight="semibold">
                      {s.fleet.find((b) => !b.server && b.id === m.id)?.name ?? 'Local bot'}
                    </Text>
                    <Badge>{g?.lane ?? 'Unmapped'}</Badge>
                  </Row>
                  {!items && (
                    <Text muted>
                      {m.answers} replies · {m.decisions} asks · {m.deliveries} done
                      {m.medianSeconds != null ? ' · median ' + m.medianSeconds + 's' : ''}
                    </Text>
                  )}
                  {!mail && (
                    <Text tone={m.missing || m.overdue ? 'warning' : 'neutral'}>
                      {m.handoffs} sent · {m.received} received · {m.missing} unanswered ·{' '}
                      {m.overdue} over 1h
                    </Text>
                  )}
                </Stack>
              )
            })}
          </Collapsible>
        </Stack>
      )}
    </Stack>
  )
}
