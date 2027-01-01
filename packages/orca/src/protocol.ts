import type { checkReturn, returnRequest, ReturnCheck, ReturnRequest } from '@botstack/core/review'
import type { measurements, Measurements } from '@botstack/core/measurements'
import type {
  ReturnNote,
  returnNote,
  Assignment,
  BoundDelta,
  Delta,
  Choice,
  DecisionReply,
  delivery,
  batchDecisions,
  routeDecisionReply,
} from '@botstack/core/delivery'
import type { ProjectContextResult } from '@botstack/core/memory-context'
import type { memorySummary } from '@botstack/core/memory-store'
import type { Flow, RunCosts } from './operations.ts'
import type { Retiming, Screening, retime, screen } from '@botstack/core/media'
import type { Adoption, WindowDays } from './adoption.ts'
import type { Setup } from './readiness.ts'
import type { Ledger } from '@botstack/core/ledger'
import type { brief } from '@botstack/core/brief'
import type { History } from '@botstack/core/quality-history'
import type { Benchmark, benchmark } from '@botstack/core/benchmark'
import type { Team, coordinate } from '@botstack/core/team'
import type { Switch } from './actions.ts'
import type { route, verify } from '@botstack/core/core'
import type { Action, Preview } from '@botstack/core/library'
import type { Snapshot } from './local.ts'
export type Board = Snapshot & {
  assignments?: Assignment[]
  policyHash?: string
  memory?: { id: string; freshness: string; conflicts: number; lines: number[] }[]
  sharedAvailable?: boolean
  sharedSelected?: boolean
  episodes?: {
    id: string
    name: string
    rev: number
    active: number
    policyStale: boolean
    consistent: boolean
  }[]
  memoryMeta?: ReturnType<typeof memorySummary>
  policy?: Record<Switch, boolean>
  stats: Record<string, string | number>
  routes: string[]
  bias: string[]
}
declare module 'orca' {
  interface PluginRequests {
    sharedEpisodes: { input: { enabled: boolean }; output: { enabled: boolean } }
    flow: { input: { days: WindowDays }; output: Flow }
    runCosts: { input: { days: WindowDays }; output: RunCosts }
    draftDelivery: {
      input: Delta | { episodeId: string; draft: BoundDelta }
      output: ReturnType<typeof delivery> & { bound: boolean; executed: boolean }
    }
    returnRequest: { input: ReturnRequest; output: ReturnType<typeof returnRequest> }
    checkReturn: { input: ReturnCheck; output: ReturnType<typeof checkReturn> }
    draftReport: { input: ReturnNote; output: ReturnType<typeof returnNote> }
    batchDecisions: { input: { choices: Choice[] }; output: ReturnType<typeof batchDecisions> }
    routeDecisionReply: { input: DecisionReply; output: ReturnType<typeof routeDecisionReply> }
    resumeProject: { input: { id: string }; output: ProjectContextResult }
    memoryStatus: {
      output: ReturnType<typeof memorySummary> & {
        health: { ok: boolean; status: string } | null
      }
    }
    checkMedia: { input: Measurements; output: ReturnType<typeof measurements> }
    screenExport: { input: Screening; output: ReturnType<typeof screen> }
    retime: { input: Retiming; output: ReturnType<typeof retime> }
    episodeBrief: { input: { id: string }; output: { text: string } }
    adoption: { input: { days: WindowDays }; output: Adoption }
    readiness: { output: Setup[] }
    openContextChat: { input: { bot: string; ref: string }; output: { opened: boolean } }
    quality: { output: History }
    budget: { output: Ledger }
    brief: { input: { goal: string }; output: ReturnType<typeof brief> }
    benchmark: { input: Benchmark; output: ReturnType<typeof benchmark> }
    policy: { output: Record<Switch, boolean> }
    team: { input: Team; output: ReturnType<typeof coordinate> }
    workflow: {
      input: { goal: string; playbook?: string }
      output: { plan: ReturnType<typeof route>; rewrite: string }
    }
    evidence: { input: { map: unknown[]; claim?: string }; output: ReturnType<typeof verify> }
    fleet: { output: Board }
    health: { output: { text: string } }
    activity: { input: { bot: string }; output: { text: string } }
    preview: { input: Action; output: Preview }
    confirm: { input: { ticket: string }; output: { message: string } }
    open: {
      input: { kind: 'desk' | 'chat' | 'workspace' | 'file' | 'linked'; id: string; index?: number }
      output: { opened: boolean }
    }
    entry: {
      output: { policyPath: string; workspace?: string | undefined; root: string }
    }
    metrics: {
      output: {
        events: number
        blocks: number
        api: string
        needs: number | null
        bots: number
        over: number
        missing: string[]
      }
    }
  }
  interface PluginPanelEvents {
    changed: { at: number }
  }
}
