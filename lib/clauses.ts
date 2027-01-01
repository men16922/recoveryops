import type { Goal, Issue } from './order'

// Finds the sentences in a pasted return policy that matter when a seller ships
// the wrong item. It runs in the tab, calls no model and never rewrites a sentence:
// every result is an exact substring of the normalized paste.
export type Topic = 'shipping' | 'label' | 'window' | 'timing' | 'exchange' | 'limit' | 'error'
// Rules for damaged, missing and wrong items differ, so each sentence records what it names.
export type Mistake = 'wrong' | 'missing' | 'damaged'
export type Scope = 'seller-error' | 'change-of-mind' | 'general'
export type Clause = Readonly<{
  id: string
  text: string
  topics: readonly Topic[]
  scope: Scope
  covers: readonly Mistake[]
  helps: boolean
  // Set when a model pointed to the sentence and the fixed rules did not.
  source?: 'ai'
}>
export const policyLimit = 60000
export const longest = 480
// A heading stops applying after this many lines, in case the next heading was not recognized.
const headingReach = 5

const buyerMistake =
  /\b(?:you|customers?|buyers?)\s+(?:have\s+|accidentally\s+|mistakenly\s+)*(?:ordered|chose|selected|picked|bought|sent|returned|shipped)\s+(?:us\s+)?(?:the\s+|an?\s+)?(?:wrong|incorrect)\b|\b(?:wrong|incorrect) items? (?:sent )?to us\b/i
