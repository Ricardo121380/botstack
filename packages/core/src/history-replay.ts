import { digest } from './fs.ts'
import { canonical } from './policy.ts'

export type HistoryEvent = Record<string, any>

const fail = (): never => {
  throw Error('Invalid decision correction')
}

export function anchor(e: HistoryEvent): string {
  // Strings, ID arrays and revision only. This encoding must match history.py.
  return digest(
    canonical([
      e.rev,
      e.eventId,
      e.decisionId,
      e.supersedes ?? [],
      e.rawOwnerQuote ?? '',
      e.derivedRule ?? '',
    ]),
  )
}

// Only a checkpoint tied to the exact affected events can disambiguate a legacy ID.
// Replay a private copy. Never edit the original owner decision or its quoted text.
export function replayHistory(events: HistoryEvent[]): HistoryEvent[] {
  const rows = events.map((e) => ({ ...e }))
  for (const [i, marker] of rows.entries()) {
    if (!Object.hasOwn(marker, 'decisionRepair')) continue
    const fix = marker.decisionRepair
    if (
      marker.kind !== 'checkpoint' ||
      marker.expectedRev !== i ||
      marker.rev !== i + 1 ||
      fix?.version !== 1 ||
      !Array.isArray(fix.operations) ||
      !fix.operations.length
    )
      fail()
    const find = (ref: HistoryEvent) => {
      if (!ref || typeof ref !== 'object' || !Number.isSafeInteger(ref.rev) || ref.rev <= 0 || ref.rev > i)
        fail()
      const row = rows[ref.rev - 1]
      if (!row || row.kind !== 'decision' || row.rev !== ref.rev || anchor(row) !== ref.sha256)
        fail()
      return row
    }
    for (const op of fix.operations) {
      if (!op || typeof op !== 'object') fail()
      const row = find(op.target)
      const prior = rows.slice(0, row.rev - 1).filter((e) => e.kind === 'decision')
      const id = row.decisionId
      if (typeof id !== 'string' || !id) fail()
      if (op.kind === 'split') {
        const raw = row.supersedes
        if (!Array.isArray(raw) || raw.length !== 1 || !/^D\d+(,D\d+)+$/.test(raw[0])) fail()
        const ids: string[] = raw[0].split(',')
        if (
          new Set(ids).size !== ids.length ||
          ids.some((x) => !prior.some((e) => e.decisionId === x))
        )
          fail()
        row.supersedes = ids
      } else if (op.kind === 'archiveReuse') {
        const closed = find(op.closedBy)
        const alias = id + '-r' + row.rev
        const base = prior.filter((e) => e.decisionId === id)
        if (
          base.length !== 1 ||
          !prior.some(
            (e) => e.rev > base[0].rev && Array.isArray(e.supersedes) && e.supersedes.includes(id),
          ) ||
          closed.rev <= row.rev ||
          !Array.isArray(closed.supersedes) ||
          rows.some((e) => e.decisionId === alias || e.supersedes?.includes(alias))
        )
          fail()
        row.decisionId = alias
        closed.supersedes = [...closed.supersedes, alias]
      } else fail()
    }
  }
  return rows
}
