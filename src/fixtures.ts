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
    [
      'Design review',
      'Waiting for the accessibility pass before updating the navigation.',
      'waiting',
    ],
    [
      'Rebuild the search index',
      'Comparing cold and warm queries against the same corpus.',
      'working',
    ],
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
import type { Adoption } from './adoption'
import type { History } from './history'
export function sampleUsage(): Adoption {
  const at = Date.now()
  return {
    days: 7,
    at,
    offline: false,
    rows: [
      {
        id: '0',
        chats: 12,
        skipped: 0,
        status: 'ok',
        usage: {
          reads: { 'empirical-verify': 6, 'poteto-bot-core': 3 },
          counts: { verify_empirically: 12, pstack_route: 4, check_benchmark: 2 },
          totalReads: 9,
          success: 18,
          failed: 0,
          pending: 0,
          calls: 18,
          last: at - 5 * 60000,
          failureRate: 0,
        },
      },
      {
        id: '1',
        chats: 9,
        skipped: 0,
        status: 'ok',
        usage: {
          reads: { 'empirical-verify': 5 },
          counts: { verify_empirically: 8 },
          totalReads: 5,
          success: 7,
          failed: 1,
          pending: 0,
          calls: 8,
          last: at - 42 * 60000,
          failureRate: 12.5,
        },
      },
      {
        id: '2',
        chats: 6,
        skipped: 1,
        status: 'partial',
        usage: {
          reads: {},
          counts: {},
          totalReads: 0,
          success: 0,
          failed: 0,
          pending: 0,
          calls: 0,
          last: null,
          failureRate: null,
        },
      },
    ],
  }
}
export function sampleQuality(): History {
  return {
    delta: null,
    regression: false,
    ignored: 0,
    entries: [
      {
        at: Date.now() - 3600000,
        suite: 'e'.repeat(64),
        protocol: 'f'.repeat(64),
        pairs: 3,
        author: 'Google',
        judge: 'Anthropic',
        results: [
          {
            arm: 'baseline',
            n: 3,
            mean: 70,
            orderGap: 0,
            tokens: 12000,
            calls: 0,
            reads: 0,
            used: 0,
          },
          {
            arm: 'skills',
            n: 3,
            mean: 83.3,
            orderGap: 6.7,
            tokens: 16400,
            calls: 0,
            reads: 5,
            used: 0,
          },
          {
            arm: 'companion',
            n: 3,
            mean: 90,
            orderGap: 6.7,
            tokens: 21100,
            calls: 5,
            reads: 5,
            used: 3,
          },
        ],
        reasons: ['Token cost exceeds budget'],
        decision: 'review',
      },
    ],
  }
}
