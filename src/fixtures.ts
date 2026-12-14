import type { Board } from './protocol.ts'
export function demo(): Board {
  const at = Date.now()
  const names = ['Atlas', 'Beacon', 'Cedar', 'Delta']
  const fleet = names.map((name, i) => ({
    id: String(i),
    name,
    agent: i % 2 ? 'claude' : 'codex',
    server: i === 3 ? 'Studio' : '',
    chats: 7 + i,
    model: '',
    effort: '',
    paused: false,
    latest: 'ok',
    errors: 0,
    score: null,
    prose: null,
    work: 0,
  }))
  const inbox = [
    [
      'Approve the release candidate',
      'All 18 checks passed. Choose whether to publish the signed build or hold it for tomorrow.',
      'needs_you',
    ],
    [
      'Choose a retry budget',
      'Three retries recovered every fixture. A fourth adds 12 seconds to the slowest request.',
      'needs_you',
    ],
    ['Design review', 'Waiting for the accessibility pass before updating the navigation.', 'waiting'],
    ['Rebuild the search index', 'Comparing cold and warm queries against the same corpus.', 'working'],
  ].map(([title, decision, status], i) => ({
    id: String(i),
    number: [42, 18, 31, 9][i],
    name: names[i % 3],
    owner: String(i % 3),
    refs: [],
    chat: 'demo',
    title,
    decision,
    status,
    at: at - [3, 14, 37, 62][i] * 60000,
    automation: '',
  }))
  return {
    fleet,
    inbox,
    needs: 2,
    over: 1,
    at,
    missing: [],
    unreachable: 0,
    routines: [],
    pending: [],
    budget: 32768,
    workspace: null,
    routes: [],
    bias: [],
    policy: {
      contract: true,
      launchTrace: true,
      protectVerification: true,
      promptGuard: true,
      toolBefore: true,
      toolAfter: true,
      destructive: true,
      saveGuard: true,
      strict: false,
      protectTests: false,
    },
    stats: { before: 0, after: 0, blocks: 0, loops: 0, warnings: 0 },
  }
}
export function empty(): Board {
  return { ...demo(), fleet: [], inbox: [], needs: 0, over: 0 }
}
