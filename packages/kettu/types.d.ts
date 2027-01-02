import '@kettuai/plugin-api'

declare module '@kettuai/plugin-api' {
  interface KettuSettings {
    // Shared scope & toggle settings across modular BotStack plugins
    enabled: boolean
    sessionScope: 'bots_only' | 'bots_and_automation' | 'all_sessions'
    strictMode: boolean

    // botstack-pstack-router
    briefMode: 'lean' | 'standard'
    preserveReadOnly: boolean

    // botstack-context-guard
    prepareTokens: number
    handoffTokens: number
    handoffBudgetBytes: number
    mediaGuard: boolean

    // botstack-execution-guard
    loopLimit: number
    blockDestructive: boolean
    blockSecrets: boolean
    protectTests: boolean
    bannedModels: string
    bannedEfforts: string
    bannedRules: string

    // botstack-prose-diet
    proseBudgetBytes: number
    guardMemoryWrites: boolean

    // botstack-empirical-verify
    attachVerifyChecklist: boolean
    requireNegativeControl: boolean
  }
}
