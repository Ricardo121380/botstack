import {
  atom,
  read,
  set,
  plugin,
  Stack,
  Text,
  Heading,
  Button,
  Textarea,
  Row,
  Select,
  CodeView,
  Badge,
  Box,
  Separator,
  Callout,
} from 'orca'
import { route, playbooks } from './workflow'
import { checkpoint, fields, type Checkpoint } from './handoff'
import type { Board } from './protocol'
const example = 'Reduce search latency while preserving result order.'
const goal = atom(''),
  choice = atom('auto'),
  mode = atom('Route'),
  input = atom(''),
  error = atom(''),
  result = atom(''),
  busy = atom(false)
const options = (keys: string[]) => keys.map((value) => ({ value, label: value }))
const emptyDraft: Checkpoint = { goal: '', scope: '', proof: '', next: '', stop: '' }
const draft = atom<Checkpoint>(emptyDraft)
export function beginHandoff() {
  set(mode, 'Handoff')
  clear()
}
function handoffForm() {
  const current = read(draft)
  return (
    <Stack gap="sm">
      <Text muted>
        Capture only changes since the last check. Leave finished chats alone. This draft stays in
        the panel and never sends a message.
      </Text>
      {(Object.keys(fields) as (keyof Checkpoint)[]).map((k) => (
        <Textarea
          key={k}
          label={fields[k]}
          value={current[k]}
          rows={2}
          maxLength={1000}
          onChange={(value) => {
            set(draft, { ...read(draft), [k]: value })
            clear()
          }}
        />
      ))}
      <Row wrap>
        <Button
          onPress={() => {
            clear()
            try {
              const note = checkpoint(read(draft))
              set(
                result,
                note.bytes.toLocaleString() + ' B · review before sharing\n\n' + note.text,
              )
            } catch (e) {
              set(error, e instanceof Error ? e.message : 'Check the draft.')
            }
          }}
        >
          Preview handoff
        </Button>
        <Button
          variant="ghost"
          onPress={() => {
            set(draft, emptyDraft)
            clear()
          }}
        >
          Clear draft
        </Button>
      </Row>
    </Stack>
  )
}
function clear() {
  set(result, '')
  set(error, '')
}
async function episodeBrief(id: string) {
  if (read(busy)) return
  beginHandoff()
  set(busy, true)
  try {
    set(result, (await plugin.request('episodeBrief', { id })).text)
  } catch {
    set(error, 'Refresh the workspace and reconcile state, policy and decisions before handoff.')
  } finally {
    set(busy, false)
  }
}
async function previewBrief() {
  if (read(busy)) return
  clear()
  set(busy, true)
  try {
    const r = await plugin.request('brief', { goal: read(goal) })
    set(
      result,
      [
        r.mode + ' · ' + r.bytes + ' B header · ' + r.standardBytes + ' B standard',
        r.header + read(goal),
      ].join('\n'),
    )
  } catch {
    set(error, 'Could not preview the automatic header.')
  } finally {
    set(busy, false)
  }
}
async function inspect() {
  if (read(busy)) return
  clear()
  set(busy, true)
  try {
    if (read(mode) === 'Route') {
      const book = read(choice)
      const response = await plugin.request('workflow', {
        goal: read(goal),
        ...(book === 'auto' ? {} : { playbook: book }),
      })
      set(result, response.rewrite)
    } else {
      const payload = JSON.parse(read(input))
      if (read(mode) === 'p95') {
        const v = await plugin.request('benchmark', payload)
        set(
          result,
          [
            v.verdict + ' · nearest rank',
            'Baseline ' +
              (v.baseline.p95 ?? '—') +
              ' · candidate ' +
              (v.candidate.p95 ?? '—') +
              ' ' +
              v.unit,
            'Target ' + (v.target ?? '—') + ' · remaining ' + v.remaining,
            'Failures ' + v.baseline.failures + ' → ' + v.candidate.failures,
            ...v.problems,
            v.note,
          ].join('\n'),
        )
      } else if (read(mode) === 'Evidence') {
        if (!Array.isArray(payload?.map)) throw Error('Supply a Feature Map array under map.')
        const verdict = await plugin.request('evidence', {
          map: payload.map,
          claim: payload.claim ?? 'runtime',
        })
        set(
          result,
          [
            verdict.verdict + ' · ' + verdict.claim,
            ...verdict.problems,
            ...verdict.gaps.map((g) => 'Row ' + g.row + ' missing ' + g.missing.join(', ')),
          ].join('\n'),
        )
      } else {
        const team = await plugin.request('team', payload)
        set(result, JSON.stringify(team, null, 2).slice(0, 15500))
      }
    }
  } catch (e) {
    set(
      error,
      e instanceof SyntaxError
        ? 'Enter valid JSON. No commands are executed.'
        : e instanceof Error
          ? e.message
          : 'Check the inputs.',
    )
  } finally {
    set(busy, false)
  }
}
export function workbench(s: Board) {
  const value = read(goal),
    book = read(choice),
    current = read(mode)
  const plan = route(value.trim() ? value : example, book === 'auto' ? undefined : book)
  return (
    <Stack gap="md">
      <Row justify="between" wrap>
        <Heading level={3}>Workflow</Heading>
        <Badge tone={s.policy?.contract ? 'success' : 'neutral'}>
          {s.policy?.contract ? 'Auto contract on' : 'Manual preview'}
        </Badge>
      </Row>
      <Row gap="xs" wrap>
        {['Route', 'Evidence', 'p95', 'Team', 'Handoff'].map((k) => (
          <Button
            key={k}
            size="sm"
            disabled={read(busy)}
            variant={k === current ? 'outline' : 'ghost'}
            onPress={() => {
              set(mode, k)
              clear()
              set(input, '')
            }}
          >
            {k}
          </Button>
        ))}
      </Row>
      {!!s.episodes?.length && (
        <Stack gap="xs">
          <Heading level={3}>Episode blackboards</Heading>
          {s.episodes.map((e) => (
            <Box key={e.id} background="muted" padding="sm" gap="xs">
              <Text weight="semibold">
                {e.name} · rev {e.rev} · {e.active} active decisions
              </Text>
              <Text tone={e.policyStale || !e.consistent ? 'warning' : 'neutral'}>
                {e.policyStale ? 'Policy stale' : 'Policy current'} ·{' '}
                {e.consistent ? 'Projection verified' : 'Reconcile decisions'}
              </Text>
              <Button
                size="sm"
                variant="outline"
                disabled={read(busy) || !e.consistent || e.policyStale}
                onPress={() => episodeBrief(e.id)}
              >
                Preview episode handoff
              </Button>
            </Box>
          ))}
        </Stack>
      )}
      {current === 'Handoff' ? (
        handoffForm()
      ) : current === 'Route' ? (
        <Stack gap="sm">
          <Textarea
            label="Goal"
            rows={3}
            maxLength={4000}
            value={value}
            disabled={read(busy)}
            placeholder="What should change? What must stay true?"
            onChange={(v) => {
              set(goal, v)
              clear()
            }}
          />
          <Select
            label="Playbook"
            options={options(['auto', ...playbooks])}
            disabled={read(busy)}
            value={book}
            onChange={(v) => {
              set(choice, v)
              clear()
            }}
          />
          {!value.trim() && (
            <Row wrap justify="between">
              <Text muted size="xs">
                Example · search latency
              </Text>
              <Button size="sm" variant="ghost" onPress={() => set(goal, example)}>
                Use example
              </Button>
            </Row>
          )}
          {plan && (
            <Box gap="sm" background="muted" radius="md" padding="md">
              <Row wrap>
                <Text weight="semibold">{plan.playbook}</Text>
                <Badge tone={plan.tier === 'high' ? 'warning' : 'accent'}>{plan.scope}</Badge>
              </Row>
              {plan.steps.map((step, i) => (
                <Text key={step}>
                  {i + 1}. {step}
                </Text>
              ))}
              <Separator />
              <Text weight="semibold">Return evidence</Text>
              <Text>{plan.evidence}</Text>
              <Text muted size="xs">
                {plan.principles.join(' · ')}
              </Text>
            </Box>
          )}
          <Button disabled={read(busy) || !value.trim()} onPress={inspect}>
            Rewrite goal
          </Button>
          <Button
            variant="outline"
            disabled={read(busy) || !value.trim() || book !== 'auto'}
            onPress={previewBrief}
          >
            Preview lean advice
          </Button>
          <Text size="xs" muted>
            Choose auto for a preview. Lean advice is for analysis of supplied material. Tool
            requests keep the standard header.
          </Text>
        </Stack>
      ) : (
        <Stack gap="sm">
          <Text muted size="xs">
            Local check · no model or network request
          </Text>
          <Text muted>
            {current === 'p95'
              ? 'Freeze the sample count. Include every duration and use null for failures. Partial p95 cannot decide the result.'
              : current === 'Evidence'
                ? 'Paste the proof JSON from scripts/prove.mjs or a Feature Map. This checks supplied evidence only.'
                : 'Paste a coordinate_work request with goal and shards. Include results to review progress. No workers are launched.'}
          </Text>
          {current === 'p95' && (
            <Button
              size="sm"
              variant="ghost"
              disabled={read(busy)}
              onPress={() => {
                clear()
                const series = {
                  device: 'fixture',
                  endpoint: 'interactive',
                  mode: 'cold',
                  unit: 'ms',
                  statistic: 'p95',
                  samples: Array(50).fill(2500),
                }
                set(
                  input,
                  JSON.stringify({
                    attempts: 50,
                    reductionPct: 20,
                    baseline: series,
                    candidate: { ...series, samples: [...Array(18).fill(1900), 2100, 2100] },
                  }),
                )
              }}
            >
              Use a partial run
            </Button>
          )}
          <Textarea
            rows={7}
            value={read(input)}
            label="Request JSON"
            disabled={read(busy)}
            maxLength={15000}
            onChange={(v) => {
              clear()
              set(input, v)
            }}
          />
          <Button disabled={!read(input).trim() || read(busy)} onPress={inspect}>
            {current === 'p95'
              ? 'Compare p95'
              : current === 'Evidence'
                ? 'Check evidence'
                : 'Plan and review'}
          </Button>
        </Stack>
      )}
      {read(error) && (
        <Callout tone="warning" title="Check input">
          {read(error)}
        </Callout>
      )}
      {read(result) && <CodeView code={read(result)} wrap />}
    </Stack>
  )
}
