import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { workerSource, connection } from '../lib/assistant'
import { initial, transition as act, type Case, type Event } from '../lib/machine'
import { blank, personalOrder, sample, reconcile } from '../lib/order'

const mine = personalOrder({
  ...blank,
  item: 'Sample shirt',
  received: 'XL',
  expected: 'M',
  amount: '12.30',
  ref: 'SOME-REF',
})!
function worker(demo = true) {
  let closed = 0
  const messages: string[] = []
  const self = {
    postMessage: (item: string) => messages.push(item),
    close: () => closed++,
    onmessage: (_event: { data: unknown }) => {},
  }
  runInNewContext(workerSource(demo), { self })
  return (data: unknown) => {
    self.onmessage({ data })
    assert.equal(closed, messages.length)
    return messages.at(-1)
  }
}
function press(s: Case, type: 'load' | 'submit') {
  return act(s, { type, generation: s.generation })
}
function plain(s = initial()) {
  return act(s, { type: 'plain' })
}
function review() {
  return act(initial('private'), { type: 'order', order: mine })
}
function exchange(s: Case) {
  return act(s, { type: 'goal', goal: 'EXCHANGE' })
}

test('T01 matched and unknown labels block both drafts. A changed sample starts clean.', () => {
  for (const label of ['', 'Large']) {
    const state = act(initial(), { type: 'sample-size', size: label })
    assert.equal(state.order?.received, label)
    assert.equal(plain(state), state)
    assert.equal(act(state, { type: 'assist' }), state)
    assert.equal(press(state, 'submit'), state)
    assert.equal(plain(act(state, { type: 'sample-size', size: 'Small' })).phase, 'draft')
  }
  assert.equal(act(initial(), { type: 'sample-size', size: 'Forged' }).generation, 0)
})

test('T02 switching clears all state. Demo orders cannot initialize private cases.', () => {
  const entry = initial('private')
  assert.equal(act(entry, { type: 'order', order: sample }), entry)
  for (const change of [{ received: 'M' }, { expected: '?' }, { target: 0 }, { target: 0.5 }]) {
    assert.equal(act(entry, { type: 'order', order: { ...mine, ...change } }), entry)
  }
  const mineDraft = plain(review())
  assert.deepEqual(act(mineDraft, { type: 'edit' }), initial('private', mineDraft.generation + 1))
  const demo = act(mineDraft, { type: 'switch', mode: 'sample' })
  assert.deepEqual(demo, initial('sample', demo.generation))
  const next = act(demo, { type: 'switch', mode: 'private' })
  assert.deepEqual(next, initial('private', next.generation))
})

