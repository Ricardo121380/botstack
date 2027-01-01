import { contractFor, prefix, route, verificationOnly } from './workflow.ts'

// Only self-contained, advisory prompts qualify. Authorization is always inherited.
const advisory =
  /仅分析|只分析|只做规划|先给.{0,4}方案|仅给.{0,4}(?:判断|建议|方案)|plan only|analysis only|advice only|use only (?:the )?(?:supplied|provided)/i
const explicit =
  /botstack|\bpstack\b|\bmcp\b|\bskills?\b|\btools?\b|工具|技能|实测|亲自|实际运行|联网查|打开文件|调用|查阅|check_benchmark|verify_empirically|coordinate_work|reframe_and_sharpen|pstack_route/i
export const byteCeiling = 384

export function brief(prompt: string) {
  if (typeof prompt !== 'string' || !prompt.trim()) throw Error('Provide a non-empty prompt')
  if (prompt.trimStart().startsWith(prefix + ' '))
    return { mode: 'existing', header: '', bytes: 0, standardBytes: 0 } as const
  const standard = contractFor(prompt)
  const bytes = (s: string) => new TextEncoder().encode(s).length
  const standardBytes = bytes(standard)
  if (
    prompt.length <= 4000 &&
    advisory.test(prompt) &&
    !verificationOnly.test(prompt) &&
    !explicit.test(prompt)
  ) {
    const plan = route(prompt)
    if (plan.inline)
      return { mode: 'standard', header: standard, bytes: standardBytes, standardBytes } as const
    const label = plan.source === 'fallback' ? 'task' : plan.playbook
    const hint =
      plan.source === 'fallback'
        ? 'Name the constraint that would change the decision.'
        : plan.guidance[0]
    const header =
      [
        prefix,
        label,
        '· Read only. Use supplied facts. Skip optional lookups.',
        'Give decision, evidence and gaps. Test a counterexample. State a reversible next step and stop rule. No invented claims.',
        hint,
      ].join(' ') + '\n'
    if (bytes(header) <= Math.min(byteCeiling, standardBytes))
      return { mode: 'lean', header, bytes: bytes(header), standardBytes } as const
  }
  return { mode: 'standard', header: standard, bytes: standardBytes, standardBytes } as const
}
