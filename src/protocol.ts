import type { Action, Preview } from './library.ts'
import type { Snapshot } from './local.ts'
export type Board = Snapshot & {
  stats: Record<string, string | number>
  routes: string[]
  bias: string[]
}
declare module 'orca' {
  interface PluginRequests {
    fleet: { output: Board }
    health: { output: { text: string } }
    activity: { input: { bot: string }; output: { text: string } }
    preview: { input: Action; output: Preview }
    confirm: { input: { ticket: string }; output: { message: string } }
    open: {
      input: { kind: 'chat' | 'workspace' | 'file' | 'linked'; id: string; index?: number }
      output: { opened: boolean }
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
