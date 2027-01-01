import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanPolicy, findClauses, policyLimit, relevant, suggested } from '../lib/clauses'
import { initial, transition as act, type Case } from '../lib/machine'
import { issues, missingShipping, personalOrder, practice, type Issue } from '../lib/order'
import { connection, workerSource } from '../lib/assistant'
import { runInNewContext } from 'node:vm'
import { letter } from '../lib/letter'

const quotes = (text: string, goal: 'REFUND' | 'EXCHANGE' = 'REFUND', issue: Issue = 'size') => {
  const found = findClauses(text)
  const ids = suggested(found, goal, issue)
  return relevant(found, goal, issue)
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
    'If you received the wrong Acme order, we will refund the original shipping charge.',
    'If the item is incorrect we will send you a free return label.',
    'We refund original shipping charges if the order is not as described.',
  ]
  const uncovered = [
    'If you accidentally sent the wrong item to us in your return, we will refund you.',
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
    swap.quotes.every((id) =>
      relevant(order.clauses!, 'EXCHANGE', 'size').some((c) => c.id === id),
    ),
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

test('T16 each kind of mistake gets only the rules that name it', () => {
  const text = [
    'If an item arrives damaged, we send a replacement.',
    'If we sent the wrong item, we send a prepaid return label.',
    'If an item is missing from your order, we refund it within 5 business days of your report.',
    'We do not accept worn or damaged products as returns.',
    'We are not liable for any loss or damage caused by our website.',
    'If we receive an item back that is damaged, we may refuse a refund.',
  ].join('\n')
  const first = { damaged: 0, item: 1, size: 1, missing: 2 }
  for (const issue of issues)
    assert.deepEqual(quotes(text, 'REFUND', issue), [text.split('\n')[first[issue]]], issue)
  const all = 'If you received a damaged or incorrect item, or an item is missing, contact us.'
  for (const issue of issues) assert.deepEqual(quotes(all, 'REFUND', issue), [all])
  for (const list of [
    'If your item is damaged, incorrect or missing, contact us.',
    'If any product arrived broken, wrong, or incomplete, we will send a replacement.',
  ])
    for (const issue of issues) assert.deepEqual(quotes(list, 'REFUND', issue), [list], issue)
  const only = 'We do not accept returns unless the item is defective.'
  assert.deepEqual(quotes(only, 'REFUND', 'damaged'), [only])
  assert.deepEqual(quotes(only, 'REFUND', 'size'), [])
})

test('T16 every kind of order can be written, followed up and closed', () => {
  const fields = {
    size: { expected: 'L', received: 'S' },
    item: { expected: 'Blue, 12 oz', received: 'Green, 16 oz' },
    missing: { expected: '3 jars', received: '2 jars' },
    damaged: { expected: '', received: 'Cracked lid' },
  }
  for (const issue of issues) {
    const mine = personalOrder({ ...practice, policy: '', issue, ...fields[issue] })!
    assert.equal(mine.issue, issue)
    assert.equal(personalOrder({ ...practice, issue, ...fields[issue], received: '' }), null)
    for (const goal of ['REFUND', 'EXCHANGE'] as const)
      for (const ko of [true, false])
        for (const guided of [true, false]) {
          const text = letter(mine, goal, ko, guided)
          assert.ok(text.includes(fields[issue].received))
          if (issue !== 'size') assert.doesNotMatch(text, /\bsize\b|크기/)
        }
    let s = act(initial('private'), { type: 'order', order: mine })
    s = act(act(s, { type: 'goal', goal: 'EXCHANGE' }), { type: 'plain' })
    s = act(s, { type: 'submit', generation: s.generation })
    s = act(s, { type: 'replacement', size: mine.received })
    assert.equal(s.phase, 'recheck')
    s = act(s, { type: 'replacement', size: mine.expected })
    assert.equal(s.phase, 'done')
  }
})

test('T16 the helper knows four problem codes for private orders and one for the demo', () => {
  const ask = (demo: boolean, issue: Issue) => {
    let reply = ''
    const self = {
      postMessage: (x: string) => (reply = x),
      close: () => {},
      onmessage: (_: { data: unknown }) => {},
    }
    runInNewContext(workerSource(demo), { self })
    self.onmessage({ data: connection('REFUND', issue) })
    return reply
  }
  for (const issue of issues) {
    assert.equal(ask(false, issue), 'ASK_REFUND_TERMS')
    assert.equal(ask(true, issue), issue === 'size' ? 'LABEL_AND_ORIGINAL_SHIPPING' : 'DENY')
  }
})
