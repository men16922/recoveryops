import { accept, readerLimit, readerMinimum } from './reader'

// Server side of the optional policy reader. It receives policy text and nothing else,
// keeps nothing, and can only answer with sentences from the text it was sent.
export const dailyCalls = 90
export type Usage = { spend: () => Promise<boolean>; ask: (policy: string) => Promise<unknown> }

const reply = (status: number, body: object) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function readPolicy(request: Request, { spend, ask }: Usage) {
  const site = request.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin') return reply(403, { reason: 'origin' })
  if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? ''))
    return reply(415, { reason: 'type' })
  if (Number(request.headers.get('content-length') ?? 0) > readerLimit * 2)
    return reply(413, { reason: 'size' })
  let body: unknown
  try {
    body = JSON.parse(await request.text())
  } catch {
    return reply(400, { reason: 'body' })
  }
  const keys = body && typeof body === 'object' ? Object.keys(body) : []
  const policy = (body as { policy?: unknown } | null)?.policy
  // Any other field is refused, so an order can never travel with the policy by accident.
  if (keys.length !== 1 || typeof policy !== 'string' || policy.trim().length < readerMinimum)
    return reply(400, { reason: 'body' })
  if (new TextEncoder().encode(policy).length > readerLimit) return reply(413, { reason: 'size' })
  try {
    // The call is counted before it is made. If the counter is unreachable, no model runs.
    if (!(await spend())) return reply(429, { reason: 'limit' })
    const clauses = accept(policy, await ask(policy))
    return reply(200, { clauses: clauses.map((c) => ({ quote: c.text, covers: c.covers })) })
  } catch (error) {
    console.error('policy reader failed:', error instanceof Error ? error.name : 'unknown')
    return reply(503, { reason: 'unavailable' })
  }
}
