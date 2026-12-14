// Some ACP providers emit one JSON object per line even when asked for an array.
export function parseGrades(reply, count) {
  const source = reply.trim().replace(/^```(?:json|jsonl|ndjson)?\s*|\s*```$/gi, '')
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
