import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  sample,
  blank,
  personalOrder,
  checkSize,
  money,
  parseMoney,
  reconcile,
  creditFor,
  type Credit,
} from '../lib/order'
import { exampleEligible } from '../lib/eligibility'
import { letter } from '../lib/letter'
import { validate } from '../scripts/policy.mjs'
import report from '../lib/policy-evaluation.json'

const mine = {
  ...blank,
  item: 'City hoodie',
  expected: 'M',
  received: 'L',
  ref: 'USER-123',
  seller: 'Example store',
  amount: '49.99',
}
const personal = personalOrder(mine)!

test('T01 compare the two labels conservatively', () => {
  for (const [a, b] of [
    ['Small', 'Small'],
    ['  large ', 'L'],
    ['Ｍ', 'medium'],
    ['EXTRA   SMALL', 'XS'],
    ['소형', 's'],
    ['대형', 'Large'],
  ])
    assert.equal(checkSize(a, b), 'match')
  for (const missing of [
    '',
    ' ',
    'not sure',
    '?',
    'Unknown',
    'unknown',
    '미확인',
    '모름',
    'pending',
    'n/a',
    '-',
    'not received',
    '?   ',
  ]) {
    assert.equal(checkSize(missing, 'Large'), 'unknown')
    assert.equal(checkSize('Large', missing), 'unknown')
  }
  for (const [a, b] of [
    ['XS', 'S'],
    ['Large', 'Small'],
    ['8', '8.5'],
    ['XL', '2XL'],
  ])
    assert.equal(checkSize(a, b), 'mismatch')
})

test('T02 private orders require an actionable mismatch and enough evidence', () => {
  for (const change of [
    { item: ' ' },
    { expected: ' ' },
    { received: 'Medium' },
    { received: '?' },
    { amount: '0' },
    { amount: '2.001' },
    { ref: 'a\nb' },
    { item: 'a\u202eb' },
    { item: 'A'.repeat(81) },
  ]) {
    assert.equal(personalOrder({ ...mine, ...change }), null)
  }
  const minimal = personalOrder({ ...mine, ref: '', seller: '' })!
  assert.ok(minimal)
  assert.equal(minimal.seller, '')
  assert.equal(minimal.ref, '')
  assert.equal(minimal.target, 4999)
  assert.equal(minimal.mode, 'private')
  assert.ok(Object.isFrozen(minimal))
})

test('T02 private requests ask about terms without borrowing any sample entitlement', () => {
  for (const goal of ['REFUND', 'EXCHANGE'] as const)
    for (const ko of [false, true])
      for (const guided of [false, true]) {
        const msg = letter(personal, goal, ko, guided)
        assert.ok(msg.includes(mine.item) && msg.includes(mine.ref))
        assert.doesNotMatch(msg, /Northline|Citrus|DEMO|24\.99|business days|영업일|스트레스볼/)
        assert.equal(exampleEligible(personal), false)
      }
  assert.match(letter(personal, 'REFUND', false, true), /whether shipping is covered/)
  assert.match(letter(personal, 'EXCHANGE', false, true), /Is there a fee/)
  assert.doesNotMatch(
    letter(personal, 'REFUND', false, true, { gap: 499, received: '' }),
    /original shipping/,
  )
})

test('T05 check extracted values and anchors against the approved policy', () => {
  assert.deepEqual(validate(report), report.result)
  for (const bad of [
    { contactDays: 60 },
    { stockSource: 'F' },
    { contactSource: 'G' },
    { shippingSource: 'F' },
    { prepaidLabel: false },
    { issueBusinessDays: 7 },
    { amount: 9000 },
    { freeText: 'no' },
  ]) {
    assert.throws(() => validate({ ...report, result: { ...report.result, ...bad } }))
  }
  for (const bad of [
    { modelId: 'other' },
    { region: 'wrong' },
    { tokens: { input: 0, output: 2 } },
    { analyzedAt: 'never' },
    { stopReason: 'max_tokens' },
    { policyHash: 'changed' },
  ]) {
    assert.throws(() => validate({ ...report, ...bad }))
  }
})

