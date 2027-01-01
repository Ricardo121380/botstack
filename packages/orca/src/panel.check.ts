import { defineCheck } from 'orca/testing'
import {
  demo,
  empty,
  sampleUsage,
  sampleFlow,
  sampleQuality,
  sampleBudget,
  sampleSetup,
} from './fixtures'
export default defineCheck({
  flow: {
    requests: { fleet: demo(), flow: sampleFlow() },
    persisted: { plugin: { section: 'Adoption', activityView: 'Flow' } },
  },
  focused: {
    requests: {
      fleet: {
        ...demo(),
        fleet: [...demo().fleet, { ...demo().fleet[0], id: '4', name: 'Echo' }],
        assignments: [...demo().assignments!, { id: '4', role: 'publishing', lane: 'front' }],
        inbox: demo().inbox.map((x) =>
          x.status === 'working' ? { ...x, owner: '2', name: 'Cedar' } : x,
        ),
      },
    },
  },
  freshness: { requests: { fleet: demo() }, persisted: { plugin: { section: 'Fleet' } } },
  stale: {
    requests: {
      fleet: {
        ...demo(),
        episodes: [
          { id: 'old', name: 'Draft', rev: 7, active: 1, consistent: false, policyStale: true },
        ],
      },
    },
    persisted: { plugin: { section: 'Plan' } },
  },
  showcase: { requests: { fleet: demo() } },
  plan: { requests: { fleet: demo() }, persisted: { plugin: { section: 'Plan' } } },
  setup: {
    requests: { fleet: demo(), readiness: sampleSetup() },
    persisted: { plugin: { section: 'Adoption', activityView: 'Setup' } },
  },
  adoption: {
    requests: {
      fleet: demo(),
      adoption: {
        ...sampleUsage(),
        rows: [
          {
            ...sampleUsage().rows[0],
            snapshots: { open: 9, matched: 8, stale: 1, unknown: 0, staleMemory: 1, staleSoul: 0 },
            workers: {
              sessions: 2,
              partial: false,
              usage: {
                calls: 1,
                failed: 1,
                pending: 0,
                success: 0,
                schemaReads: 0,
                totalReads: 0,
                reads: {},
                counts: { episode_read: 1 },
                failureRate: 100,
                last: Date.now() - 80000,
              },
            },
          },
        ],
      },
    },
    persisted: { plugin: { section: 'Adoption' } },
  },
  budget: {
    requests: { fleet: demo(), budget: sampleBudget() },
    persisted: { plugin: { section: 'Adoption', activityView: 'Budget' } },
  },
  quality: {
    requests: { fleet: demo(), quality: sampleQuality() },
    persisted: { plugin: { section: 'Adoption', activityView: 'Quality' } },
  },
  offline: {
    requests: { fleet: demo(), adoption: { ...sampleUsage(), offline: true, rows: [] } },
    persisted: { plugin: { section: 'Adoption' } },
  },
  empty: { requests: { fleet: empty() } },
  partial: { requests: { fleet: { ...empty(), needs: null, missing: ['bot-items', 'bot list'] } } },
})
