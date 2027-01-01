import { randomUUID } from 'node:crypto'
import {
  lstatSync,
  mkdirSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { leak, privatePath, safe } from './core.ts'
import { decisions, readEpisode, sanitized } from './episode.ts'
import {
  BANK_ID_RE,
  createHindsightClient,
  DOC_ID_RE,
  validateEndpoint,
  type HindsightClient,
  type HindsightEndpoint,
  type RetainItem,
} from './hindsight.ts'
import { digest, regular, within } from './fs.ts'
import { replayHistory } from './history-replay.ts'
import { policyHash, type Policy } from './policy.ts'

export type RegisteredProject = {
  projectId: string
  label: string
  workspacePath: string
  bankId: string
  approvedSources: string[]
  status: 'active' | 'paused' | 'revoked'
  updatedAt: number
}

export type MemoryRegistry = {
  schemaVersion: 1
  endpoint?: HindsightEndpoint
  projects: Record<string, RegisteredProject>
}

export type IndexedBlock = {
  blockId: string
  projectId: string
  bankId: string
  documentId: string
  relPath: string
  sourceRev: number
  contentHash: string
  supersedes?: string
  kind: 'confirmed_source' | 'approved_proposal'
  decisionIds?: string[]
  indexedAt: number
  status: 'active' | 'revoked' | 'pending_remote_cleanup'
}

export type MemoryManifest = {
  schemaVersion: 1
  blocks: Record<string, IndexedBlock>
  tombstones: {
    documents: string[]
    decisions: string[]
    projects: string[]
  }
}

export type MemoryProposal = {
  proposalId: string
  projectId: string
  authorRole: string
  sourceRev: number
  summary: string
  evidenceRef: string
  decisionId?: string
  status: 'pending' | 'approved' | 'rejected' | 'revoked'
  createdAt: number
  resolvedAt?: number
  documentId?: string
}

export type ProposalStore = {
  schemaVersion: 1
  proposals: Record<string, MemoryProposal>
}

export function memoryStoreDir(root?: { data: string }): string {
  const override = process.env.BOTSTACK_MEMORY_DIR?.trim()
  if (override) return override
  if (root?.data) return join(root.data, 'botstack-memory')
  throw Error('Missing memory directory')
}

function ensureDir(dir: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
}

function atomicWriteJson(file: string, value: unknown) {
  const text = JSON.stringify(value, null, 2) + '\n'
  const expected = digest(text)
  const tmp = file + '.' + randomUUID()
  writeFileSync(tmp, text, { flag: 'wx', mode: 0o600 })
  renameSync(tmp, file)
  if (digest(regular(file)) !== expected) throw Error('Memory store readback mismatch')
}

function readJsonOr<T>(file: string, fallback: T): T {
  const st = lstatSync(file, { throwIfNoEntry: false })
  if (!st) return fallback
  if (st.isSymbolicLink() || !st.isFile()) throw Error('Unsafe memory store file')
  return JSON.parse(regular(file)) as T
}

export function loadRegistry(dir: string): MemoryRegistry {
  const raw = readJsonOr<MemoryRegistry>(join(dir, 'registry.json'), {
    schemaVersion: 1,
    projects: {},
  })
  return {
    schemaVersion: 1,
    ...(raw.endpoint ? { endpoint: raw.endpoint } : {}),
    projects: raw.projects && typeof raw.projects === 'object' ? raw.projects : {},
  }
}

export function saveRegistry(dir: string, reg: MemoryRegistry) {
  ensureDir(dir)
  atomicWriteJson(join(dir, 'registry.json'), reg)
}

export function loadManifest(dir: string): MemoryManifest {
  const raw = readJsonOr<MemoryManifest>(join(dir, 'manifest.json'), {
    schemaVersion: 1,
    blocks: {},
    tombstones: { documents: [], decisions: [], projects: [] },
  })
  return {
    schemaVersion: 1,
    blocks: raw.blocks && typeof raw.blocks === 'object' ? raw.blocks : {},
    tombstones: {
      documents: Array.isArray(raw.tombstones?.documents) ? [...raw.tombstones.documents] : [],
      decisions: Array.isArray(raw.tombstones?.decisions) ? [...raw.tombstones.decisions] : [],
      projects: Array.isArray(raw.tombstones?.projects) ? [...raw.tombstones.projects] : [],
    },
  }
}

export function saveManifest(dir: string, manifest: MemoryManifest) {
  ensureDir(dir)
  atomicWriteJson(join(dir, 'manifest.json'), manifest)
}

export function loadProposals(dir: string): ProposalStore {
  const raw = readJsonOr<ProposalStore>(join(dir, 'proposals.json'), {
    schemaVersion: 1,
    proposals: {},
  })
  return {
    schemaVersion: 1,
    proposals: raw.proposals && typeof raw.proposals === 'object' ? raw.proposals : {},
  }
}

export function saveProposals(dir: string, store: ProposalStore) {
  ensureDir(dir)
  atomicWriteJson(join(dir, 'proposals.json'), store)
}

export function projectIdFor(canonicalPath: string) {
  return 'proj_' + digest(canonicalPath).slice(0, 12)
}

export function defaultBankFor(projectId: string) {
  return 'botstack-' + projectId.replaceAll('_', '-')
}

function assertCleanRelPath(base: string, relPath: string): string {
  if (
    typeof relPath !== 'string' ||
    !relPath.trim() ||
    isAbsolute(relPath) ||
    relPath.length > 220 ||
    /[\u0000-\u001f\u007f]/.test(relPath)
  )
    throw Error('Invalid approved source relative path')
  const norm = relPath.replaceAll('\\', '/').trim()
  if (norm.split('/').some((part) => part === '' || part === '.' || part === '..'))
    throw Error('Path traversal rejected')
  const full = resolve(base, norm)
  const rel = relative(base, full)
  if (!rel || rel.startsWith('..' + sep) || rel === '..' || isAbsolute(rel))
    throw Error('Source escapes project root')
  let cur = base
  for (const part of norm.split('/')) {
    cur = join(cur, part)
    const st = lstatSync(cur, { throwIfNoEntry: false })
    if (st?.isSymbolicLink()) throw Error('Symlink sources are forbidden')
  }
  const st = lstatSync(full, { throwIfNoEntry: false })
  if (!st || !st.isFile()) throw Error('Approved source file not found: ' + norm)
  if (!within(base, full)) throw Error('Source outside project')
  return norm
}

export function registerProject(
  dir: string,
  input: {
    workspacePath: string
    label: string
    approvedSources: string[]
    bankId?: string
    endpoint?: HindsightEndpoint
    status?: 'active' | 'paused'
  },
  now = Date.now(),
): RegisteredProject {
  if (!input || typeof input.workspacePath !== 'string' || !isAbsolute(input.workspacePath))
    throw Error('Supply an absolute canonical project path')
  const canonicalPath = realpathSync(input.workspacePath)
  if (!lstatSync(canonicalPath).isDirectory()) throw Error('Project path must be a directory')
  const label = safe(input.label, 80)
  if (!label || leak.test(label) || privatePath.test(label))
    throw Error('Supply a short, leak-free project label')
  if (
    !Array.isArray(input.approvedSources) ||
    !input.approvedSources.length ||
    input.approvedSources.length > 32
  )
    throw Error('Supply 1–32 approved relative source files')
  const sources = [...new Set(input.approvedSources.map((s) => assertCleanRelPath(canonicalPath, s)))]
  const projectId = projectIdFor(canonicalPath)
  const bankId = input.bankId?.trim() || defaultBankFor(projectId)
  if (!BANK_ID_RE.test(bankId)) throw Error('Invalid bankId')
  const reg = loadRegistry(dir)
  if (input.endpoint) {
    validateEndpoint(input.endpoint)
    reg.endpoint = input.endpoint
  }
  const entry: RegisteredProject = {
    projectId,
    label,
    workspacePath: canonicalPath,
    bankId,
    approvedSources: sources,
    status: input.status ?? 'active',
    updatedAt: now,
  }
  reg.projects[projectId] = entry
  saveRegistry(dir, reg)
  return entry
}

export function findProjectByPath(
  reg: MemoryRegistry,
  projectDir: string,
): RegisteredProject | undefined {
  let canonicalPath: string
  try {
    canonicalPath = realpathSync(projectDir)
  } catch {
    return undefined
  }
  const direct = reg.projects[projectIdFor(canonicalPath)]
  if (direct && direct.workspacePath === canonicalPath) return direct
  return Object.values(reg.projects).find((p) => p.workspacePath === canonicalPath)
}

export type PlannedChunk = {
  blockId: string
  documentId: string
  relPath: string
  sourceRev: number
  contentHash: string
  content: string
  tags: string[]
  decisionIds: string[]
}

const safeTagPart = (s: string) =>
  s
    .replaceAll('\\', '/')
    .replace(/[^A-Za-z0-9_.:/-]/g, '_')
    .slice(0, 64)

function sanitizeChunk(text: string): string {
  if (leak.test(text)) throw Error('Refused to index text containing a suspected credential')
  return text.replace(privatePath, '[local-path]').trim()
}

function splitMarkdown(text: string, maxChars = 3400): string[] {
  const sections = text.split(/(?=^#{1,3}\s+)/m).map((s) => s.trim()).filter(Boolean)
  const out: string[] = []
  for (const sec of sections.length ? sections : [text.trim()]) {
    if (!sec) continue
    if (sec.length <= maxChars) {
      out.push(sec)
      continue
    }
    let cur = ''
    for (const para of sec.split(/\n{2,}/)) {
      const piece = para.trim()
      if (!piece) continue
      if (piece.length > maxChars) {
        if (cur) {
          out.push(cur)
          cur = ''
        }
        for (let i = 0; i < piece.length; i += maxChars) out.push(piece.slice(i, i + maxChars))
        continue
      }
      if (cur && cur.length + 2 + piece.length > maxChars) {
        out.push(cur)
        cur = piece
      } else {
        cur = cur ? cur + '\n\n' + piece : piece
      }
    }
    if (cur) out.push(cur)
  }
  return out
}

export function buildSourceChunks(
  project: RegisteredProject,
  policy: Policy,
): { chunks: PlannedChunk[]; sourceRev: number; revokedDecisionIds: string[] } {
  const canonicalPath = realpathSync(project.workspacePath)
  const pHash = policyHash(policy).full
  let sourceRev = 0
  let activeDecisionIds = new Set<string>()
  let revokedDecisionIds: string[] = []

  const hasPlanState = lstatSync(join(canonicalPath, 'plan', 'STATE.json'), {
    throwIfNoEntry: false,
  })?.isFile()
  const needsEpisodeConsistency =
    hasPlanState &&
    project.approvedSources.some((s) => s === 'plan/STATE.json' || s === 'plan/DECISIONS.md')

  let compactState: Record<string, unknown> | undefined
  let episodePolicyStale = false
  if (needsEpisodeConsistency) {
    const ep = readEpisode(canonicalPath, 'compact', pHash)
    if (!ep.consistent)
      throw Error('Reconcile episode STATE.json and DECISIONS.md before indexing')
    episodePolicyStale = ep.policyStale === true
    sourceRev = ep.state.rev
    activeDecisionIds = new Set(decisions(ep.state).map((d) => d.decisionId).filter(Boolean))
    revokedDecisionIds = Array.isArray(ep.state.revokedDecisionIds)
      ? ep.state.revokedDecisionIds.filter((x): x is string => typeof x === 'string')
      : []
    compactState = ep.state
  }

  const chunks: PlannedChunk[] = []
  for (const rawRel of project.approvedSources) {
    const relPath = assertCleanRelPath(canonicalPath, rawRel)
    const fullPath = join(canonicalPath, relPath)
    if (relPath === 'plan/STATE.json' && compactState) {
      const summary = sanitized({
        episode: compactState.episode,
        series: compactState.series,
        version: compactState.version,
        currentGate: compactState.currentGate,
        currentRound: compactState.currentRound,
        rev: compactState.rev,
        pendingGate: compactState.pendingGate,
        nextAction: compactState.nextAction,
        doNotRepeat: compactState.doNotRepeat,
      })
      const content = sanitizeChunk(
        '[' + relPath + ' rev=' + sourceRev + ']\n' + JSON.stringify(summary, null, 2),
      )
      const blockId = project.projectId + ':' + relPath + '#summary'
      const contentHash = digest(content)
      chunks.push({
        blockId,
        documentId: project.projectId + '__' + digest(blockId).slice(0, 12) + '__' + contentHash.slice(0, 12),
        relPath,
        sourceRev,
        contentHash,
        content,
        tags: [
          'project:' + project.projectId,
          'kind:confirmed_source',
          'status:confirmed',
          'rev:' + sourceRev,
          'source:' + safeTagPart(relPath),
          ...(episodePolicyStale ? ['policy:stale'] : []),
        ],
        decisionIds: [],
      })
      for (const dec of decisions(compactState as Parameters<typeof decisions>[0])) {
        if (!dec.decisionId || revokedDecisionIds.includes(dec.decisionId)) continue
        const decBody = sanitizeChunk(
          '[' +
            relPath +
            ' decision=' +
            dec.decisionId +
            ' rev=' +
            sourceRev +
            ']\n' +
            JSON.stringify(sanitized(dec), null, 2),
        )
        const dBlockId = project.projectId + ':' + relPath + '#decision:' + dec.decisionId
        const dHash = digest(decBody)
        chunks.push({
          blockId: dBlockId,
          documentId:
            project.projectId + '__' + digest(dBlockId).slice(0, 12) + '__' + dHash.slice(0, 12),
          relPath,
          sourceRev,
          contentHash: dHash,
          content: decBody.slice(0, 4000),
          tags: [
            'project:' + project.projectId,
            'kind:confirmed_source',
            'status:confirmed',
            'rev:' + sourceRev,
            'source:' + safeTagPart(relPath),
            'decision:' + safeTagPart(dec.decisionId),
          ],
          decisionIds: [dec.decisionId],
        })
      }
      continue
    }

    if (relPath === 'plan/DECISIONS.md' && needsEpisodeConsistency) {
      const rawMd = regular(fullPath)
      const blocks = [
        ...rawMd.matchAll(/^```json\s*<!--\s*episode-event\s*-->\s*\n([\s\S]*?)^```\s*$/gm),
      ]
      for (const ev of replayHistory(blocks.map((m) => JSON.parse(m[1])))) {
        const decId = typeof ev.decisionId === 'string' ? ev.decisionId : ''
        // Index ONLY currently active decisions; never index revoked or superseded events.
        if (!decId || !activeDecisionIds.has(decId) || revokedDecisionIds.includes(decId)) continue
        const body = sanitizeChunk(
          '[' +
            relPath +
            ' decision=' +
            decId +
            ' rev=' +
            String(ev.rev ?? sourceRev) +
            ']\n' +
            JSON.stringify(sanitized(ev), null, 2),
        )
        const bId = project.projectId + ':' + relPath + '#event:' + decId
        const cHash = digest(body)
        chunks.push({
          blockId: bId,
          documentId: project.projectId + '__' + digest(bId).slice(0, 12) + '__' + cHash.slice(0, 12),
          relPath,
          sourceRev: typeof ev.rev === 'number' ? ev.rev : sourceRev,
          contentHash: cHash,
          content: body.slice(0, 4000),
          tags: [
            'project:' + project.projectId,
            'kind:confirmed_source',
            'status:confirmed',
            'rev:' + String(ev.rev ?? sourceRev),
            'source:' + safeTagPart(relPath),
            'decision:' + safeTagPart(decId),
          ],
          decisionIds: [decId],
        })
      }
      continue
    }

    // Confirmed markdown / json / text documents
    const raw = regular(fullPath)
    const pieces = splitMarkdown(raw)
    for (const [idx, piece] of pieces.entries()) {
      const content = sanitizeChunk('[' + relPath + ' #' + (idx + 1) + ']\n' + piece)
      if (!content) continue
      const bId = project.projectId + ':' + relPath + '#s' + idx
      const cHash = digest(content)
      chunks.push({
        blockId: bId,
        documentId: project.projectId + '__' + digest(bId).slice(0, 12) + '__' + cHash.slice(0, 12),
        relPath,
        sourceRev,
        contentHash: cHash,
        content,
        tags: [
          'project:' + project.projectId,
          'kind:confirmed_source',
          'status:confirmed',
          'rev:' + sourceRev,
          'source:' + safeTagPart(relPath),
          ...(episodePolicyStale ? ['policy:stale'] : []),
        ],
        decisionIds: [],
      })
    }
  }
  return { chunks, sourceRev, revokedDecisionIds }
}

export type SyncPlan = {
  projectId: string
  bankId: string
  sourceRev: number
  unchanged: number
  toRetain: PlannedChunk[]
  toReplace: { oldDocumentId: string; next: PlannedChunk }[]
  toRemove: IndexedBlock[]
  revokedDecisionIds: string[]
}

export function planProjectSync(
  dir: string,
  projectId: string,
  policy: Policy,
): SyncPlan {
  const reg = loadRegistry(dir)
  const project = reg.projects[projectId]
  if (!project || project.status !== 'active')
    throw Error('Register an active project before syncing memory')
  const manifest = loadManifest(dir)
  const { chunks, sourceRev, revokedDecisionIds } = buildSourceChunks(project, policy)

  const existingByBlock = new Map<string, IndexedBlock>()
  for (const b of Object.values(manifest.blocks)) {
    if (
      b.projectId === projectId &&
      b.kind === 'confirmed_source' &&
      b.status === 'active'
    )
      existingByBlock.set(b.blockId, b)
  }

  let unchanged = 0
  const toRetain: PlannedChunk[] = []
  const toReplace: { oldDocumentId: string; next: PlannedChunk }[] = []
  const seenBlocks = new Set<string>()

  for (const c of chunks) {
    if (manifest.tombstones.documents.includes(c.documentId)) continue
    seenBlocks.add(c.blockId)
    const prev = existingByBlock.get(c.blockId)
    if (prev && prev.contentHash === c.contentHash && prev.documentId === c.documentId) {
      unchanged++
      continue
    }
    if (prev) toReplace.push({ oldDocumentId: prev.documentId, next: c })
    else toRetain.push(c)
  }

  const toRemove: IndexedBlock[] = []
  for (const [bId, b] of existingByBlock) {
    if (!seenBlocks.has(bId)) toRemove.push(b)
  }

  return {
    projectId,
    bankId: project.bankId,
    sourceRev,
    unchanged,
    toRetain,
    toReplace,
    toRemove,
    revokedDecisionIds,
  }
}

export async function applyProjectSync(
  dir: string,
  projectId: string,
  policy: Policy,
  client?: HindsightClient,
  now = Date.now(),
) {
  const reg = loadRegistry(dir)
  const project = reg.projects[projectId]
  if (!project || project.status !== 'active') throw Error('Project is not active')
  const hs = client ?? (reg.endpoint ? createHindsightClient(reg.endpoint) : undefined)
  if (!hs) throw Error('Configure Hindsight endpoint before syncing')
  const plan = planProjectSync(dir, projectId, policy)
  const manifest = loadManifest(dir)

  for (const rawId of plan.revokedDecisionIds) {
    const decId = projectId + ':' + rawId
    if (!manifest.tombstones.decisions.includes(decId)) manifest.tombstones.decisions.push(decId)
  }

  const retainEntries = [...plan.toRetain, ...plan.toReplace.map((r) => r.next)]
  const retained: string[] = []
  for (let i = 0; i < retainEntries.length; i += 8) {
    const batch = retainEntries.slice(i, i + 8)
    const items: RetainItem[] = batch.map((c) => ({
      content: c.content,
      document_id: c.documentId,
      tags: c.tags,
      context: c.relPath + ' rev ' + c.sourceRev,
      metadata: {
        project_id: project.projectId,
        rel_path: c.relPath,
        source_rev: String(c.sourceRev),
        content_hash: c.contentHash,
      },
    }))
    const res = await hs.retain(project.bankId, items)
    if (!res.ok) throw Error('Hindsight retain failed (' + res.status + ')')
    for (const c of batch) {
      const replaced = plan.toReplace.find((r) => r.next.documentId === c.documentId)
      manifest.blocks[c.documentId] = {
        blockId: c.blockId,
        projectId: project.projectId,
        bankId: project.bankId,
        documentId: c.documentId,
        relPath: c.relPath,
        sourceRev: c.sourceRev,
        contentHash: c.contentHash,
        ...(replaced ? { supersedes: replaced.oldDocumentId } : {}),
        kind: 'confirmed_source',
        ...(c.decisionIds.length ? { decisionIds: c.decisionIds } : {}),
        indexedAt: now,
        status: 'active',
      }
      retained.push(c.documentId)
    }
    saveManifest(dir, manifest)
  }

  const obsoleteIds = [
    ...plan.toReplace.map((r) => r.oldDocumentId),
    ...plan.toRemove.map((b) => b.documentId),
  ]
  let deleted = 0,
    pendingCleanup = 0
  for (const oldId of obsoleteIds) {
    if (!manifest.tombstones.documents.includes(oldId)) manifest.tombstones.documents.push(oldId)
    const delRes = await hs.deleteDocument(project.bankId, oldId)
    const prev = manifest.blocks[oldId]
    if (prev) {
      prev.status = delRes.deleted ? 'revoked' : 'pending_remote_cleanup'
    }
    if (delRes.deleted) deleted++
    else pendingCleanup++
  }

  // Readback verification against bank stats
  const readback = await hs.stats(project.bankId)
  saveManifest(dir, manifest)

  return {
    projectId,
    bankId: project.bankId,
    sourceRev: plan.sourceRev,
    unchanged: plan.unchanged,
    retained: retained.length,
    deleted,
    pendingCleanup,
    readbackOk: readback.ok && (readback.failedOperations ?? 0) === 0,
    totalDocuments: readback.totalDocuments ?? null,
  }
}

// Bot conclusions NEVER enter Hindsight directly. They enter the local proposal queue only.
export function submitProposal(
  dir: string,
  input: {
    projectId: string
    authorRole: string
    sourceRev: number
    summary: string
    evidenceRef: string
    decisionId?: string
  },
  now = Date.now(),
): MemoryProposal {
  const reg = loadRegistry(dir)
  if (!reg.projects[input.projectId] || reg.projects[input.projectId].status !== 'active')
    throw Error('Unknown or inactive project for memory proposal')
  if (
    !input.authorRole ||
    typeof input.authorRole !== 'string' ||
    input.authorRole.length > 40 ||
    !Number.isSafeInteger(input.sourceRev) ||
    input.sourceRev < 0
  )
    throw Error('Invalid proposal metadata')
  const summary = input.summary?.trim() ?? ''
  const evidenceRef = input.evidenceRef?.trim() ?? ''
  if (
    !summary ||
    summary.length > 1200 ||
    !evidenceRef ||
    evidenceRef.length > 240 ||
    leak.test(summary) ||
    leak.test(evidenceRef) ||
    privatePath.test(summary) ||
    privatePath.test(evidenceRef)
  )
    throw Error('Proposal must be concise and free of credentials or private paths')
  const proposalId = 'prop_' + digest(JSON.stringify([input.projectId, summary, now, randomUUID()])).slice(0, 12)
  const proposal: MemoryProposal = {
    proposalId,
    projectId: input.projectId,
    authorRole: safe(input.authorRole, 40),
    sourceRev: input.sourceRev,
    summary,
    evidenceRef,
    ...(input.decisionId ? { decisionId: safe(input.decisionId, 80) } : {}),
    status: 'pending',
    createdAt: now,
  }
  const store = loadProposals(dir)
  store.proposals[proposalId] = proposal
  saveProposals(dir, store)
  return proposal
}

export async function approveProposal(
  dir: string,
  proposalId: string,
  client?: HindsightClient,
  now = Date.now(),
) {
  const reg = loadRegistry(dir)
  const store = loadProposals(dir)
  const proposal = store.proposals[proposalId]
  if (!proposal || proposal.status !== 'pending')
    throw Error('Proposal is missing or already resolved')
  const project = reg.projects[proposal.projectId]
  if (!project || project.status !== 'active') throw Error('Project is not active')
  const hs = client ?? (reg.endpoint ? createHindsightClient(reg.endpoint) : undefined)
  if (!hs) throw Error('Configure Hindsight endpoint before approving proposal')

  const content = sanitizeChunk(
    '[approved-proposal ' +
      proposal.proposalId +
      ' rev=' +
      proposal.sourceRev +
      ']\n' +
      proposal.summary +
      '\nEvidence: ' +
      proposal.evidenceRef,
  )
  const contentHash = digest(content)
  const documentId =
    project.projectId + '__prop_' + proposal.proposalId.slice(5) + '__' + contentHash.slice(0, 10)
  if (!DOC_ID_RE.test(documentId)) throw Error('Invalid proposal document id')
  const tags = [
    'project:' + project.projectId,
    'kind:approved_proposal',
    'status:confirmed',
    'rev:' + proposal.sourceRev,
    ...(proposal.decisionId ? ['decision:' + safeTagPart(proposal.decisionId)] : []),
  ]
  const res = await hs.retain(project.bankId, [
    {
      content,
      document_id: documentId,
      tags,
      context: 'approved proposal ' + proposal.proposalId,
      metadata: {
        project_id: project.projectId,
        proposal_id: proposal.proposalId,
        source_rev: String(proposal.sourceRev),
        content_hash: contentHash,
      },
    },
  ])
  if (!res.ok) throw Error('Hindsight retain failed (' + res.status + ')')

  const manifest = loadManifest(dir)
  manifest.blocks[documentId] = {
    blockId: project.projectId + ':proposal:' + proposal.proposalId,
    projectId: project.projectId,
    bankId: project.bankId,
    documentId,
    relPath: 'proposal:' + proposal.proposalId,
    sourceRev: proposal.sourceRev,
    contentHash,
    kind: 'approved_proposal',
    ...(proposal.decisionId ? { decisionIds: [proposal.decisionId] } : {}),
    indexedAt: now,
    status: 'active',
  }
  saveManifest(dir, manifest)

  proposal.status = 'approved'
  proposal.resolvedAt = now
  proposal.documentId = documentId
  saveProposals(dir, store)
  return { proposalId, documentId, bankId: project.bankId, status: 'approved' as const }
}

export function rejectProposal(dir: string, proposalId: string, now = Date.now()) {
  const store = loadProposals(dir)
  const proposal = store.proposals[proposalId]
  if (!proposal || proposal.status !== 'pending')
    throw Error('Proposal is missing or already resolved')
  proposal.status = 'rejected'
  proposal.resolvedAt = now
  saveProposals(dir, store)
  return { proposalId, status: 'rejected' as const }
}

export async function revokeMemory(
  dir: string,
  target:
    | { kind: 'document'; id: string }
    | { kind: 'decision'; id: string }
    | { kind: 'proposal'; id: string }
    | { kind: 'project'; id: string },
  client?: HindsightClient,
  now = Date.now(),
) {
  const reg = loadRegistry(dir)
  const manifest = loadManifest(dir)
  const proposals = loadProposals(dir)
  const affected: IndexedBlock[] = []

  if (target.kind === 'document') {
    if (!manifest.tombstones.documents.includes(target.id))
      manifest.tombstones.documents.push(target.id)
    const b = manifest.blocks[target.id]
    if (b) affected.push(b)
  } else if (target.kind === 'decision') {
    if (!manifest.tombstones.decisions.includes(target.id))
      manifest.tombstones.decisions.push(target.id)
    for (const b of Object.values(manifest.blocks)) {
      if (b.decisionIds?.some((id) => id === target.id || b.projectId + ':' + id === target.id)) {
        if (!manifest.tombstones.documents.includes(b.documentId))
          manifest.tombstones.documents.push(b.documentId)
        affected.push(b)
      }
    }
  } else if (target.kind === 'proposal') {
    const p = proposals.proposals[target.id]
    if (!p) throw Error('Unknown proposal')
    p.status = 'revoked'
    p.resolvedAt = now
    if (p.documentId) {
      if (!manifest.tombstones.documents.includes(p.documentId))
        manifest.tombstones.documents.push(p.documentId)
      const b = manifest.blocks[p.documentId]
      if (b) affected.push(b)
    }
    saveProposals(dir, proposals)
  } else if (target.kind === 'project') {
    if (!manifest.tombstones.projects.includes(target.id))
      manifest.tombstones.projects.push(target.id)
    if (reg.projects[target.id]) {
      reg.projects[target.id].status = 'revoked'
      reg.projects[target.id].updatedAt = now
      saveRegistry(dir, reg)
    }
    for (const b of Object.values(manifest.blocks)) {
      if (b.projectId === target.id) {
        if (!manifest.tombstones.documents.includes(b.documentId))
          manifest.tombstones.documents.push(b.documentId)
        affected.push(b)
      }
    }
  }

  // Step 1: Persist tombstones immediately so reads/recalls block revoked items with 0ms delay.
  for (const b of affected) b.status = 'pending_remote_cleanup'
  saveManifest(dir, manifest)

  // Step 2: Issue remote Hindsight document deletes where endpoint is available.
  const hs = client ?? (reg.endpoint ? createHindsightClient(reg.endpoint) : undefined)
  let remoteDeleted = 0,
    pendingRemoteCleanup = 0
  for (const b of affected) {
    if (!hs) {
      pendingRemoteCleanup++
      continue
    }
    const res = await hs.deleteDocument(b.bankId, b.documentId)
    if (res.deleted) {
      b.status = 'revoked'
      remoteDeleted++
    } else {
      b.status = 'pending_remote_cleanup'
      pendingRemoteCleanup++
    }
  }
  saveManifest(dir, manifest)

  return {
    kind: target.kind,
    id: target.id,
    tombstonedLocally: true,
    affectedDocuments: affected.length,
    remoteDeleted,
    pendingRemoteCleanup,
    status:
      pendingRemoteCleanup > 0
        ? ('tombstoned_pending_remote_cleanup' as const)
        : ('revoked' as const),
  }
}

export function memorySummary(dir: string) {
  const reg = loadRegistry(dir)
  const manifest = loadManifest(dir)
  const proposals = loadProposals(dir)
  const blocks = Object.values(manifest.blocks)
  const pendingProposals = Object.values(proposals.proposals).filter((p) => p.status === 'pending')
  return {
    configured: !!reg.endpoint,
    endpointMode: reg.endpoint?.mode ?? null,
    projects: Object.values(reg.projects).map((p) => ({
      projectId: p.projectId,
      label: p.label,
      bankId: p.bankId,
      status: p.status,
      sources: p.approvedSources.length,
      activeBlocks: blocks.filter((b) => b.projectId === p.projectId && b.status === 'active')
        .length,
      pendingCleanup: blocks.filter(
        (b) => b.projectId === p.projectId && b.status === 'pending_remote_cleanup',
      ).length,
      pendingProposals: pendingProposals.filter((pr) => pr.projectId === p.projectId).length,
    })),
    totals: {
      activeBlocks: blocks.filter((b) => b.status === 'active').length,
      revokedBlocks: blocks.filter((b) => b.status === 'revoked').length,
      pendingCleanup: blocks.filter((b) => b.status === 'pending_remote_cleanup').length,
      pendingProposals: pendingProposals.length,
      tombstones:
        manifest.tombstones.documents.length +
        manifest.tombstones.decisions.length +
        manifest.tombstones.projects.length,
    },
    pendingProposalList: pendingProposals.slice(0, 20).map((p) => ({
      proposalId: p.proposalId,
      projectId: p.projectId,
      authorRole: p.authorRole,
      sourceRev: p.sourceRev,
      summary: safe(p.summary, 160),
      evidenceRef: safe(p.evidenceRef, 120),
      createdAt: p.createdAt,
    })),
  }
}
