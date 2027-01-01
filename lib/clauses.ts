import type { Goal } from './order'

// Finds the sentences in a pasted return policy that matter when a seller ships
// the wrong item. It runs in the tab, calls no model and never rewrites a sentence:
// every result is an exact substring of the normalized paste.
export type Topic = 'shipping' | 'label' | 'window' | 'timing' | 'exchange' | 'limit' | 'error'
// A damaged-item rule does not cover an intact item in the wrong size, so it stays separate.
export type Scope = 'seller-error' | 'damage' | 'change-of-mind' | 'general'
export type Clause = Readonly<{
  id: string
  text: string
  topics: readonly Topic[]
  scope: Scope
  helps: boolean
}>
export const policyLimit = 60000
const longest = 480
// A heading stops applying after this many lines, in case the next heading was not recognized.
const headingReach = 5

const buyerMistake =
  /\b(?:you|customers?|buyers?)\s+(?:have\s+|accidentally\s+|mistakenly\s+)*(?:ordered|chose|selected|picked|bought)\s+(?:the\s+|an?\s+)?(?:wrong|incorrect)\b/i
const changeOfMind =
  /\bchang(?:e|es|ed|ing)\s+(?:of|your|their|my)\s+minds?\b|\bno longer (?:want|need)|\bunwanted\b|\bremorse\b|\bdo(?:es)?n['’]t (?:like|want|fit)\b/i
const sellerError =
  /\b(?:wrong|incorrect|mis-?shipped|mistaken)\s+(?:item|items|product|products|size|sizes|colou?r|order|goods|shipments?|one)\b|\bnot as described\b|\bour (?:error|mistake|fault)\b|\bwe (?:made|make) (?:an? )?(?:error|mistake)\b/i
const notOurs = /\bnot (?:due to|because of|caused by|the result of) (?:our|a seller)\b/i
const damage = /\b(?:damaged?|defects?|defective|faulty|broken)\b/i
const negative =
  /\bnon-?\s?refundable\b|\bnot (?:be )?(?:refund|reimburs|cover|eligible|includ|responsible|accept)\w*|\bno (?:refunds?|returns?|exchanges?)\b|\b(?:cannot|can['’]t|won['’]t|don['’]t|do not|will not) (?:be )?(?:refund|reimburs|cover|accept|offer|exchang|replac)\w*|\b(?:buyers?|customers?|you) (?:pays?|covers?|(?:are|is) responsible)\b|\bat your (?:own )?(?:cost|expense)\b/i
const exception = /\b(?:unless|except|excluding|other than)\b/i
const days =
  /\b(?:\d{1,3}|three|five|seven|ten|fourteen|thirty|sixty|ninety)(?:\s*\(\d{1,3}\))?[\s-]*(?:calendar|business|working)?[\s-]*days?\b/i

const has = {
  shipping: (s: string) =>
    /\b(?:original|initial|outbound|standard)\s+(?:standard\s+)?(?:shipping|delivery|postage)\b|\b(?:shipping|delivery|postage)\s+(?:fees?|costs?|charges?)\b/i.test(
      s,
    ) && /refund|reimburs|credit|cover/i.test(s),
  label: (s: string) =>
    /\b(?:prepaid|pre-paid)\b|\breturn\s+(?:labels?|postage|shipping|fees?)\b|\bfree returns?\b/i.test(
      s,
    ),
  window: (s: string) =>
    days.test(s) &&
    /\b(?:contact|return|returns|returned|report|notify|email|request|let us know|deliver\w*|receipt|receiv\w*)\b/i.test(
      s,
    ),
  timing: (s: string) =>
    days.test(s) &&
    /\b(?:issue|issued|process|processed|credited|refunded|refunds?)\b/i.test(s) &&
    /\b(?:payment|accept\w*|approv\w*|inspect\w*|after|once|process\w*)\b/i.test(s),
  exchange: (s: string) => /\bexchang\w*|\breplacements?\b|\breplace\b/i.test(s),
  limit: (s: string) =>
    /\bfinal sale\b|\brestocking\b|\bstore credit\b|\bnon-?returnable\b/i.test(s),
  error: (s: string) => scopeOf(s) === 'seller-error',
} satisfies Record<Topic, (s: string) => boolean>

function scopeOf(text: string): Scope | null {
  if (buyerMistake.test(text) || changeOfMind.test(text)) return 'change-of-mind'
  if (sellerError.test(text) && !notOurs.test(text)) return 'seller-error'
  return damage.test(text) ? 'damage' : null
}
export function cleanPolicy(raw: string) {
  return raw
    .slice(0, policyLimit)
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\x00-\x08\x0b-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/[\t\u00a0 ]+/g, ' ')
}

export function findClauses(raw: string): Clause[] {
  const found: Clause[] = []
  const seen = new Set<string>()
  let heading: Scope | null = null
  let reach = 0
  for (const row of cleanPolicy(raw).split('\n')) {
    const line = row.replace(/^[\s•*\-–·]+/, '').trim()
    if (!line) continue
    // A short line without final punctuation is a heading. Its scope covers the lines below it.
    if (line.length <= 60 && !/[.!;,”"]$/.test(line)) {
      heading = scopeOf(line)
      reach = headingReach
      continue
    }
    if (reach-- <= 0) heading = null
    // "If we sent the wrong item, email us. We refund the original shipping." The condition
    // carries to the next sentence of the same paragraph, and no further.
    let carried: Scope | null = null
    for (const piece of line.split(/(?<=[.!?])(?<!\b(?:e\.g|i\.e|etc|vs|no|approx|u\.s)\.)\s+/i)) {
      const text = piece.trim()
      const own = scopeOf(text)
      const before: Scope | null = carried
      carried = own
      if (text.length < 15 || text.length > longest || seen.has(text)) continue
      const topics = (Object.keys(has) as Topic[]).filter((topic) => has[topic](text))
      if (!topics.length) continue
      seen.add(text)
      const scope = own ?? before ?? heading ?? 'general'
      // "Shipping is non-refundable unless we sent the wrong item" helps this shopper.
      const excepted = own === 'seller-error' && exception.test(text)
      const denied = negative.test(text) || topics.includes('limit')
      found.push(
        Object.freeze({
          id: 'P' + (found.length + 1),
          text,
          topics: Object.freeze(topics),
          scope,
          helps: scope === 'seller-error' && (excepted ? denied : !denied),
        }),
      )
    }
  }
  return found
}

const wanted: Record<Goal, readonly Topic[]> = {
  REFUND: ['shipping', 'label', 'error', 'timing', 'window'],
  EXCHANGE: ['exchange', 'label', 'error', 'window'],
}
export function relevant(clauses: readonly Clause[], goal: Goal) {
  const rank = (c: Clause) => {
    const at = wanted[goal].findIndex((topic) => c.topics.includes(topic))
    return at < 0 ? 9 : at
  }
  return clauses
    .filter((c) => rank(c) < 9 || c.topics.includes('limit'))
    .sort((a, b) => Number(b.helps) - Number(a.helps) || rank(a) - rank(b))
    .slice(0, 6)
}
// Suggested quotes: at most three sentences that cover a seller's mistake.
export function suggested(clauses: readonly Clause[], goal: Goal) {
  return relevant(clauses, goal)
    .filter((c) => c.helps)
    .slice(0, 3)
    .map((c) => c.id)
}
