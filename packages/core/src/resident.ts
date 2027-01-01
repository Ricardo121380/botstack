// A match is only a review candidate. A topic can change after a scan.
export function residentAudit(docs: { name: string; text: string }[]) {
  const soul = docs.find((d) => d.name === 'SOUL.md')?.text
  const memory = docs.find((d) => d.name === 'MEMORY.md')?.text
  const topics = docs.filter((d) => d.name.startsWith('daily-'))
  let covered = 0,
    possibleBytes = 0
  const reviewLines: number[] = []
  const rows = memory?.split(/\r?\n/) ?? []
  const mentioned = rows.map((line, i) => ({ line, i })).filter(({ line }) => /^-\s+/.test(line))
  const patterns = new Map<string, { length: number; line: number }[]>()
  let partial = false
  const bytes = (s: string) => Buffer.byteLength(s, 'utf8')
  // Ignore dates and source annotations, never normalize punctuation in the content.
  for (const { line, i } of mentioned) {
    const fact = line
      .replace(/^-\s+(?:\[?\d{4}-\d\d-\d\d\]?\s*)?/, '')
      .split(' · from:')[0]
      .trim()
    if (
      fact.length < 24 ||
      fact.length > 2048 ||
      /\b(?:never|must|always)\b|严禁|不得|禁止/i.test(fact)
    )
      continue
    if (patterns.size >= 1024) {
      partial = true
      break
    }
    const p = patterns.get(fact) ?? []
    p.push({ length: bytes(line), line: i + 1 })
    patterns.set(fact, p)
  }
  // Bound aggregate substring work as well as the total source size.
  let scans = 128 * 1024 * 1024
  let budget = 16 * 1024 * 1024
  scan: for (const { text } of topics) {
    if (!patterns.size) break
    if (budget < text.length) {
      partial = true
      break
    }
    budget -= text.length
    for (const [fact, lines] of patterns) {
      scans -= text.length + fact.length
      if (scans < 0) {
        partial = true
        break scan
      }
      if (!text.includes(fact)) continue
      for (const entry of lines) {
        possibleBytes += entry.length
        covered++
        if (reviewLines.length < 8) reviewLines.push(entry.line)
      }
      patterns.delete(fact)
    }
  }
  const memoryBytes = memory === undefined ? null : bytes(memory)
  return {
    residentBytes: memory === undefined || soul === undefined ? null : bytes(soul) + bytes(memory),
    memoryBytes,
    topics: topics.length,
    covered,
    possibleBytes,
    reviewLines: reviewLines.sort((a, b) => a - b),
    partial,
  }
}
