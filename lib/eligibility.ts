import evaluation from './policy-evaluation.json'
import policy from './merchant-policy.json'
import type { Order } from './order'

// The simulation is fixed to the day after delivery. A real seller's dates and
// terms are unknown and are never inferred from the public example.
export const exampleAgeDays = 1
export function exampleEligible(order: Order, daysSinceDelivery = exampleAgeDays) {
  const rules = evaluation.result
  return (
    order.mode === 'sample' &&
    order.seller === policy.merchant &&
    Number.isSafeInteger(daysSinceDelivery) &&
    daysSinceDelivery >= 0 &&
    daysSinceDelivery < rules.contactDays &&
    rules.contactDays === 30 &&
    rules.prepaidLabel &&
    rules.refundStandardShipping &&
    rules.replacementNeedsStock &&
    rules.issueBusinessDays === 5
  )
}
