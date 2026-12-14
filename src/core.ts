export const limit = 32768
export const leak =
  /(?:\b(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-)[\w.-]{12,}|-----BEGIN (?:\w+ )?PRIVATE KEY-----|(?:api[_-]?key|password|secret|token)["']?\s*[:=]\s*["']?[a-z0-9+_./=-]{12,}|bearer\s+[\w.-]{12,}|AKIA[A-Z0-9]{16})/i
export const privatePath = /(?:\/(?:Users|home)\/[^/\s]+|[a-z]:\\Users\\[^\\\s]+)/i
export function safe(s: unknown, n = 140) {
  const t = String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  return leak.test(t) || privatePath.test(t) ? '[redacted]' : t.length > n ? t.slice(0, n - 1) + '…' : t
}
export type Doc = { name: string; text: string }
export function audit(docs: Doc[], budget = limit, now = Date.now()) {
  const seen = new Map<string, boolean>(),
    counts = { duplicate: 0, conflict: 0, expired: 0, secret: 0, path: 0, mechanical: 0, judgment: 0 }
  const findings: string[] = []
  const files = docs.map(({ name, text }) => {
    text.split(/\r?\n/).forEach((raw, i) => {
      const s = raw
        .replace(/^[#*>\s-]+/, '')
        .trim()
        .toLowerCase()
      if (!s) return
      const flag = (key: keyof typeof counts, action: string) => {
        counts[key]++
        if (findings.length < 24) findings.push(name + ' L' + (i + 1) + ' · ' + action)
      }
      if (leak.test(raw)) return flag('secret', 'Redact and rotate if genuine')
      if (privatePath.test(raw)) flag('path', 'Replace private path with a variable')
      const expiry = s.match(/(?:expires?|until|截至|过期)\s*[:：]?\s*(\d{4}-\d\d-\d\d)/)
      if (expiry && Date.parse(expiry[1] + 'T23:59:59Z') < now) flag('expired', 'Review expired scope')
      const rule = /^(?:never |must not |do not |must |always |禁止|不得|必须|务必|严禁)/.exec(s)
      const neg = /^(?:never |must not |do not |禁止|不得|严禁)/.test(s)
      const key = s.slice(rule?.[0].length ?? 0).trim()
      if (key.length >= 3 && seen.has(key))
        seen.get(key) === neg
          ? flag('duplicate', 'Compare with earlier line')
          : flag('conflict', 'Resolve opposite directives')
      seen.set(key, neg)
      if (rule)
        flag(
          'mechanical',
          /poll|schedule|轮询|定时/.test(s)
            ? 'Gate with --precheck'
            : /test|assert|验证|测试/.test(s)
              ? 'Pin a negative test'
              : 'Enforce via lint or before-hook',
        )
      else counts.judgment++
    })
    return { name, bytes: Buffer.byteLength(text) }
  })
  const bytes = files.reduce((n, x) => n + x.bytes, 0)
  return { bytes, over: bytes > budget, counts, findings, files }
}
export function family(model = '') {
  const m = model.toLowerCase()
  return /claude|opus|sonnet|haiku|fable|anthropic/.test(m)
    ? 'Anthropic'
    : /gpt|codex|openai|^o[134]\b/.test(m)
      ? 'OpenAI'
      : /gemini|google/.test(m)
        ? 'Google'
        : /grok|xai/.test(m)
          ? 'xAI'
          : /deepseek/.test(m)
            ? 'DeepSeek'
            : 'unknown'
}
export function compare(author: string, judge: string) {
  const a = family(author),
    b = family(judge)
  return [a, b].includes('unknown') ? 'unverified' : a === b ? 'same family' : 'different families'
}
export type Routine = {
  id: string
  name: string
  enabled: boolean
  rrule?: string
  on?: unknown[]
  once?: unknown
  precheck?: { command?: string }
  bot?: { botId: string; agentSetup?: { launch?: { model?: string; options?: { effort?: string } } } }
  workspaceId?: string
}
export function diagnose(r: Routine, events: Record<string, string[]>, linked: boolean | null) {
  const schedule = !!r.rrule && !r.once && !r.on?.length
  const gate = !!r.precheck?.command?.trim(),
    launch = r.bot?.agentSetup?.launch,
    model = launch?.model ?? ''
  const flags: string[] = [],
    plans: string[] = []
  if (schedule) {
    flags.push('schedule only')
    if (!gate) {
      flags.push('ungated')
      plans.push('--precheck <read-only change detector> · exit 0 to run')
    }
    if (
      /opus|xhigh|pro\b|fable|astra/i.test(model + ' ' + launch?.options?.effort) &&
      /check|watch|ping|monitor|poll|巡检|检查|监控/i.test(r.name)
    )
      flags.push('review model cost')
    if (r.bot) {
      const candidates: [string, string, RegExp][] = [
        ['github', 'ci_failed', /ci\b|build|构建/i],
        ['github', 'pr_opened', /pr\b|pull request/i],
        ['slack', 'mentioned', /slack/i],
        ['linear', 'assigned', /linear/i],
      ]
      for (const [source, event, match] of candidates)
        if (events[source]?.includes(event) && match.test(r.name))
          plans.push(
            '--trigger none --on "' +
              source +
              '.' +
              event +
              ' in=<scope>" · verify connector and audience',
          )
      if (!plans.some((p) => p.includes('--on')))
        plans.push('Review event sources: ' + (Object.keys(events).join(', ') || 'unavailable'))
    }
  }
  if (r.bot && linked === false) flags.push('no item link · use --item at creation')
  return {
    id: r.id,
    name: safe(r.name),
    enabled: r.enabled,
    bot: r.bot?.botId ?? '',
    model,
    effort: launch?.options?.effort ?? '',
    flags,
    plans,
    gate,
    schedule,
    workspace: r.workspaceId ?? '',
  }
}
export const questions = [
  'What limits doubling?',
  'Were both tuned for production?',
  'Any physical bound violated?',
  'Any failed fast paths?',
  'Alternating replicates and spread?',
  'End-to-end impact?',
  'Did the work actually execute?',
]
export function route(goal: string) {
  const perf = /latency|slow|speed|性能|加速|慢/i.test(goal),
    bug = /bug|error|fail|报错|修复/i.test(goal),
    risk = /deploy|migration|delete|生产|删除|迁移/i.test(goal)
  return {
    goal,
    tier: risk ? 'high' : perf || bug ? 'investigate' : 'standard',
    playbook: perf ? 'perf-issue' : bug ? 'bug-fix' : risk ? 'prototype' : 'feature',
    steps: [
      perf ? 'Freeze paired baseline' : bug ? 'Reproduce first' : 'Pin acceptance behavior',
      risk ? 'Isolate and gate external effects' : 'Implement smallest observable change',
      'Drive real path and break one assertion',
    ],
    principles: ['Boundary Discipline', 'Prove It Works'],
  }
}
export function sharpen(goal: string) {
  const domain = /latency|speed|性能|慢/i.test(goal)
    ? 'critical path, tail latency (p95), warm vs cold runs'
    : /agent|bot|并发|任务/i.test(goal)
      ? 'idempotent dispatch, bounded concurrency, terminal states'
      : 'observable contract, invariants, counterexamples'
  return {
    domain,
    prompt: [
      goal,
      'Keep scope fixed. Inspect primary inputs and identify ' +
        domain +
        '. Prototype the smallest disputed assumption. Report baseline, changed behavior, a failing control and a reproducible artifact. Leave external effects gated.',
    ].join('\n'),
    executed: false,
  }
}
export function verify(map: unknown) {
  const fields = ['feature', 'path', 'drive', 'expected', 'evidence', 'negative']
  const rows = Array.isArray(map) ? map : []
  const gaps = rows
    .map((r, i) => ({
      row: i + 1,
      missing: fields.filter((k) => typeof r?.[k] !== 'string' || !r[k].trim()),
    }))
    .filter((r) => r.missing.length)
  return {
    complete: rows.length > 0 && !gaps.length,
    rows: rows.length,
    gaps,
    fields,
    questions,
    stages: ['Launch', 'Doctor', 'Drive', 'Evidence', 'Cleanup', 'Helpers'],
    controls: [
      'Reject zero observations',
      'Mutate behavior and require assertion failure',
      'Restore and rerun',
    ],
    verdict: 'unverified',
  }
}
