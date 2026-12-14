import { defineCheck } from 'orca/testing'
import { demo, empty, sampleUsage, sampleQuality, sampleBudget } from './fixtures'
export default defineCheck({
  showcase: { requests: { fleet: demo() } },
  plan: { requests: { fleet: demo() }, persisted: { plugin: { section: 'Plan' } } },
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
