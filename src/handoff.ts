import { leak, privatePath } from './core.ts'

export const fields = {
  goal: 'Goal and acceptance check',
  scope: 'Allowed work and limits',
  proof: 'Checked evidence or gap',
  next: 'Next check and owner',
  stop: 'Stop or rollback condition',
}
export type Checkpoint = Record<keyof typeof fields, string>
export const checkpointLimit = 1600

// Explicit fields only. Never collect conversation text or forward an approval.
export function checkpoint(input: Checkpoint) {
  const lines = Object.entries(fields).map(([key, label]) => {
    const value = input?.[key as keyof Checkpoint]
    if (typeof value !== 'string' || !value.trim()) throw Error('Complete all five fields.')
    if (leak.test(value) || privatePath.test(value))
      throw Error('Remove private paths and possible credentials before sharing.')
    return label + ' — ' + value.trim().replace(/\s+/g, ' ')
  })
  const text = ['Resume only after checking the current scope and evidence.', ...lines].join('\n')
  const bytes = new TextEncoder().encode(text).byteLength
  if (bytes > checkpointLimit) throw Error('Shorten the handoff to 1,600 bytes. Nothing was cut.')
  return { text, bytes }
}
