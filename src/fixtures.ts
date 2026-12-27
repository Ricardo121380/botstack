import type { Board } from './protocol.ts'
import type { Setup } from './readiness.ts'
export function sampleSetup(): Setup[] {
  return [
    { id: '0', state: 'own', profile: 'verification', matched: ['empirical-verify'], modified: [] },
    {
      id: '1',
      state: 'own',
      profile: 'research',
      matched: ['reframe-sharpen'],
      modified: ['empirical-verify'],
    },
    { id: '2', state: 'unlisted', matched: ['ketchup-brief'], modified: [] },
  ]
}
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
    assignments: [
      { id: '0', role: 'coordinator', lane: 'front' },
      { id: '1', role: 'research', lane: 'specialist' },
      { id: '2', role: 'judge', lane: 'independent' },
    ],
    policyHash: 'a'.repeat(12),
    memory: [
      { id: '0', freshness: 'conflict', conflicts: 1, lines: [7] },
      { id: '1', freshness: 'unknown', conflicts: 0, lines: [] },
    ],
    episodes: [
      { id: 'sample', name: 'Demo', rev: 3, active: 2, consistent: true, policyStale: false },
    ],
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
      leanAdvice: false,
      launchTrace: true,
      protectVerification: true,
      handoffGuard: true,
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
  return { ...demo(), memory: [], episodes: [], fleet: [], inbox: [], needs: 0, over: 0 }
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
        stages: {
          installed: true,
          discovered: 14,
          invoked: { production: 12, synthetic: 2, unclassified: 4 },
          acked: 1,
        },
        signals: {
          compacted: 3,
          workerCompacted: 1,
          cliffs: 1,
          boundary: 1,
          rewind: 0,
          workerHandoff: 1,
          workerPrepare: 0,
          workers: 2,
          partial: false,
        },
        context: { samples: 18, median: 22600, peak: 45200 },
        pressure: { open: 9, measured: 8, prepare: 0, handoff: 0 },
        skipped: 0,
        status: 'ok',
        usage: {
          reads: { 'empirical-verify': 6, 'poteto-bot-core': 3 },
          counts: { verify_empirically: 12, pstack_route: 4, check_benchmark: 2 },
          schemaReads: 14,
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
        reportedContext: { samples: 22, median: 88000, peak: 470000 },
        pressure: { open: 5, measured: 4, prepare: 1, handoff: 1 },
        attention: [
          {
            ref: 'demo-handoff',
            tokens: 470000,
            at: at - 900000,
            action: 'handoff',
            kind: 'report',
          },
          {
            ref: 'demo-prepare',
            tokens: 326000,
            at: at - 1800000,
            action: 'prepare',
            kind: 'report',
          },
        ],
        skipped: 0,
        status: 'ok',
        usage: {
          reads: { 'empirical-verify': 5 },
          counts: { verify_empirically: 8 },
          schemaReads: 8,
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
        pressure: { open: 4, measured: 0, prepare: 0, handoff: 0 },
        skipped: 1,
        status: 'partial',
        usage: {
          reads: {},
          counts: {},
          schemaReads: 0,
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

import type { Ledger } from './ledger'
// Anonymous aggregates from the public synthetic fixture. No local trial is installed.
export function sampleBudget(): Ledger {
  return {
    ignored: 0,
    latest: {
      protocol: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      author: 'Google',
      judge: 'Anthropic',
      groups: [
        {
          arm: 'baseline',
          n: 6,
          mean: 66.7,
          orderGap: 6.7,
          tokens: 23473,
          calls: 0,
          reads: 0,
          used: 0,
          total: 140838,
          schemas: 0,
        },
        {
          arm: 'lean',
          n: 6,
          mean: 70,
          orderGap: 0,
          tokens: 23224,
          calls: 0,
          reads: 0,
          used: 0,
          total: 139344,
          schemas: 0,
        },
        {
          arm: 'full',
          n: 6,
          mean: 80,
          orderGap: 6.7,
          tokens: 43100,
          calls: 3,
          reads: 3,
          used: 2,
          total: 258600,
          schemas: 3,
        },
      ],
      saving: 46.1,
      reasons: ['Single-task regression', 'Quality below target'],
      decision: 'review',
      at: 0,
      suite: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      losses: 3,
    },
  }
}

export function sampleFlow(): import('./operations.ts').Flow {
  return {
    days: 7,
    at: Date.now(),
    answeredCards: 5,
    questions: 14,
    batched: 3,
    unmeasuredAsks: 0,
    reopened: 1,
    longest: { roleId: '2', seconds: 1800 },
    workload: {
      linked: 18,
      matched: 18,
      failed: 2,
      retries: 2,
      completed: 15,
      pending: 1,
      cards: 6,
      review: [
        {
          owner: '0',
          number: 42,
          replies: 2,
          linked: 8,
          matched: 8,
          failed: 2,
          retries: 2,
          completed: 6,
          pending: 0,
        },
      ],
      partial: false,
    },
    chains: 6,
    handoffs: 25,
    retained: 23,
    medianChars: 748,
    medianBytes: 912,
    p95Bytes: 1480,
    over1600: 1,
    long: 1,
    wakeup: {
      backgroundReturns: 6,
      coordinatorWoken: 5,
      unawakened: 1,
      medianWakeSeconds: 42,
      coverage: 'observed',
    },
    receiverReads: {
      sessions: 8,
      totalReads: 14,
      medianPerSession: 2,
      partial: false,
      coverage: 'observed',
    },
    repeat: 2,
    unanswered: 1,
    pending: 2,
    replySeconds: 384,
    decisions: 10,
    answers: 7,
    finished: 6,
    missing: [],
    members: [
      {
        id: '0',
        answers: 5,
        decisions: 7,
        deliveries: 3,
        handoffs: 18,
        received: 7,
        missing: 0,
        overdue: 0,
      },
      {
        id: '1',
        answers: 2,
        decisions: 3,
        deliveries: 2,
        handoffs: 4,
        received: 9,
        missing: 0,
        overdue: 1,
      },
      {
        id: '2',
        answers: 0,
        decisions: 0,
        deliveries: 1,
        handoffs: 3,
        received: 9,
        missing: 1,
        overdue: 0,
      },
    ],
  }
}
