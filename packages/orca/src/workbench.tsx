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
  Grid,
  Select,
  Checkbox,
  Input,
  CodeView,
  Badge,
  Box,
  Separator,
  Callout,
  Collapsible,
} from 'orca'
import { route, playbooks, goalLimit, desks, type Desk } from '@botstack/core/workflow'
import { checkpoint, fields, type Checkpoint } from '@botstack/core/handoff'
import type { Board } from './protocol'
const media = {
  width: 320,
  height: 180,
  fps: 25,
  durationSec: 4,
  fileSizeBytes: 45000,
  hasAudio: false,
}
const extras = {
  Media: {
    hint: 'Check measured dimensions, duration, frame rate, audio and sample count against pinned values. Uses supplied data only.',
    sample: {
      expected: {
        ...media,
        revision: 2,
        minimumFrames: 4,
        artifact: 'a'.repeat(64),
        probeHash: 'b'.repeat(64),
      },
      observed: {
        revision: 2,
        exit: 0,
        artifactBefore: 'a'.repeat(64),
        artifactAfter: 'a'.repeat(64),
        probeHash: 'b'.repeat(64),
        report: { schemaVersion: '1.0', media, tonal: { sampledFrames: 0 } },
      },
    },
  },

  Delta: {
    hint: 'Preview a short, revision-bound handoff. Use a relative state pointer. No dispatch.',
    sample: {
      role: 'writer',
      revision: 2,
      policyHash: 'c'.repeat(12),
      state: 'sample/plan/STATE.json',
      change: 'Suggest one alternative line',
      scope: 'Draft only',
      locks: 'No edits to the release copy',
      evidence: 'Two variants',
      stop: 'Stop if a locked line changes',
    },
  },
  Report: {
    hint: 'Check a specialist note against the assigned revision, or prepare a copy or release request. Nothing is sent.',
    sample: {
      role: 'audio',
      revision: 2,
      expectedRevision: 2,
      artifact: 'b'.repeat(64),
      expectedArtifact: 'b'.repeat(64),
      status: 'checked',
      change: 'Check the transition',
      observed: 0,
      evidence: 'No timestamps yet',
      blocker: null,
      next: 'Sample both sides of the edit',
    },
  },
  Choices: {
    hint: 'Group choices for one owner, project, gate and revision. Approvals stay separate.',
    sample: {
      choices: ['Title', 'Color'].map((question) => ({
        owner: 'editor',
        project: 'sample',
        revision: 2,
        gate: 'draft',
        kind: 'choice',
        question,
        recommendation: 'A',
      })),
    },
  },
  Timing: {
    hint: 'Use original frame positions. Positive deltas insert frames. Negative deltas delete frames.',
    sample: { fps: 25, edits: [{ frame: 30, delta: 5 }], anchors: [29, 30, 49] },
  },
  Screening: {
    hint: 'Assess a blinded export receipt. Supply every required probe and its negative control. No automatic sign-off.',
    sample: {
      revision: 2,
      author: 'maker',
      reviewer: 'checker',
      blind: true,
      artifact: 'b'.repeat(64),
      required: ['timing'],
      probes: [],
    },
  },
}
const reportSamples = {
  'Copy limits': {
    reply: {
      variants: [
        {
          lines: ['A: Already?', 'B: Nearly.'],
          beats: ['B folds the map.'],
          cue: 'The last corner stays open.',
        },
        {
          lines: ['A: Is it time?', 'B: You tell me.'],
          beats: ['A uncovers a clock.'],
          cue: 'The hands are missing.',
        },
      ],
    },
  },
  'Release brief': {
    reply: {
      approver: 'Event host',
      rights: { owner: 'Licensing', evidence: null, next: 'File the signed grant' },
      access: { owner: 'Operations', evidence: null, observed: 0, next: 'Test a full booking' },
      decision: 'Hold',
      titles: ['Meet the makers', 'A day in the studio'],
      covers: ['Work in progress', 'Visitor map'],
      hold: 'Prepare internal drafts only',
    },
  },
}
type ReturnMode = keyof typeof reportSamples | 'Note'
const reportMode = atom<ReturnMode>('Note')
const spec = atom({ Variants: '2', Lines: '2', Actions: '1', Phrases: '' })
function reportPayload() {
  const key = read(reportMode)
  if (key === 'Note') return
  if (key === 'Release brief') return { kind: 'clearance' as const }
  const count = (s: string) => (/^(0|[1-9][0-9]?)$/.test(s.trim()) ? Number(s) : -1)
  const v = read(spec)
  return {
    kind: 'copy' as const,
    limits: {
      variants: count(v.Variants),
      lines: count(v.Lines),
      beats: count(v.Actions),
      forbidden: v.Phrases.split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean),
    },
  }
}
function reportEditor() {
  const selected = read(reportMode)
  const v = read(spec)
  return (
    <Stack gap="sm">
      <Row gap="xs" wrap>
        {(['Note', 'Copy limits', 'Release brief'] as const).map((label) => (
          <Button
            size="sm"
            key={label}
            variant={label === selected ? 'outline' : 'ghost'}
            disabled={read(busy)}
            onPress={() => {
              if (read(reportMode) === label) return
              clear()
              set(input, '')
              set(reportMode, label)
            }}
          >
            {label}
          </Button>
        ))}
      </Row>
      {selected !== 'Note' && read(error) && (
        <Callout tone="warning" title="Check input">
          {read(error)}
        </Callout>
      )}
      {selected !== 'Note' && read(result) && <CodeView code={read(result)} wrap />}
      {selected === 'Copy limits' && (
        <Stack gap="sm">
          <Text muted size="xs">
            Line and action counts apply to each variant.
          </Text>
          <Grid columns={3} gap="sm">
            {(['Variants', 'Lines', 'Actions'] as const).map((label) => (
              <Input
                key={label}
                label={label}
                value={v[label]}
                maxLength={2}
                disabled={read(busy)}
                onChange={(next) => {
                  clear()
                  set(spec, { ...read(spec), [label]: next })
                }}
              />
            ))}
          </Grid>
          <Input
            label="Forbidden phrases"
            placeholder="Separate with commas"
            value={v.Phrases}
            disabled={read(busy)}
            maxLength={2560}
            onChange={(next) => {
              clear()
              set(spec, { ...read(spec), Phrases: next })
            }}
          />
        </Stack>
      )}
      {selected !== 'Note' && (
        <Stack gap="sm">
          {selected === 'Release brief' && (
            <Text muted size="sm">
              Name the final approver and both owners. Include evidence and a count of completed
              access tests.
            </Text>
          )}
          <Row wrap>
            <Button
              size="sm"
              variant="outline"
              disabled={read(busy)}
              onPress={() => inspect(undefined, true)}
            >
              Draft instructions
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={read(busy) || !!read(input).trim()}
              onPress={() => {
                clear()
                set(input, JSON.stringify(reportSamples[selected].reply, null, 2))
              }}
            >
              Try example
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={read(busy) || !read(input)}
              onPress={() => {
                clear()
                set(input, '')
              }}
            >
              Clear reply
            </Button>
          </Row>
        </Stack>
      )}
    </Stack>
  )
}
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

