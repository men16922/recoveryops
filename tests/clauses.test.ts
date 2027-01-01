import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanPolicy, findClauses, policyLimit, relevant, suggested } from '../lib/clauses'
import { initial, transition as act, type Case } from '../lib/machine'
import { missingShipping, personalOrder, practice } from '../lib/order'
import { letter } from '../lib/letter'

const quotes = (text: string, goal: 'REFUND' | 'EXCHANGE' = 'REFUND') => {
  const found = findClauses(text)
  const ids = suggested(found, goal)
  return relevant(found, goal)
    .filter((c) => ids.includes(c.id))
    .map((c) => c.text)
}
const order = personalOrder(practice)!
const review = () => act(initial('private'), { type: 'order', order })
const write = (s: Case, follow?: { gap: number; received: string }) =>
  letter(s.order!, s.goal, false, s.guided, follow, s.quotes)

test('T14 the seller-error sentence is chosen over the change-of-mind sentence', () => {
  const found = quotes(practice.policy)
  assert.deepEqual(found, [
    'For incorrect items we refund the item price and the original shipping charge.',
    'If we sent the wrong item or size, email us within 30 days of delivery and we will send a prepaid return label.',
  ])
  for (const text of found) assert.ok(practice.policy.includes(text), 'quotes are verbatim')
})

test('T14 exceptions, denials and the shopper’s own mistake are read in the right direction', () => {
  const covered = [
    'Original shipping is non-refundable unless we sent you the wrong item.',
    'We refund original shipping charges if the order is not as described.',
  ]
  const uncovered = [
    'If you ordered the wrong size, original shipping is not refundable.',
    'If we ship an incorrect item we do not refund the original shipping charge.',
    'We refund the wrong item in full, except for original shipping charges.',
    'Original shipping is refunded for damaged or defective items.',
    'We refuse items with missing parts for reasons not due to our error.',
    'We do not refund for change of mind or incorrect sizing.',
    'Original shipping charges are refunded for members.',
  ]
  for (const text of covered) assert.deepEqual(quotes(text), [text])
  for (const text of uncovered) assert.deepEqual(quotes(text), [], text)
})

test('T14 a condition carries to the next sentence and no further', () => {
  const next = 'We refund the original shipping charge.'
  assert.ok(quotes('If we sent the wrong item, email us. ' + next).includes(next))
  assert.deepEqual(quotes('If you change your mind, email us. ' + next), [])
  assert.ok(!quotes('If we sent the wrong item, email us. Hours vary. ' + next).includes(next))
  const fee = findClauses(practice.policy).find((c) => c.text.startsWith('You are responsible'))
  assert.equal(fee?.scope, 'change-of-mind')
})

test('T14 a heading covers the lines below it and then stops', () => {
  const line = 'We refund the original shipping charge and email a prepaid label.'
  assert.deepEqual(quotes('Wrong item received\n' + line), [line])
  assert.deepEqual(quotes('Changed your mind? You changed your mind\n' + line), [])
  assert.deepEqual(quotes('Wrong item received\nShipping rates\n' + line), [])
  const filler = Array.from({ length: 6 }, (_, i) => 'Opening hours notice number ' + i + '.')
  assert.deepEqual(quotes(['Wrong item received', ...filler, line].join('\n')), [])
})

test('T14 pasted text is bounded and stripped of hidden characters', () => {
  assert.deepEqual(findClauses(''), [])
  assert.equal(cleanPolicy('a\u202eb\u200bc\u0000d'), 'abcd')
  assert.ok(cleanPolicy('x'.repeat(policyLimit * 2)).length <= policyLimit)
  const started = performance.now()
  findClauses('we sent the wrong item and refund original shipping '.repeat(1200))
  findClauses('a. '.repeat(20000))
  assert.ok(performance.now() - started < 1500)
})

test('T15 quotes follow the goal, can be removed and never reach a follow-up by themselves', () => {
  const s = review()
  assert.equal(s.quotes.length, 2)
  const draft = act(s, { type: 'plain' })
  assert.match(write(draft), /Your return policy says:\n“For incorrect items/)
  const off = act(draft, { type: 'quote', id: draft.quotes[0] })
  assert.doesNotMatch(write(off), /For incorrect items/)
  assert.equal(act(draft, { type: 'quote', id: 'P999' }), draft)
  assert.equal(act(s, { type: 'quote', id: s.quotes[0] }), s)
  const none = off.quotes.reduce((x, id) => act(x, { type: 'quote', id }), off)
  assert.doesNotMatch(write(none), /policy says/)
  const swap = act(s, { type: 'goal', goal: 'EXCHANGE' })
  assert.ok(
    swap.quotes.every((id) => relevant(order.clauses!, 'EXCHANGE').some((c) => c.id === id)),
  )
})

test('T15 a shortfall is explained only when it equals the shipping entered', () => {
  const draft = act(review(), { type: 'plain' })
  assert.equal(missingShipping(order, 550), true)
  assert.equal(missingShipping(order, 549), false)
  assert.equal(missingShipping(personalOrder({ ...practice, shipping: '' })!, 550), false)
  const match = write(draft, { gap: 550, received: '' })
  assert.match(match, /\$5\.50 .*exactly what I paid for original shipping/s)
  assert.match(match, /“For incorrect items we refund the item price/)
  const other = write(draft, { gap: 700, received: '' })
  assert.doesNotMatch(other, /shipping/)
  for (const shipping of ['37.50', '40', 'free', '-1'])
    assert.equal(personalOrder({ ...practice, shipping }), null)
})