test('T05 example policy applies to that seller and the reporting window only', () => {
  for (const day of [0, 1, 29]) assert.equal(exampleEligible(sample, day), true)
  for (const day of [-1, 30, 31, NaN, Infinity, 0.5])
    assert.equal(exampleEligible(sample, day), false)
  assert.equal(exampleEligible({ ...sample, seller: 'Other' }), false)
  assert.equal(exampleEligible({ ...sample, mode: 'private' }), false)
  assert.doesNotMatch(
    letter({ ...sample, seller: 'Other' }, 'REFUND', false, true),
    /business days/,
  )
})

test('T06 basic and assisted letters are different and reviewed on-device', () => {
  const base = letter(sample, 'REFUND', false, false)
  const assistance = letter(sample, 'REFUND', false, true)
  assert.ok(
    [base, assistance].every((t) =>
      ['DEMO-4821', 'Large', 'Small', '$24.99'].every((v) => t.includes(v)),
    ),
  )
  assert.doesNotMatch(base, /prepaid|business days/)
  assert.match(assistance, /original standard shipping/)
  assert.match(assistance, /5 business days/)
  assert.match(letter(sample, 'EXCHANGE', false, true), /stock/)
  assert.match(letter(sample, 'EXCHANGE', true, true, { received: 'Small', gap: 0 }), /소형/)
  assert.doesNotMatch(letter(sample, 'EXCHANGE', true, false), /선불/)
  assert.match(
    letter(sample, 'REFUND', false, false, { gap: 499, received: '' }),
    /\$4\.99 for the original shipping/,
  )
})

test('T08 USD arithmetic uses integer cents and rejects ambiguous formats', () => {
  for (const [value, cents] of [
    ['$1,234.56', 123456],
    ['0', 0],
    ['0.1', 10],
    ['7.08', 708],
    ['0002.00', 200],
    ['999999.99', 99999999],
  ] as const)
    assert.equal(parseMoney(value), cents)
  for (const value of [
    '',
    '  ',
    '$',
    '0.001',
    '2.',
    '+$2',
    '-1',
    '1,00',
    '1,2,3',
    '€1.00',
    '1e2',
    '1000000',
    'NaN',
    'Infinity',
    '0x12',
  ])
    assert.equal(parseMoney(value), null)
  for (let i = 1; i < 100000000; i += 7919) assert.equal(parseMoney(money(i)), i)
})

test('T08 posting, scope, duplicate, over-credit and disputed identifiers', () => {
  const first = creditFor(sample, 2000, 'C1')
  const second = creditFor(sample, 499, 'C2')
  const result = (...credits: Credit[]) => reconcile(sample, credits)
  assert.deepEqual(result(), { posted: 0, gap: 2499, result: 'pending' })
  assert.deepEqual(
    result(first, first, { ...second, ref: 'OTHER' }, { ...second, state: 'pending' }),
    { posted: 2000, gap: 499, result: 'partial' },
  )
  assert.equal(result({ ...first, state: 'pending' }, second, first).result, 'verified')
  assert.equal(result(first, { ...first, amount: 2499 }).result, 'review')
  assert.equal(result(first, { ...second, amount: 500 }).result, 'review')
  for (const item of [
    { currency: 'EUR' },
    { id: '' },
    { id: ' ' },
    { amount: 1.5 },
    { amount: NaN },
    { amount: -1 },
    { amount: 0 },
    { amount: Infinity },
    { amount: Number.MAX_SAFE_INTEGER },
  ]) {
    assert.equal(result(first, { ...second, ...item }).result, 'review')
  }
  assert.deepEqual(result(first, second, first, second), {
    posted: 2499,
    gap: 0,
    result: 'verified',
  })
  assert.equal(reconcile({ ...sample, target: 0 }, []).result, 'review')
})

test('T08 all 2,498 positive two-credit splits settle once in either order', () => {
  for (let i = 1; i < sample.target; i++) {
    const a = creditFor(sample, i, 'a')
    const b = creditFor(sample, sample.target - i, 'b')
    assert.equal(reconcile(sample, [a, a]).result, 'partial')
    assert.equal(reconcile(sample, [a, b]).result, 'verified')
    assert.equal(reconcile(sample, [b, a, b]).posted, sample.target)
    assert.equal(reconcile(sample, [a, { ...b, state: 'pending' }]).gap, b.amount)
  }
})