const fieldLabel = {
  change: 'What changes?',
  scope: 'Where may work happen?',
  locks: 'What stays locked?',
  evidence: 'Evidence to return',
  stop: 'When to stop',
}
const blank = {
  change: '',
  scope: '',
  locks: '',
  evidence: '',
  stop: '',
  role: 'coordinator' as Desk,
  formal: false,
}
const selected = atom<{ id: string; name: string; policyHash: string; revision: number } | null>(
  null,
)
const delta = atom(blank)
function startDelta(s: Board, e: NonNullable<Board['episodes']>[number], suggested?: Desk) {
  if (!s.policyHash || e.policyStale || !e.consistent) return
  clear()
  set(input, '')
  set(mode, 'Delta')
  set(selected, { id: e.id, name: e.name, revision: e.rev, policyHash: s.policyHash })
  set(delta, {
    ...blank,
    role: suggested ?? 'coordinator',
    change: read(goal).length <= 500 && !/[\r\n]/.test(read(goal)) ? read(goal).trim() : '',
  })
}
function deltaForm(s: Board, origin: NonNullable<ReturnType<typeof activeOrigin>>) {
  const v = read(delta)
  const valid =
    s.policyHash === origin.policyHash &&
    s.episodes?.some(
      (e) => e.id === origin.id && e.rev === origin.revision && e.consistent && !e.policyStale,
    )
  const fieldKeys = Object.keys(fieldLabel) as (keyof typeof fieldLabel)[]
  const ready = valid && fieldKeys.every((k) => v[k].trim())
  const update = (patch: Partial<typeof blank>) => {
    clear()
    set(delta, { ...read(delta), ...patch })
  }
  return (
    <Stack gap="sm">
      <Text weight="semibold">
        {origin.name} · rev {origin.revision}
      </Text>
      {!valid && (
        <Text tone="warning">State changed. Select a current revision to start again.</Text>
      )}
      <Select
        label="Requested role"
        options={options(desks)}
        value={v.role}
        disabled={read(busy)}
        onChange={(role) => update({ role: role as Desk, formal: false })}
      />
      {v.role === 'writer' && (
        <Checkbox
          label="Formal, complex or independent assignment"
          checked={v.formal}
          disabled={read(busy)}
          onChange={(formal) => update({ formal })}
        />
      )}
      {v.role === 'writer' && !v.formal && (
        <Text muted size="sm">
          Small wording options stay with the coordinator.
        </Text>
      )}
      {v.role === 'judge' && (
        <Text tone="warning">
          Use only the blind package. Remove names, source details and conclusions.
        </Text>
      )}
      {fieldKeys.map((k) => (
        <Input
          key={k}
          label={fieldLabel[k]}
          value={v[k]}
          maxLength={k === 'change' ? 500 : 240}
          disabled={read(busy)}
          onChange={(value) => update({ [k]: value })}
        />
      ))}
      <Text muted size="sm">
        Preview only. Recheck revision and locks before dispatch.
      </Text>
      <Row wrap>
        <Button
          disabled={read(busy) || !ready}
          onPress={() =>
            inspect({
              episodeId: origin.id,
              draft: { ...v, policyHash: origin.policyHash, revision: origin.revision },
            })
          }
        >
          Preview delta
        </Button>
        <Button
          disabled={read(busy)}
          variant="outline"
          onPress={() => {
            clear()
            set(selected, null)
            set(delta, blank)
            set(input, '')
          }}
        >
          Discard
        </Button>
      </Row>
    </Stack>
  )
}
function activeOrigin() {
  return read(selected)
}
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
async function resumeProject(id: string) {
  if (read(busy)) return
  beginHandoff()
  set(busy, true)
  try {
    const ctx = await plugin.request('resumeProject', { id })
    const lines = [
      'Resume preview · coverage=' +
        ctx.coverage +
        ' · ' +
        ctx.budget.usedTokens +
        '/' +
        ctx.budget.maxTokens +
        ' tokens' +
        (ctx.degraded ? ' · degraded (' + (ctx.reason ?? 'fallback') + ')' : ''),
      ctx.state
        ? 'State · ' +
          ctx.state.episode +
          ' rev ' +
          ctx.state.rev +
          ' · gate ' +
          (ctx.state.currentGate ?? '—') +
          ' · ' +
          ctx.state.activeDecisionIds.length +
          ' active decisions'
        : 'State unavailable',
      ...ctx.snippets.map(
        (sn, i) =>
          String(i + 1) +
          '. [' +
          sn.relPath +
          ' rev ' +
          sn.sourceRev +
          ' · ' +
          sn.tokens +
          ' tok] ' +
          sn.text,
      ),
      'Preview only. No message sent.',
    ]
    set(result, lines.join('\n\n'))
  } catch {
    set(error, 'Resume preview unavailable. Refresh workspace and check project state.')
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
async function inspect(bound?: unknown, requestOnly = false) {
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
      const config = read(mode) === 'Report' ? reportPayload() : undefined
      if (requestOnly && config) {
        const draft = await plugin.request('returnRequest', config)
        set(result, draft.text)
        return
      }
      const raw = bound ?? JSON.parse(read(input))
      const payload = config ? { ...config, reply: raw } : raw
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
        let out: string
        if (read(mode) === 'Delta') {
          const x = await plugin.request('draftDelivery', payload)
          out = [
            x.action + ' · ' + x.role + ' · ' + x.bytes + ' B',
            x.bound
              ? 'State checked. Recheck before sending.'
              : 'Unverified draft. Confirm revision and policy.',
            'No message sent.',
            '',
            x.text,
          ].join('\n')
        } else if (config) {
          const x = await plugin.request('checkReturn', payload)
          out = [x.verdict, ...x.problems, x.note, 'No approval granted.'].join('\n')
        } else if (read(mode) === 'Report') {
          const x = await plugin.request('draftReport', payload)
          out = x.text + '\n\nDraft only. No message sent or approval granted.'
        } else if (read(mode) === 'Choices') {
          const groups = await plugin.request('batchDecisions', payload)
          out =
            groups
              .map((g) =>
                [
                  g.kind === 'approval' ? 'Separate approval required' : 'Options for review',
                  g.owner + ' · ' + g.project + ' · ' + g.gate + ' · rev ' + g.revision,
                  ...g.choices.map(
                    (q, i) => String(i + 1) + '. ' + q.question + ' → ' + q.recommendation,
                  ),
                ].join('\n'),
              )
              .join('\n\n') + '\n\nNo message sent or decision recorded.'
        } else if (read(mode) === 'Timing') {
          const t = await plugin.request('retime', payload)
          out = [
            'Original → target frame · plan only',
            ...t.anchors.map(
              (a) =>
                a.frame +
                ' → ' +
                (a.deleted
                  ? 'deleted'
                  : a.target +
                    ' · ' +
                    (a.delta! > 0 ? '+' : '') +
                    a.delta +
                    ' frames · ' +
                    Number(a.milliseconds!.toFixed(3)) +
                    ' ms'),
            ),
          ].join('\n')
        } else if (read(mode) === 'Media') {
          const c = await plugin.request('checkMedia', payload)
          out = [
            c.verdict + ' · ' + (c.samples ?? 'unknown') + ' frames sampled',
            ...c.problems,
            'Supplied measurements only. No approval.',
          ].join('\n')
        } else if (read(mode) === 'Screening') {
          const t = await plugin.request('screenExport', payload)
          out = [
            t.verdict,
            ...t.problems,
            ...t.missing.map((m) => 'Missing probe · ' + m),
            'Review the evidence before sign-off. No approval.',
          ].join('\n')
        } else {
          out = JSON.stringify(await plugin.request('team', payload), null, 2)
        }
        if (out.length > 32000)
          throw Error('Response exceeds the preview limit. Use the local checker for full output.')
        set(result, out)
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
export function workbench(s: Board, selectWorkspace: (value: boolean) => Promise<void>) {
  const value = read(goal),
    book = read(choice),
    current = read(mode),
    extra = extras[current as keyof typeof extras],
    structured = current === 'Report' && read(reportMode) !== 'Note',
    origin = activeOrigin()
  const plan = route(value.trim() ? value : example, book === 'auto' ? undefined : book)
  const suggested = value.trim() ? plan.desk : undefined
  return (
    <Stack gap="md">
      <Row justify="between" wrap>
        <Heading level={3}>Workflow</Heading>
        <Badge tone={s.policy?.contract ? 'success' : 'neutral'}>
          {s.policy?.contract ? 'Auto contract on' : 'Manual preview'}
        </Badge>
      </Row>
      <Row gap="xs" wrap>
        {['Route', 'Evidence', 'p95', 'Team', 'Handoff', ...Object.keys(extras)].map((k) => (
          <Button
            key={k}
            size="sm"
            disabled={read(busy)}
            variant={k === current ? 'outline' : 'ghost'}
            onPress={() => {
              if (read(mode) === k && k === 'Report') return
              set(mode, k)
              set(reportMode, 'Note')
              clear()
              set(input, '')
            }}
          >
            {k}
          </Button>
        ))}
      </Row>
      {s.sharedAvailable &&
        (current === 'Delta' || current === 'Route' || current === 'Handoff') && (
          <Row justify="between" wrap>
            <Text size="sm" muted>
              {s.sharedSelected ? 'Policy workspace' : 'Current workspace'}
            </Text>
            <Button
              size="sm"
              variant="outline"
              disabled={read(busy)}
              onPress={async () => {
                set(busy, true)
                clear()
                set(selected, null)
                set(delta, blank)
                try {
                  await selectWorkspace(!s.sharedSelected)
                } finally {
                  set(busy, false)
                }
              }}
            >
              {s.sharedSelected ? 'Use current workspace' : 'Read shared projects'}
            </Button>
          </Row>
        )}
      {!!s.episodes?.length &&
        (current === 'Delta' || current === 'Handoff' || current === 'Route') && (
          <Collapsible
            title={'Episode blackboards · ' + s.episodes.length}
            defaultOpen={current !== 'Route' && !origin}
          >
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
                <Button
                  size="sm"
                  variant="outline"
                  disabled={read(busy) || !e.consistent || e.policyStale}
                  onPress={() => resumeProject(e.id)}
                >
                  Resume project
                </Button>
                <Button
                  size="sm"
                  disabled={read(busy) || !e.consistent || e.policyStale || !s.policyHash}
                  onPress={() => startDelta(s, e, suggested)}
                >
                  Draft from this revision
                </Button>
              </Box>
            ))}
          </Collapsible>
        )}
      {current === 'Delta' && origin ? (
        deltaForm(s, origin)
      ) : current === 'Handoff' ? (
        handoffForm()
      ) : current === 'Route' ? (
        <Stack gap="sm">
          <Textarea
            label="Goal"
            rows={3}
            maxLength={goalLimit}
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
              {plan.source === 'ambiguous' && (
                <Text tone="warning">Mixed assignment. Keep the existing recipient.</Text>
              )}
              {suggested && <Text weight="semibold">Suggested desk · {suggested}</Text>}
              {plan.steps.map((step, i) => (
                <Text key={step}>
                  {i + 1}. {step}
                </Text>
              ))}
              <Separator />
              <Text weight="semibold">{plan.inline ? 'Deliverable' : 'Return evidence'}</Text>
              <Text>{plan.evidence}</Text>
              {!!value.trim() && (
                <Text muted size="xs">
                  {plan.principles.join(' · ')}
                </Text>
              )}
            </Box>
          )}
          {!!value.trim() && (
            <Stack gap="sm">
              <Button disabled={read(busy) || !value.trim()} onPress={() => inspect()}>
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
          )}
        </Stack>
      ) : (
        <Stack gap="sm">
          <Text muted size="xs">
            Local check · no model or network request
          </Text>
          {!structured && (
            <Text muted>
              {extra
                ? extra.hint
                : current === 'p95'
                  ? 'Freeze the sample count. Include every duration and use null for failures. Partial p95 cannot decide the result.'
                  : current === 'Evidence'
                    ? 'Paste the proof JSON from scripts/prove.mjs or a Feature Map. This checks supplied evidence only.'
                    : 'Paste a coordinate_work request with goal and shards. Include results to review progress. No workers are launched.'}
            </Text>
          )}
          {current === 'Report' && reportEditor()}
          {extra && !structured && (
            <Button
              disabled={read(busy)}
              size="sm"
              variant="outline"
              onPress={() => {
                clear()
                set(input, JSON.stringify(extra.sample, null, 2))
              }}
            >
              Load example
            </Button>
          )}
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
            label={structured ? 'Bot reply JSON' : 'Request JSON'}
            disabled={read(busy)}
            maxLength={15000}
            onChange={(v) => {
              clear()
              set(input, v)
            }}
          />
          <Button disabled={!read(input).trim() || read(busy)} onPress={() => inspect()}>
            {extra
              ? 'Check ' + current
              : current === 'p95'
                ? 'Compare p95'
                : current === 'Evidence'
                  ? 'Check evidence'
                  : 'Plan and review'}
          </Button>
        </Stack>
      )}
      {!structured && read(error) && (
        <Callout tone="warning" title="Check input">
          {read(error)}
        </Callout>
      )}
      {!structured &&
        read(result) &&
        !(
          current === 'Delta' &&
          origin &&
          !s.episodes?.some(
            (e) =>
              e.id === origin.id &&
              e.consistent &&
              !e.policyStale &&
              s.policyHash === origin.policyHash,
          )
        ) && <CodeView code={read(result)} wrap />}
    </Stack>
  )
}
