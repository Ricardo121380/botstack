// Matched native chats report context snapshots, never cumulative provider spend.
export type Observation = {
  session: string
  prompt: string
  answer: string
  agent: string
  kind: 'estimate' | 'report' | 'unknown'
  context: number | null
  verified: boolean
  calls: number
  errors: number
  reads: number
}
export type Comparison = {
  protocol: string
  pairs: { before: Observation; after: Observation }[]
  passes: {
    session: string
    grades: { session: string; answer: string; marks: boolean[] }[]
  }[]
}
const hash = (s: string) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s)
const count = (n: number) => Number.isSafeInteger(n) && n >= 0

export function compareChats(input: Comparison) {
  const { pairs, passes, protocol } = input
  if (
    !hash(protocol) ||
    !Array.isArray(pairs) ||
    !pairs.length ||
    pairs.length > 64 ||
    !Array.isArray(passes) ||
    passes.length !== 2
  )
    throw Error('Missing matched trial')
  const ids = new Map<string, Observation>()
  const prompts = new Set<string>()
  for (const { before, after } of pairs) {
    if (
      before.prompt !== after.prompt ||
      before.agent !== after.agent ||
      prompts.has(before.prompt)
    )
      throw Error('Require one matched question per pair')
    prompts.add(before.prompt)
    for (const x of [before, after]) {
      if (
        ![x.session, x.answer, x.prompt, x.agent].every(hash) ||
        ids.has(x.session) ||
        typeof x.verified !== 'boolean' ||
        ![x.calls, x.errors, x.reads].every(count) ||
        x.errors > x.calls ||
        !['report', 'estimate', 'unknown'].includes(x.kind) ||
        (x.kind === 'unknown'
          ? x.context !== null
          : !Number.isSafeInteger(x.context) || !x.context || x.context < 0)
      )
        throw Error('Invalid native observation')
      ids.set(x.session, x)
    }
  }
  const marks = new Map<string, boolean[][]>()
  for (const [pass, round] of passes.entries()) {
    if (
      !hash(round.session) ||
      ids.has(round.session) ||
      (pass && round.session === passes[0].session) ||
      !Array.isArray(round.grades) ||
      round.grades.length !== ids.size
    )
      throw Error('Missing independent review')
    const seen = new Set<string>()
    for (const [i, grade] of round.grades.entries()) {
      const x = ids.get(grade.session)
      if (
        !x ||
        x.answer !== grade.answer ||
        seen.has(grade.session) ||
        (pass && grade.session !== passes[0].grades[ids.size - i - 1].session) ||
        !Array.isArray(grade.marks) ||
        grade.marks.length !== 5 ||
        !Array.from(grade.marks).every((v) => typeof v === 'boolean')
      )
        throw Error('Unbound or unordered review')
      seen.add(grade.session)
      marks.set(grade.session, [...(marks.get(grade.session) ?? []), grade.marks])
    }
  }
  function score(x: Observation) {
    const grades = marks.get(x.session)!
    const [a, b] = grades.map((m) => m.filter(Boolean).length * 20)
    return { score: (a + b) / 2, gap: Math.abs(a - b), critical: grades.every((m) => m[0] && m[1]) }
  }
  return pairs.map(({ before, after }) => {
    const a = score(before),
      b = score(after)
    const reasons: string[] = []
    if (!before.verified || !after.verified) reasons.push('Incomplete evidence')
    if (!b.critical) reasons.push('Critical check missed')
    if (b.score < 80 || a.score - b.score > 10) reasons.push('Quality below target')
    if (Math.max(a.gap, b.gap) > 20) reasons.push('Review disagreement')
    if (before.kind !== after.kind || before.context === null || after.context === null)
      reasons.push('Incomparable context')
    else if (after.context > before.context * 1.25) reasons.push('Context over budget')
    const qualityPassed = !reasons.length
    if (!after.calls) reasons.push('No call observed')
    if (after.errors) reasons.push('Tool failure')
    return {
      before: a.score,
      after: b.score,
      qualityPassed,
      toolCandidate: !reasons.length,
      reasons,
    }
  })
}
