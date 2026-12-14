import { defineCheck } from 'orca/testing'
import { demo, empty } from './fixtures'
export default defineCheck({
  showcase: { requests: { fleet: demo() } },
  plan: { requests: { fleet: demo() }, persisted: { plugin: { section: 'Plan' } } },
  empty: { requests: { fleet: empty() } },
  partial: { requests: { fleet: { ...empty(), needs: null, missing: ['bot-items', 'bot list'] } } },
})
