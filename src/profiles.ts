// A single allowlist drives the preview, stdio discovery and dispatch.
export const planning = [
  'pstack_route',
  'reframe_and_sharpen',
  'verify_empirically',
  'check_benchmark',
  'coordinate_work',
  'policy_check',
  'dispatch_validate',
  'checkpoint_propose',
  'project_context',
]
export const toolProfiles = {
  evidence: ['verify_empirically', 'policy_check'],
  verification: ['verify_empirically', 'check_benchmark', 'policy_check', 'episode_read'],
  research: ['reframe_and_sharpen', 'verify_empirically', 'project_context'],
  writing: ['pstack_route', 'reframe_and_sharpen', 'project_context'],
  coordination: [
    'coordinate_work',
    'bot_ketchup',
    'policy_check',
    'episode_read',
    'dispatch_validate',
    'checkpoint_propose',
    'receipt_ack',
    'project_context',
  ],
  publishing: ['bot_ketchup', 'verify_empirically', 'project_context'],
  planning,
  full: [
    ...planning,
    'audit_bot_prose',
    'bot_ketchup',
    'bot_fleet_ops',
    'episode_read',
    'receipt_ack',
  ],
}
export type ToolProfile = keyof typeof toolProfiles

export function profileKey(value: string): ToolProfile {
  if (typeof value !== 'string' || !Object.hasOwn(toolProfiles, value))
    throw Error('Unknown BotStack tool profile')
  return value as ToolProfile
}

export function serverProfile(args: string[]): ToolProfile {
  if (!args.length) return 'full'
  if (args.length === 1 && args[0] === '--planning-only') return 'planning'
  if (args.length !== 1 || !args[0].startsWith('--profile='))
    throw Error('Expected a single BotStack profile')
  return profileKey(args[0].slice('--profile='.length))
}

export function companionCommand(file: string, profile: ToolProfile) {
  if (/["\r\n]/.test(file)) throw Error('Unsupported server path')
  const suffix = profile === 'full' ? '' : ' --profile=' + profileKey(profile)
  const command = 'node ' + (/\s/.test(file) ? '"' + file + '"' : file) + suffix
  return { command, detail: 'node ' + file + suffix }
}

export function registeredProfile(file: string, detail: string): ToolProfile | undefined {
  return (Object.keys(toolProfiles) as ToolProfile[]).find((key) => {
    const expected = companionCommand(file, key)
    return detail === expected.detail || detail === expected.command
  })
}
