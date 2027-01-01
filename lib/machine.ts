import {
  sample,
  type Order,
  type Goal,
  type Credit,
  creditFor,
  checkSize,
  reconcile,
  itemPrice,
  standardShipping,
} from './order'
import { relevant, suggested } from './clauses'
export type Phase =
  | 'entry'
  | 'review'
  | 'asking'
  | 'draft'
  | 'waiting'
  | 'gap'
  | 'followup'
  | 'followPending'
  | 'done'
  | 'manual'
  | 'recheck'
export type Mode = 'sample' | 'private'
export type Case = {
  mode: Mode
  order: Order | null
  phase: Phase
  goal: Goal
  generation: number
  guided: boolean
  notice: boolean
  requests: number
  credits: Credit[]
  lastAssist: Goal | null
  replacement: string
  quotes: readonly string[]
}
export function initial(mode: Mode = 'sample', generation = 0): Case {
  return {
    mode,
    order: mode === 'sample' ? sample : null,
    phase: mode === 'sample' ? 'review' : 'entry',
    goal: 'REFUND',
    generation,
    guided: false,
    notice: false,
    requests: 0,
    credits: [],
    replacement: '',
    lastAssist: null,
    quotes: [],
  }
}

export type Event =
  | { type: 'switch'; mode: Mode }
  | { type: 'order'; order: Order }
  | { type: 'goal'; goal: Goal }
  | { type: 'assist' | 'plain' | 'back' | 'follow' | 'edit' }
  | { type: 'submit' | 'load'; generation: number }
  | { type: 'sample-size'; size: string }
  | { type: 'advice'; generation: number; ok: boolean }
  | { type: 'replacement'; size: string }
  | { type: 'total'; amount: number }
  | { type: 'quote'; id: string }

export function transition(s: Case, e: Event): Case {
  const { phase, order, mode, goal, generation } = s
  if (e.type === 'switch') return initial(e.mode, generation + 1)
  if (
    e.type === 'order' &&
    phase === 'entry' &&
    mode === 'private' &&
    e.order.mode === 'private' &&
    checkSize(e.order.expected, e.order.received) === 'mismatch' &&
    Number.isSafeInteger(e.order.target) &&
    e.order.target > 0
  )
    return {
      ...s,
      order: e.order,
      phase: 'review',
      generation: generation + 1,
      quotes: suggested(e.order.clauses ?? [], goal, e.order.issue),
    }
  if (!order) return s
  if (
    e.type === 'sample-size' &&
    mode === 'sample' &&
    phase === 'review' &&
    ['Small', 'Large', ''].includes(e.size)
  ) {
    return { ...initial('sample', generation + 1), order: { ...sample, received: e.size } }
  }
  if (checkSize(order.expected, order.received) !== 'mismatch') return s
  if ((e.type === 'submit' || e.type === 'load') && generation !== e.generation) return s
  const fresh = { ...s, generation: generation + 1 }
  switch (e.type) {
    case 'edit':
      return mode === 'private' ? initial('private', generation + 1) : s
    case 'goal':
      return phase === 'review'
        ? {
            ...fresh,
            goal: e.goal,
            guided: false,
            notice: false,
            quotes: suggested(order.clauses ?? [], e.goal, order.issue),
          }
        : s
    case 'plain':
      return phase === 'review' || phase === 'asking'
        ? { ...fresh, phase: 'draft', guided: false, notice: false }
        : s
    case 'assist':
      return phase === 'review' ? { ...fresh, phase: 'asking', notice: false, lastAssist: goal } : s
    case 'advice':
      if (phase !== 'asking' || e.generation !== generation) return s
      return { ...fresh, phase: e.ok ? 'draft' : 'review', guided: e.ok, notice: !e.ok }
    case 'back':
      if (phase === 'followup') return { ...fresh, phase: goal === 'REFUND' ? 'gap' : 'recheck' }
      if (phase === 'draft' || phase === 'asking')
        return { ...fresh, phase: 'review', guided: false, notice: false }
      return s
    case 'quote': {
      if (
        phase !== 'draft' ||
        !relevant(order.clauses ?? [], goal, order.issue).some((c) => c.id === e.id)
      )
        return s
      const quotes = s.quotes.includes(e.id)
        ? s.quotes.filter((id) => id !== e.id)
        : [...s.quotes, e.id]
      return { ...fresh, quotes }
    }
    case 'submit':
      if (phase !== 'draft' && phase !== 'followup') return s
      if (mode === 'private') return { ...fresh, phase: 'manual' }
      return {
        ...fresh,
        phase: phase === 'draft' ? 'waiting' : 'followPending',
        requests: s.requests + 1,
      }
    case 'load': {
      if (
        mode !== 'sample' ||
        goal !== 'REFUND' ||
        (phase !== 'waiting' && phase !== 'followPending')
      )
        return s
      const credit =
        phase === 'waiting'
          ? creditFor(order, itemPrice, 'CREDIT-01')
          : creditFor(order, standardShipping, 'CREDIT-02')
      const credits = [...s.credits, credit]
      const status = reconcile(order, credits)
      return { ...fresh, credits, phase: status.result === 'verified' ? 'done' : 'gap' }
    }
    case 'total': {
      if (
        mode !== 'private' ||
        goal !== 'REFUND' ||
        !['manual', 'gap', 'done'].includes(phase) ||
        !Number.isSafeInteger(e.amount) ||
        e.amount < 0
      )
        return s
      // Re-entering a cumulative credit replaces the last observation. It is never a second credit.
      const credits = e.amount ? [creditFor(order, e.amount, 'OBSERVED')] : []
      const status = reconcile(order, credits)
      return { ...fresh, credits, phase: status.result === 'verified' ? 'done' : 'gap' }
    }
    case 'replacement': {
      if (
        goal !== 'EXCHANGE' ||
        !['waiting', 'followPending', 'manual', 'recheck', 'done'].includes(phase)
      )
        return s
      const check = checkSize(order.expected, e.size)
      if (check === 'unknown') return s
      return { ...fresh, replacement: e.size, phase: check === 'match' ? 'done' : 'recheck' }
    }
    case 'follow':
      if (
        phase === 'gap' &&
        goal === 'REFUND' &&
        ['partial', 'pending'].includes(reconcile(order, s.credits).result)
      )
        return { ...fresh, phase: 'followup' }
      if (phase === 'recheck' && goal === 'EXCHANGE') return { ...fresh, phase: 'followup' }
      return s
    default:
      return s
  }
}
