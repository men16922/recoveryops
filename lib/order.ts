import { findClauses, type Clause } from './clauses'

export type Goal = 'REFUND' | 'EXCHANGE'
export type SizeCheck = 'unknown' | 'match' | 'mismatch'
export type Order = Readonly<{
  mode: 'sample' | 'private'
  item: string
  expected: string
  received: string
  ref: string
  seller: string
  target: number
  // Original shipping the shopper paid, when they entered it.
  shipping?: number
  // Sentences found in the policy text the shopper pasted.
  clauses?: readonly Clause[]
}>
export const sample: Order = Object.freeze({
  mode: 'sample',
  item: 'Citrus stress ball',
  expected: 'Large',
  received: 'Small',
  ref: 'DEMO-4821',
  seller: 'Northline Goods',
  target: 2499,
})
export const itemPrice = 2000
export const standardShipping = 499
const sizeNames = new Map([
  ['xs', 'extra small'],
  ['s', 'small'],
  ['m', 'medium'],
  ['l', 'large'],
  ['xl', 'extra large'],
  ['xxl', '2xl'],
  ['소형', 'small'],
  ['중형', 'medium'],
  ['대형', 'large'],
])
const norm = (s: string) => {
  const value = s.trim().normalize('NFKC').toLowerCase().replace(/\s+/g, ' ')
  return sizeNames.get(value) ?? value
}

export function checkSize(expected: string, received: string): SizeCheck {
  const left = norm(expected),
    right = norm(received)
  if (
    !left ||
    !right ||
    [left, right].some(
      (x) =>
        [
          'unknown',
          '?',
          '미확인',
          '모름',
          'not sure',
          'unsure',
          '모르겠음',
          '모르겠어요',
          '아직',
          '미수령',
          'n/a',
          'none',
          'tbd',
          '-',
          '--',
          '?',
          'na',
          'not received',
          'not delivered',
          'pending',
        ].includes(x) ||
        !/[\p{L}\p{N}]/u.test(x) ||
        /[\x00-\x1F\x7F\u202a-\u202e\u2066-\u2069]/.test(x),
    )
  )
    return 'unknown'
  return left === right ? 'match' : 'mismatch'
}
export function money(cents: number) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100)
}
export function parseMoney(text: string): number | null {
  const match = /^\$?(\d{1,6}|\d{1,3},\d{3})(?:\.(\d{1,2}))?$/.exec(text.trim())
  if (!match) return null
  return Number(match[1].replace(',', '')) * 100 + Number((match[2] || '').padEnd(2, '0'))
}
export type Credit = {
  id: string
  ref: string
  currency: string
  amount: number
  state: 'pending' | 'posted'
}
export type Reconciliation = {
  result: 'pending' | 'partial' | 'verified' | 'review'
  posted: number
  gap: number
}

export function reconcile(order: Order, credits: readonly Credit[]): Reconciliation {
  const seen = new Map<string, number>()
  const invalid = (): Reconciliation => ({ result: 'review', posted: 0, gap: order.target })
  if (!Number.isSafeInteger(order.target) || order.target <= 0) return invalid()
  let posted = 0
  for (const entry of credits) {
    if (entry.ref !== order.ref || entry.state !== 'posted') continue
    if (
      entry.currency !== 'USD' ||
      !entry.id.trim() ||
      !Number.isSafeInteger(entry.amount) ||
      entry.amount <= 0
    )
      return invalid()
    const id = entry.id.trim()
    const before = seen.get(id)
    if (before !== undefined) {
      if (before !== entry.amount) return invalid()
      continue
    }
    seen.set(id, entry.amount)
    posted += entry.amount
    if (!Number.isSafeInteger(posted)) return invalid()
  }
  const gap = order.target - posted
  return {
    posted,
    gap,
    result: gap < 0 ? 'review' : gap === 0 ? 'verified' : posted === 0 ? 'pending' : 'partial',
  }
}

export type LocalFields = {
  item: string
  expected: string
  received: string
  amount: string
  shipping: string
  ref: string
  seller: string
  policy: string
}
export const blank: LocalFields = {
  item: '',
  expected: '',
  received: '',
  amount: '',
  shipping: '',
  ref: '',
  seller: '',
  policy: '',
}
// Fictional values so anyone can try the personal flow without typing an order.
export const practice: LocalFields = {
  item: 'Cotton sweatshirt',
  expected: 'Large',
  received: 'Small',
  amount: '37.50',
  shipping: '5.50',
  ref: 'PRACTICE-07',
  seller: 'Juniper Lane (practice)',
  policy: [
    'Returns',
    'If you change your mind, return the item within 14 days of delivery. You are responsible for return shipping and the original shipping charge is not refundable.',
    'Our mistake',
    'If we sent the wrong item or size, email us within 30 days of delivery and we will send a prepaid return label.',
    'For incorrect items we refund the item price and the original shipping charge.',
    'Refunds',
    'Approved refunds are issued to your original payment method within 7 business days.',
    'Gift cards and sale items are final sale.',
  ].join('\n'),
}
// True when a shortfall is exactly the original shipping the shopper entered.
export function missingShipping(order: Order, gap: number) {
  return order.mode === 'private' && !!order.shipping && gap === order.shipping
}
export function personalOrder(fields: LocalFields): Order | null {
  const target = parseMoney(fields.amount)
  const { policy, ...labels } = fields
  const shipping = fields.shipping.trim() ? parseMoney(fields.shipping) : 0
  if (
    !target ||
    shipping === null ||
    shipping >= target ||
    !fields.item.trim() ||
    !fields.expected.trim() ||
    checkSize(fields.expected, fields.received) !== 'mismatch'
  )
    return null
  if (
    Object.values(labels).some(
      (v) => v.length > 80 || /[\x00-\x1F\x7F\u202a-\u202e\u2066-\u2069]/.test(v),
    )
  )
    return null
  return Object.freeze({
    mode: 'private',
    item: fields.item.trim(),
    expected: fields.expected.trim(),
    received: fields.received.trim(),
    ref: fields.ref.trim(),
    seller: fields.seller.trim(),
    target,
    shipping,
    clauses: Object.freeze(findClauses(policy)),
  })
}

export function creditFor(order: Order, amount: number, id: string): Credit {
  return { id, ref: order.ref, currency: 'USD', amount, state: 'posted' }
}
export function goalName(goal: Goal, ko: boolean) {
  return goal === 'REFUND' ? (ko ? '환불' : 'Refund') : ko ? '교환' : 'Exchange'
}
export function orderText(order: Order, field: 'item' | 'expected' | 'received', ko: boolean) {
  if (order.mode === 'sample' && field === 'received' && !order.received)
    return ko ? '모름' : 'Not sure'
  if (ko && order.mode === 'sample')
    return {
      item: '시트러스 스트레스볼',
      expected: '대형',
      received: order.received === 'Small' ? '소형' : '대형',
    }[field]
  return order[field]
}
