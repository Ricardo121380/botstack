import { EpisodeError, decisions, projectPath, readEpisode } from './episode.ts'
import { createHindsightClient, type HindsightClient } from './hindsight.ts'
import {
  findProjectByPath,
  loadManifest,
  loadRegistry,
  type IndexedBlock,
} from './memory-store.ts'
import { policyHash, type Policy } from './policy.ts'
import type { ToolProfile } from './profiles.ts'

export const MAX_CONTEXT_TOKENS = 1200
export const MAX_MEMORY_TOKENS = 600
export const MAX_MEMORY_SNIPPETS = 3

// Conservative UTF-8 token estimator (safe for mixed CJK and English).
export function estimateTokens(text: string): number {
  if (!text) return 0
  return Math.ceil(Buffer.byteLength(text, 'utf8') / 3)
}

function trimToTokenBudget(text: string, maxTokens: number): { text: string; truncated: boolean } {
  if (estimateTokens(text) <= maxTokens) return { text, truncated: false }
  const maxBytes = Math.max(24, maxTokens * 3 - 4)
  let out = ''
  let bytes = 0
  for (const ch of text) {
    const b = Buffer.byteLength(ch, 'utf8')
    if (bytes + b > maxBytes) break
    out += ch
    bytes += b
  }
  return { text: out.trimEnd() + '…', truncated: true }
}

export type ContextSnippet = {
  documentId: string
  relPath: string
  sourceRev: number
  contentHash: string
  kind: IndexedBlock['kind']
  text: string
  tokens: number
}

export type ProjectContextResult = {
  projectId: string | null
  intent: 'resume' | 'lookup'
  coverage: 'full' | 'state_only' | 'unavailable'
  degraded: boolean
  memoryUnavailable: boolean
  reason?: string
  state: {
    episode: string
    rev: number
    policyHash: string
    currentGate: string | null
    nextAction: string | null
    activeDecisionIds: string[]
    consistent: boolean
    policyStale: boolean | null
  } | null
  snippets: ContextSnippet[]
  budget: {
    maxTokens: number
    memoryMaxTokens: number
    usedTokens: number
    memoryTokens: number
    snippetCount: number
    truncated: boolean
  }
  dispatched: false
  approved: false
}

