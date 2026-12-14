// Some ACP providers emit one JSON object per line even when asked for an array.
export function parseGrades(reply, count) {
  const raw = reply.trim()
  // Accept a single final fenced payload following commentary. Never pick among competing grades.
  const fence = raw.match(/^(?:[^`{}\[\]]*\n)?```(?:json|jsonl|ndjson)?\s*\n([\s\S]*?)\n```$/i)
  const source = (fence?.[1] ?? raw).trim()
  const rows = source.startsWith('[')
    ? JSON.parse(source)
    : source.split(/\r?\n/).map((line) => JSON.parse(line))
  if (
    !Array.isArray(rows) ||
    rows.length !== count ||
    rows.some(
      (g, i) =>
        !g ||
        g.index !== i ||
        !Array.isArray(g.marks) ||
        g.marks.length !== 5 ||
        g.marks.some((x) => typeof x !== 'boolean'),
    )
  )
    throw Error('Incorrect grade order or marks')
  return rows.map(({ index, marks }) => ({ index, marks }))
}