test('T03 isolated worker receives just three literal values, closes and refuses reuse', () => {
  for (const demo of [true, false]) {
    for (const request of ['REFUND', 'EXCHANGE'] as const) {
      const allowed = connection(request)
      const use = worker(demo)
      assert.deepEqual(allowed, { issue: 'SIZE_MISMATCH', stage: 'DELIVERED', request })
      assert.deepEqual(Object.keys(allowed), ['issue', 'stage', 'request'])
      assert.ok(Object.isFrozen(allowed))
      assert.equal(
        use(allowed),
        demo
          ? request === 'REFUND'
            ? 'LABEL_AND_ORIGINAL_SHIPPING'
            : 'LABEL_AND_STOCK'
          : request === 'REFUND'
            ? 'ASK_REFUND_TERMS'
            : 'ASK_EXCHANGE_TERMS',
      )
      assert.equal(use(allowed), 'DENY')
    }
  }
  assert.doesNotMatch(
    workerSource(false),
    /contactDays|Northline|Citrus|SOME-REF|prepaidLabel":true/,
  )
  assert.doesNotMatch(
    workerSource(true),
    /fetch\(|XMLHttpRequest|importScripts|WebSocket|Citrus|DEMO-|SOME-REF/,
  )
})

test('T03 deny unknown labels, missing keys, inherited fields, free text, commands and PII', () => {
  const valid = connection('REFUND')
  const cases = [
    null,
    5,
    [],
    {},
    'issue',
    undefined,
    JSON.stringify(valid),
    Object.create(valid),
    { request: 'REFUND', stage: 'DELIVERED' },
    { ...valid, issue: 'MISSING' },
    { ...valid, stage: 'SHIPPED' },
    { ...valid, request: 'PAY' },
    { ...valid, request: 'REFUND\n' },
    { ...valid, request: 'refund' },
    { ...valid, email: 'nobody@example.invalid' },
    { ...valid, seller: 'A' },
    { ...valid, ref: 'ID' },
    { ...valid, notes: 'free text' },
    { ...valid, request: ['EXCHANGE'] },
    { ...valid, request: { action: 'REFUND' } },
  ]
  for (const item of cases) {
    for (const demo of [true, false]) {
      const use = worker(demo)
      assert.equal(use(item), 'DENY')
      assert.equal(use(valid), 'DENY')
    }
  }
})

test('T04 refusing and worker failure go to an ordinary draft without authority', () => {
  for (const start of [initial(), review()]) {
    const asking = act(start, { type: 'assist' })
    const failed = act(asking, { type: 'advice', generation: asking.generation, ok: false })
    assert.equal(failed.phase, 'review')
    assert.equal(failed.notice, true)
    assert.equal(failed.lastAssist, start.goal)
    assert.equal(plain(failed).lastAssist, start.goal)
    assert.equal(plain(start).lastAssist, null)
    for (const draft of [plain(start), plain(asking), plain(failed)]) {
      assert.equal(draft.phase, 'draft')
      assert.equal(draft.guided, false)
      assert.equal(draft.requests, 0)
    }
  }
})

test('T06 only a valid current response can create a guided draft. Discard revokes it.', () => {
  const waiting = act(initial(), { type: 'assist' })
  const reply: Event = { type: 'advice', generation: waiting.generation, ok: true }
  const draft = act(waiting, reply)
  assert.equal(draft.guided, true)
  assert.equal(draft.requests, 0)
  assert.equal(draft.phase, 'draft')
  const back = act(draft, { type: 'back' })
  assert.equal(back.guided, false)
  assert.equal(back.phase, 'review')
  const other = act(exchange(back), { type: 'assist' })
  for (const after of [
    back,
    plain(waiting),
    act(waiting, { type: 'switch', mode: 'private' }),
    other,
  ]) {
    assert.equal(act(after, reply), after)
  }
  assert.equal(press(other, 'submit'), other)
})

test('T07 duplicate or stale actions cannot advance a different request', () => {
  const draft = plain()
  const sent = press(draft, 'submit')
  assert.equal(sent.phase, 'waiting')
  assert.equal(sent.requests, 1)
  assert.equal(press(sent, 'submit'), sent)
  assert.equal(act(sent, { type: 'back' }), sent)
  assert.deepEqual(sent.credits, [])
  const later = plain(act(draft, { type: 'back' }))
  assert.equal(act(later, { type: 'submit', generation: draft.generation }), later)
  const partial = press(sent, 'load')
  const follow = act(partial, { type: 'follow' })
  assert.equal(act(follow, { type: 'back' }).phase, 'gap')
  const second = press(follow, 'submit')
  assert.equal(second.requests, 2)
  assert.equal(act(second, { type: 'load', generation: sent.generation }), second)
  const done = press(second, 'load')
  assert.equal(done.phase, 'done')
  assert.equal(done.credits.length, 2)
  assert.equal(press(done, 'load'), done)
})

test('T08 a seller reply and a partial credit leave the case open', () => {
  const sent = press(plain(), 'submit')
  assert.equal(reconcile(sample, sent.credits).result, 'pending')
  const partial = press(sent, 'load')
  assert.equal(partial.phase, 'gap')
  assert.equal(reconcile(sample, partial.credits).gap, 499)
  assert.equal(press(partial, 'load'), partial)
  const followPending = press(act(partial, { type: 'follow' }), 'submit')
  assert.equal(reconcile(sample, followPending.credits).posted, 2000)
  assert.equal(followPending.phase, 'followPending')
  const done = press(followPending, 'load')
  assert.equal(done.phase, 'done')
  assert.equal(reconcile(sample, done.credits).gap, 0)
})

test('T09 shipment, missing labels and mismatched replacements never resolve the issue', () => {
  for (const start of [initial(), review()]) {
    const waiting = press(plain(exchange(start)), 'submit')
    assert.equal(waiting.phase, start.mode === 'private' ? 'manual' : 'waiting')
    assert.equal(press(waiting, 'load'), waiting)
    assert.equal(act(waiting, { type: 'replacement', size: '?' }), waiting)
    const wrong = act(waiting, { type: 'replacement', size: 'small' })
    assert.equal(wrong.phase, 'recheck')
    const retry = act(wrong, { type: 'follow' })
    assert.equal(retry.phase, 'followup')
    assert.equal(act(retry, { type: 'back' }).phase, 'recheck')
    const again = press(retry, 'submit')
    assert.equal(again.phase, start.mode === 'private' ? 'manual' : 'followPending')
    const done = act(again, { type: 'replacement', size: again.order!.expected })
    assert.equal(done.phase, 'done')
    assert.equal(done.requests, start.mode === 'sample' ? 2 : 0)
  }
})

test('T10 manual credits replace observations. Corrections can reopen a case.', () => {
  const manual = press(plain(review()), 'submit')
  assert.equal(manual.phase, 'manual')
  assert.equal(manual.requests, 0)
  assert.equal(press(manual, 'load'), manual)
  for (const bad of [NaN, 1.5, -5, Infinity])
    assert.equal(act(manual, { type: 'total', amount: bad }), manual)
  const zero = act(manual, { type: 'total', amount: 0 })
  assert.equal(zero.phase, 'gap')
  const one = act(zero, { type: 'total', amount: 615 })
  const two = act(one, { type: 'total', amount: 615 })
  assert.equal(two.phase, 'gap')
  assert.equal(two.credits.length, 1)
  const over = act(two, { type: 'total', amount: 1300 })
  assert.equal(over.phase, 'gap')
  assert.equal(act(over, { type: 'follow' }), over)
  const done = act(over, { type: 'total', amount: 1230 })
  assert.equal(done.phase, 'done')
  assert.equal(done.requests, 0)
  assert.equal(act(done, { type: 'total', amount: 615 }).phase, 'gap')
})