const changeOfMind =
  /\bchang(?:e|es|ed|ing)\s+(?:of|your|their|my)\s+minds?\b|\bno longer (?:want|need)|\bunwanted\b|\bremorse\b|\bdo(?:es)?n['’]t (?:like|want|fit)\b(?! (?:your|the) order)/i
// "Your item is damaged, incorrect or missing" names three mistakes with one subject.
const listed = (words: string) =>
  new RegExp(
    '\\b(?:items?|products?|orders?|goods|parts?|pieces?)\\s+(?:is|are|was|were|arrives?|arrived)\\s+' +
      '(?:(?:damaged|defective|faulty|broken|wrong|incorrect|missing|incomplete)(?:,\\s*(?:and\\s+|or\\s+)?|\\s+(?:and|or)\\s+|\\s*/\\s*))*' +
      '(?:' +
      words +
      ')\\b',
    'i',
  )
const lists: Partial<Record<Mistake, RegExp>> = {
  wrong: listed('wrong|incorrect'),
  missing: listed('missing|incomplete'),
}
const names: Record<Mistake, RegExp> = {
  wrong:
    /\b(?:wrong|incorrect|mis-?shipped|mistaken)\s+(?:[\w-]+\s+)?(?:item|items|product|products|size|sizes|colou?r|order|goods|shipments?|one)\b|\b(?:item|product|order) (?:is|was|are|were) (?:wrong|incorrect)\b|\bnot as described\b|\bour (?:error|mistake|fault)\b|\bwe (?:made|make) (?:an? )?(?:error|mistake)\b/i,
  missing:
    /\bmissing (?:an? |any )?(?:items?|products?|pieces?|from (?:your|the) (?:order|package|box|parcel))\b|\b(?:items?|products?|pieces?|parts?|something) (?:is|are|was|were) missing\b|\bincomplete (?:order|shipment|delivery)\b/i,
  // "Damaged" describes goods. "Loss or damage" belongs to a liability disclaimer.
  damaged:
    /\b(?:damaged|defective|faulty|broken)\b|\b(?:manufactur\w+['’]?s? |than |has an? |for )defects?\b/i,
}
// "An incorrect, damaged, or defective item" and "different from what you ordered".
const alsoWrong =
  /\b(?:wrong|incorrect)(?:,? (?:and |or )?(?:damaged|defective|faulty|broken|missing),?)+ (?:items?|products?|orders?)\b|\b(?:not|different (?:from|than|to)) (?:what|the (?:one|item|product)) (?:that )?you(?:['’]ve| have)? ordered\b|\b(?:items?|products?) (?:that )?you (?:didn['’]t|did not) order\b/i
// Damage the buyer caused, or goods sent back in poor condition, is not the seller's mistake.
const buyerDamage =
  /\b(?:worn|washed|used|altered)\b[^.]*\bdamaged?\b|\b(?:returned|sent back) (?:damaged|broken)\b|\bdamaged returns?\b|\bget damaged\b|\breceived? (?:an? |the |any )?items? back\b|\bif the item has been\b|\bdamage to (?:the )?packaging\b|\bseals?\b[^.]*\bbroken\b|\bbroken seals?\b|\bmissing any (?:tags?|labels?)\b/i
const notOurs = /\bnot (?:due to|because of|caused by|the result of) (?:our|a seller)\b/i
const negative =
  /\bnon-?\s?refundable\b|\bnot (?:be )?(?:refund|reimburs|cover|eligible|includ|responsible|accept)\w*|\bno (?:refunds?|returns?|exchanges?)\b|\b(?:cannot|can['’]t|won['’]t|don['’]t|do not|will not) (?:be )?(?:refund|reimburs|cover|accept|offer|exchang|replac)\w*|\b(?:buyers?|customers?|you) (?:pays?|covers?|(?:are|is) responsible)\b|\bat your (?:own )?(?:cost|expense)\b|\bunable to\b|\bsole (?:and exclusive )?(?:right|discretion)\b|\bcontact the manufacturer\b|\b(?:cannot|can['’]t|not) be returned\b|\bnot returnable\b|\bmay be (?:refused|rejected)\b/i
const liability =
  /\bliab(?:le|ility|ilities)\b|\bwarrant(?:y|ies)?\b.*\bdisclaim|\bdisclaim|\bstatutory rights\b|\bconsumer protection\b/i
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

export function mistakesIn(text: string): Mistake[] {
  if (notOurs.test(text) || liability.test(text)) return []
  return (Object.keys(names) as Mistake[]).filter(
    (kind) =>
      (names[kind].test(text) ||
        lists[kind]?.test(text) ||
        (kind === 'wrong' && alsoWrong.test(text))) &&
      !(kind === 'damaged' && buyerDamage.test(text)),
  )
}
function scopeOf(text: string): Scope | null {
  if (buyerMistake.test(text) || changeOfMind.test(text)) return 'change-of-mind'
  return mistakesIn(text).length ? 'seller-error' : null
}
// Sentences that no reader may present as a seller's rule for the seller's own mistake.
export function ruledOut(text: string) {
  return (
    /\?$/.test(text) ||
    notOurs.test(text) ||
    liability.test(text) ||
    buyerMistake.test(text) ||
    changeOfMind.test(text)
  )
}
export function topicsIn(text: string) {
  return (Object.keys(has) as Topic[]).filter((topic) => has[topic](text))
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
  let headingCovers: Mistake[] = []
  let reach = 0
  for (const row of cleanPolicy(raw).split('\n')) {
    const line = row.replace(/^[\s•*\-–·]+/, '').trim()
    if (!line) continue
    // A short line without final punctuation is a heading. Its scope covers the lines below it.
    if (line.length <= 60 && !/[.!;,”"]$/.test(line)) {
      heading = scopeOf(line)
      headingCovers = mistakesIn(line)
      reach = headingReach
      continue
    }
    if (reach-- <= 0) heading = null
    // "If we sent the wrong item, email us. We refund the original shipping." The condition
    // carries to the next sentence of the same paragraph, and no further.
    let carried: Scope | null = null
    let carriedCovers: Mistake[] = []
    for (const piece of line.split(/(?<=[.!?])(?<!\b(?:e\.g|i\.e|etc|vs|no|approx|u\.s)\.)\s+/i)) {
      const text = piece.trim()
      const own = scopeOf(text)
      const before: Scope | null = carried
      const beforeCovers = carriedCovers
      carried = own
      carriedCovers = mistakesIn(text)
      if (text.length < 15 || text.length > longest || text.endsWith('?') || seen.has(text))
        continue
      const topics = topicsIn(text)
      if (!topics.length) continue
      seen.add(text)
      const scope = own ?? before ?? heading ?? 'general'
      const covers =
        scope !== 'seller-error' ? [] : own ? carriedCovers : before ? beforeCovers : headingCovers
      // "Shipping is non-refundable unless we sent the wrong item" helps this shopper.
      const excepted = own === 'seller-error' && exception.test(text)
      const denied =
        negative.test(text) ||
        topics.includes('limit') ||
        // A sentence that only inherits its condition must be plainly positive.
        (!own && /\b(?:not|only)\b/i.test(text)) ||
        (excepted && /\bcharged\b/i.test(text))
      found.push(
        Object.freeze({
          id: 'P' + (found.length + 1),
          text,
          topics: Object.freeze(topics),
          scope,
          covers: Object.freeze(covers),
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
const mistakeFor: Record<Issue, Mistake> = {
  size: 'wrong',
  item: 'wrong',
  missing: 'missing',
  damaged: 'damaged',
}
// A rule for damaged goods does not help someone who received an intact item in the wrong size.
export function applies(clause: Clause, issue: Issue) {
  return clause.helps && clause.covers.includes(mistakeFor[issue])
}
export function relevant(clauses: readonly Clause[], goal: Goal, issue: Issue) {
  const rank = (c: Clause) => {
    const at = wanted[goal].findIndex((topic) => c.topics.includes(topic))
    return at < 0 ? 9 : at
  }
  return clauses
    .filter((c) => rank(c) < 9 || c.topics.includes('limit'))
    .sort(
      (a, b) =>
        Number(applies(b, issue)) - Number(applies(a, issue)) ||
        Number(!!a.source) - Number(!!b.source) ||
        rank(a) - rank(b),
    )
    .slice(0, 6)
}
// Suggested quotes: at most three sentences that cover this kind of mistake.
// A sentence only the model found is offered, never preselected.
export function suggested(clauses: readonly Clause[], goal: Goal, issue: Issue) {
  return relevant(clauses, goal, issue)
    .filter((c) => applies(c, issue) && !c.source)
    .slice(0, 3)
    .map((c) => c.id)
}
