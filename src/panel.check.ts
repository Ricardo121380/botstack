import { defineCheck } from 'orca/testing'
import { demo, empty, sampleUsage, sampleQuality, sampleBudget, sampleSetup } from './fixtures'
export default defineCheck({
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
    requests: { fleet: demo(), adoption: sampleUsage() },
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