export async function projectContext(params: {
  projectDir: string
  intent: 'resume' | 'lookup'
  query?: string
  profile: ToolProfile
  workspace: string
  policy: Policy
  memoryDir: string
  client?: HindsightClient
}): Promise<ProjectContextResult> {
  // Hard blind-review isolation: never touch registry or Hindsight for verification/evidence.
  if (params.profile === 'verification' || params.profile === 'evidence')
    throw new EpisodeError('BLIND_ISOLATED')

  if (params.intent !== 'resume' && params.intent !== 'lookup')
    throw Error('Intent must be resume or lookup')
  if (params.intent === 'lookup' && (!params.query || !params.query.trim()))
    throw Error('Supply a query for lookup intent')
  if (params.query !== undefined && (typeof params.query !== 'string' || params.query.length > 512))
    throw Error('Invalid lookup query')

  const dir = projectPath(params.workspace, params.projectDir)
  const pHash = policyHash(params.policy).full

  // Read live STATE.json / DECISIONS.md projection when available.
  let stateSummary: ProjectContextResult['state'] = null
  let revokedInState = new Set<string>()
  let liveRev: number | null = null
  try {
    const ep = readEpisode(dir, 'compact', pHash)
    liveRev = ep.state.rev
    const decs = decisions(ep.state)
    revokedInState = new Set(
      Array.isArray(ep.state.revokedDecisionIds)
        ? ep.state.revokedDecisionIds.filter((x): x is string => typeof x === 'string')
        : [],
    )
    stateSummary = {
      episode: String(ep.state.episode ?? ''),
      rev: ep.state.rev,
      policyHash: String(ep.state.policyHash ?? ''),
      currentGate: typeof ep.state.currentGate === 'string' ? ep.state.currentGate : null,
      nextAction:
        typeof ep.state.nextAction === 'string' ? ep.state.nextAction.slice(0, 240) : null,
      activeDecisionIds: decs
        .map((d) => d.decisionId)
        .filter(Boolean)
        .slice(0, 24),
      consistent: ep.consistent,
      policyStale: ep.policyStale,
    }
  } catch {
    stateSummary = null
  }

  const baseTokens = stateSummary ? estimateTokens(JSON.stringify(stateSummary)) : 0
  const emptyResult = (
    projectId: string | null,
    reason: string,
    memoryUnavailable: boolean,
  ): ProjectContextResult => ({
    projectId,
    intent: params.intent,
    coverage: stateSummary ? 'state_only' : 'unavailable',
    degraded: true,
    memoryUnavailable,
    reason,
    state: stateSummary,
    snippets: [],
    budget: {
      maxTokens: MAX_CONTEXT_TOKENS,
      memoryMaxTokens: MAX_MEMORY_TOKENS,
      usedTokens: baseTokens,
      memoryTokens: 0,
      snippetCount: 0,
      truncated: false,
    },
    dispatched: false,
    approved: false,
  })

  const reg = loadRegistry(params.memoryDir)
  const manifest = loadManifest(params.memoryDir)
  const project = findProjectByPath(reg, dir)
  if (!project) return emptyResult(null, 'unregistered', false)
  if (
    project.status !== 'active' ||
    manifest.tombstones.projects.includes(project.projectId)
  )
    return emptyResult(project.projectId, 'project_' + project.status, false)

  const client =
    params.client ?? (reg.endpoint ? createHindsightClient(reg.endpoint) : undefined)
  if (!client) return emptyResult(project.projectId, 'endpoint_unconfigured', true)

  const recallQuery =
    params.intent === 'lookup'
      ? params.query!.trim()
      : [
          'current project state decisions constraints next steps',
          stateSummary?.episode,
          stateSummary?.currentGate,
          stateSummary?.nextAction,
        ]
          .filter(Boolean)
          .join(' ')
          .slice(0, 480)

  const recall = await client.recall(project.bankId, {
    query: recallQuery,
    max_tokens: MAX_MEMORY_TOKENS,
    budget: 'low',
    tags: ['project:' + project.projectId, 'status:confirmed'],
    tags_match: 'all_strict',
  })

  if (!recall.ok) return emptyResult(project.projectId, 'hindsight_' + recall.status, true)

  const tombDocs = new Set(manifest.tombstones.documents)
  const tombDecs = new Set([...manifest.tombstones.decisions, ...revokedInState])

  const snippets: ContextSnippet[] = []
  let memoryTokens = 0
  let truncated = false
  const seenDocs = new Set<string>()
  const remainingTotal = Math.max(0, MAX_CONTEXT_TOKENS - baseTokens)
  const effectiveMemoryCap = Math.min(MAX_MEMORY_TOKENS, remainingTotal)

  for (const hit of recall.results) {
    if (snippets.length >= MAX_MEMORY_SNIPPETS) {
      truncated = true
      break
    }
    const docId = hit.document_id
    if (!docId || seenDocs.has(docId) || tombDocs.has(docId)) continue
    const block = manifest.blocks[docId]
    // Strictly verify the returned chunk belongs to THIS active project in the local manifest.
    if (
      !block ||
      block.status !== 'active' ||
      block.projectId !== project.projectId ||
      block.bankId !== project.bankId
    )
      continue
    if (
      block.decisionIds?.some(
        (id) => tombDecs.has(id) || tombDecs.has(project.projectId + ':' + id),
      )
    )
      continue
    // Drop stale STATE.json snapshots behind the live revision.
    if (liveRev !== null && block.relPath === 'plan/STATE.json' && block.sourceRev < liveRev)
      continue

    const budgetLeft = effectiveMemoryCap - memoryTokens
    if (budgetLeft < 24) {
      truncated = true
      break
    }
    const trimmed = trimToTokenBudget(hit.text.trim(), budgetLeft)
    if (trimmed.truncated) truncated = true
    const tokens = estimateTokens(trimmed.text)
    if (memoryTokens + tokens > effectiveMemoryCap) {
      truncated = true
      break
    }
    seenDocs.add(docId)
    memoryTokens += tokens
    snippets.push({
      documentId: docId,
      relPath: block.relPath,
      sourceRev: block.sourceRev,
      contentHash: block.contentHash,
      kind: block.kind,
      text: trimmed.text,
      tokens,
    })
  }

  return {
    projectId: project.projectId,
    intent: params.intent,
    coverage: 'full',
    degraded: false,
    memoryUnavailable: false,
    state: stateSummary,
    snippets,
    budget: {
      maxTokens: MAX_CONTEXT_TOKENS,
      memoryMaxTokens: MAX_MEMORY_TOKENS,
      usedTokens: baseTokens + memoryTokens,
      memoryTokens,
      snippetCount: snippets.length,
      truncated,
    },
    dispatched: false,
    approved: false,
  }
}
