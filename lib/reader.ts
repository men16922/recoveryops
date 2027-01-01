import {
  cleanPolicy,
  longest,
  mistakesIn,
  ruledOut,
  topicsIn,
  type Clause,
  type Mistake,
} from './clauses'

// The optional model reader. The model only points at sentences. This file decides what
// may be shown, and every sentence it returns is cut from the shopper's own paste.
export const readerLimit = 24000
export const readerMinimum = 40
export type Proposal = { quote: string; covers: Mistake[] }
const kinds: readonly Mistake[] = ['wrong', 'missing', 'damaged']

// The first part of a long page, cut at a line break and measured in bytes.
export function readable(raw: string) {
  const text = cleanPolicy(raw).trim()
  const bytes = new TextEncoder().encode(text)
  if (bytes.length <= readerLimit) return { text, clipped: false }
  const part = new TextDecoder().decode(bytes.slice(0, readerLimit)).replace(/\ufffd+$/, '')
  const line = part.lastIndexOf('\n')
  return { text: (line > readerLimit / 2 ? part.slice(0, line) : part).trimEnd(), clipped: true }
}

// Finds the quoted words in the source, then widens them to whole sentences. A model
// cannot drop "unless", "only" or "not" from either end of a sentence it points to.
const boundary = /(?<!\b(?:e\.g|i\.e|etc|vs|no|approx|u\.s))[.!?]["”’)]?(?=\s|$)|[。！？]|\n|$/gi
function whole(source: string, quote: string) {
  const words = quote.split(/\s+/).filter(Boolean)
  if (!words.length) return null
  const pattern = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+')
  const hit = new RegExp(pattern).exec(source)
  if (!hit) return null
  const end = hit.index + hit[0].length
  let from = 0
  for (const stop of source.matchAll(boundary)) {
    const after = stop.index + stop[0].length
    if (after <= hit.index) from = after
    else if (after >= end)
      return source
        .slice(from, after)
        .replace(/^[\s•*\-–·]+/, '')
        .replace(/\s+/g, ' ')
        .trim()
  }
  return null
}

export function accept(raw: string, proposals: unknown, known: readonly Clause[] = []): Clause[] {
  const source = cleanPolicy(raw)
  const found: Clause[] = []
  for (const item of Array.isArray(proposals) ? proposals.slice(0, 12) : []) {
    const { quote, covers } = (item ?? {}) as Partial<Proposal>
    if (typeof quote !== 'string' || quote.length > longest * 2 || !Array.isArray(covers)) continue
    const text = whole(source, cleanPolicy(quote))
    if (!text || text.length < 10 || text.length > longest || ruledOut(text)) continue
    // When the sentence itself names a mistake, the model may not claim a different one.
    const named = mistakesIn(text)
    const kept = kinds.filter((k) => covers.includes(k) && (!named.length || named.includes(k)))
    if (!kept.length || found.some((c) => c.text === text)) continue
    // Skip what the fixed rules already found, alone or inside a longer passage.
    if (
      known.some((c) => c.helps && text.includes(c.text) && kept.every((k) => c.covers.includes(k)))
    )
      continue
    found.push(
      Object.freeze({
        id: 'A' + (found.length + 1),
        text,
        topics: Object.freeze([...new Set([...topicsIn(text), 'error' as const])]),
        scope: 'seller-error',
        covers: Object.freeze(kept),
        helps: true,
        source: 'ai',
      }),
    )
    if (found.length === 6) break
  }
  return found
}
