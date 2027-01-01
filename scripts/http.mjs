// T13 verify the public entry, asset, legacy paths and retired API endpoints.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:3471/')
const dir = path.resolve(process.env.EVIDENCE_DIR || '.local/browser')
const sha = (data) => createHash('sha256').update(data).digest('hex')
const result = { capturedAt: new Date().toISOString(), url: base.href, routes: {}, checks: {} }
async function get(route) {
  const response = await fetch(new URL(route, base), {
    redirect: 'manual',
    signal: AbortSignal.timeout(30000),
  })
  const target = response.headers.get('location')
  result.routes[route] = {
    status: response.status,
    type: response.headers.get('content-type')?.split(';')[0],
    target: target || undefined,
  }
  return response
}
try {
  const r = await get('/')
  const source = await r.text()
  const csp = r.headers.get('content-security-policy') || ''
  const photo = (source.match(/\/_next\/static\/media\/stress-balls\.[a-f0-9]+\.webp/) || [])[0]
  result.checks = {
    home:
      r.status === 200 &&
      source.includes('You ordered Large.') &&
      source.includes('Small arrived.') &&
      source.includes('Bought by a shopping agent') &&
      source.includes('Use basic message'),
    photo: Boolean(photo),
    noCookies: !r.headers.has('set-cookie'),
    noReferrer: r.headers.get('referrer-policy') === 'no-referrer',
    noFrame: csp.includes("frame-ancestors 'none'"),
    noForm: csp.includes("form-action 'none'"),
    noRemoteConnect: csp.split(';').some((s) => s.trim() === "connect-src 'self'"),
    noExternalScript: !/<script[^>]*\bsrc=["'](?:https?:)?\/\//i.test(source),
  }
  if (photo) {
    const file = await get(photo)
    const content = Buffer.from(await file.arrayBuffer())
    result.product = { sha256: sha(content), bytes: content.byteLength }
    result.checks.productMatches =
      file.ok &&
      result.product.sha256 ===
        sha(await readFile(new URL('../public/stress-balls.webp', import.meta.url)))
  }
  for (const route of ['/check', '/compare', '/study', '/RecoveryOps-Offline.html']) {
    const old = await get(route)
    const target = old.headers.get('location')
    result.checks['redirect' + route] =
      [301, 302, 307, 308].includes(old.status) &&
      Boolean(target) &&
      new URL(target, base).href === base.href
    await old.body?.cancel()
  }
  for (const route of ['/api/desk', '/api/export']) {
    const retired = await get(route)
    result.checks['retired' + route] = [404, 410].includes(retired.status)
    await retired.body?.cancel()
  }
  // Refusals that happen before the daily counter or the model is touched.
  const reader = (body, headers) =>
    fetch(new URL('/api/read-policy', base), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    }).then((r) => r.status)
  const text = 'Returns are accepted within 30 days of delivery in new condition.'
  result.checks.readerNeedsPost = (await get('/api/read-policy')).status === 405
  result.checks.readerRefusesOrder = (await reader({ policy: text, item: 'Mug' })) === 400
  result.checks.readerRefusesOtherSites =
    (await reader({ policy: text }, { 'Sec-Fetch-Site': 'cross-site' })) === 403
  result.checks.readerRefusesLongText = (await reader({ policy: 'x'.repeat(24001) })) === 413
  const broken = Object.entries(result.checks)
    .filter(([, ok]) => !ok)
    .map(([id]) => id)
  result.passed = broken.length === 0
  assert.deepEqual(broken, [])
} finally {
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, 'http.json'), JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result, null, 2))
}
