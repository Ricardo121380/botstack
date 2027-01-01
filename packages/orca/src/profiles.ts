export * from '@botstack/core/profiles'
import { profileKey, toolProfiles, type ToolProfile } from '@botstack/core/profiles'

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
