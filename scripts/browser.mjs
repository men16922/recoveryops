// T11 transport and storage isolation. T12 keyboard, language, sizing and axe checks.
// QA only. No retailer connection. A synthetic identifier tests browser boundaries.
// Playback uses isolated Playwright contexts and an in-memory replacement clipboard.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'

const url = new URL(process.env.BASE_URL || 'http://127.0.0.1:3471/')
const dir = path.resolve(process.env.EVIDENCE_DIR || '.local/browser')
const engines = { chromium, firefox, webkit }
const enabled = (process.env.ENGINES || 'chromium,webkit,firefox').split(',')
const grab = process.env.SCREENSHOTS !== '0'
const fast = process.env.QUICK === '1'
// LIVE_READER=1 lets Chromium make two real model calls. Every other reader response is scripted.
const live = process.env.LIVE_READER === '1'
const synthetic = 'CHECK-Q7-612'
const desktop = { width: 1440, height: 900 },
  mobile = { width: 390, height: 844 }
const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const report = {
  url: url.href,
  started: new Date().toISOString(),
  testData: 'synthetic',
  scope: fast ? 'smoke' : 'full',
  axeTags: tags,
  runs: [],
}
await mkdir(dir, { recursive: true })

function installTestProbe() {
  const record = (window.probe = {
    received: [],
    stopped: 0,
    copy: '',
    fail: false,
    stall: false,
    beacons: 0,
    workers: 0,
  })
  const RealWorker = window.Worker
  window.Worker = class extends RealWorker {
    constructor(...args) {
      if (record.fail) throw new Error('Worker disabled by QA')
      super(...args)
      record.workers++
    }
    postMessage(data, ...rest) {
      record.received.push(JSON.parse(JSON.stringify(data)))
      if (!record.stall) super.postMessage(data, ...rest)
    }
    terminate() {
      record.stopped++
      super.terminate()
    }
  }
  Object.defineProperty(navigator, 'clipboard', {
    value: {
      writeText: async (text) => {
        record.copy = text
      },
    },
  })
  Object.defineProperty(navigator, 'sendBeacon', {
    value: () => {
      record.beacons++
      return false
    },
  })
}
async function exercise(name) {
  const browser = await engines[name].launch({ headless: true })
  const run = {
    engine: name,
    version: browser.version(),
    journeys: [],
    screensChecked: 0,
    axeScreens: [],
    violations: [],
    widths: [],
    consoleErrors: [],
    unexpectedRequests: [],
    sampleRuns: 0,
    privateRuns: 0,
    posts: 0,
    leaks: 0,
    checksAfterLoad: 0,
    readerCalls: 0,
    liveReaderCalls: 0,
  }
  report.runs.push(run)
  console.log('Testing', name, run.version)
  try {
    const context = await browser.newContext({
      viewport: desktop,
      locale: 'en-US',
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
    })
    await context.addInitScript(installTestProbe)
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    const root = page.locator('[data-phase]')
    const tid = (id) => page.getByTestId(id)
    const click = async (id) => tid(id).click()
    const set = async (id, value) => tid(id).fill(value)
    const log = async () => page.evaluate(() => window.probe)
    const snapshots = []
    const reader = { open: false, text: '' }
    let measuring = false
    const loadRequests = new Set()
    let photoURL = ''
    const assetId = new Set()
    run.photoCacheReads = 0
    run.photoTransferBytes = 0
    if (name === 'chromium') {
      const protocol = await context.newCDPSession(page)
      await protocol.send('Network.enable')
      protocol.on('Network.requestWillBeSent', (item) => {
        if (measuring && item.request.url === photoURL) assetId.add(item.requestId)
      })
      protocol.on('Network.loadingFinished', (item) => {
        if (assetId.has(item.requestId)) run.photoTransferBytes += item.encodedDataLength
      })
    }
    context.on('request', (req) => {
      const u = new URL(req.url())
      if (!/^https?:$/.test(u.protocol)) return
      if (reader.open && u.origin === url.origin && u.pathname === '/api/read-policy') {
        // The one request the app may make: policy text, one field, no order or cookie.
        const body = JSON.parse(req.postData())
        if (Object.keys(body).join() !== 'policy' || body.policy !== reader.text) run.leaks++
        if (JSON.stringify([body, req.headers()]).includes(synthetic)) run.leaks++
        if (req.headers().cookie || u.search || req.method() !== 'POST') run.leaks++
        run.readerCalls++
        return
      }
      if (req.method() !== 'GET') run.posts++
      if (
        (req.url() + ' ' + req.postData() + ' ' + JSON.stringify(req.headers())).includes(synthetic)
      )
        run.leaks++
      if (
        measuring &&
        name === 'chromium' &&
        req.method() === 'GET' &&
        req.url() === photoURL &&
        !u.search &&
        !req.headers().referer
      ) {
        run.photoCacheReads++
        return
      }
      if (measuring) run.checksAfterLoad++
      else loadRequests.add(u.pathname)
      if (measuring || u.origin !== url.origin || req.method() !== 'GET')
        run.unexpectedRequests.push({
          origin: u.origin,
          method: req.method(),
          path: u.pathname.replaceAll(synthetic, '[marker]'),
          afterLoad: measuring,
        })
    })
    page.on('pageerror', (e) => run.consoleErrors.push(e.message.slice(0, 160)))
    page.on('console', (m) => {
      if (m.type() === 'error') run.consoleErrors.push(m.text().slice(0, 135))
    })
    page.on('websocket', () => run.leaks++)
    async function open() {
      measuring = false
      const r = await page.goto(url.href, { waitUntil: 'networkidle', timeout: 40000 })
      if (run.document) {
        run.repeatStatus = r.status()
        assert.ok([200, 304].includes(r.status()), 'Revisit ' + r.status())
      } else assert.equal(r.status(), 200)
      const policy = r.headers()['content-security-policy'] || ''
      if (!run.document)
        run.document = {
          status: r.status(),
          noReferrer: r.headers()['referrer-policy'] === 'no-referrer',
          worker: policy.includes('worker-src blob:'),
          sameOriginConnect: policy.includes("connect-src 'self'"),
          frame: policy.includes("frame-ancestors 'none'"),
        }
      assert.ok(Object.values(run.document).every(Boolean), JSON.stringify(run.document))
      await tid('allow').waitFor()
      await page.evaluate(() => document.fonts.ready)
      assert.ok(await page.locator('.photo img').evaluate((i) => i.complete && i.naturalWidth > 0))
      assert.match(await page.title(), /Private order/)
      photoURL = await page.locator('.photo img').evaluate((i) => i.currentSrc)
      assert.equal(new URL(photoURL).origin, url.origin)
      assert.match(
        new URL(photoURL).pathname,
        /^\/_next\/static\/media\/stress-balls\.[a-f0-9]+\.webp$/,
      )
      measuring = true
    }
    async function phase(expected) {
      await page.locator('[data-phase="' + expected + '"]').waitFor()
      assert.equal(await root.getAttribute('data-phase'), expected)
    }
    async function resize(viewport) {
      await page.setViewportSize(viewport)
      if (!run.widths.includes(viewport.width)) run.widths.push(viewport.width)
    }
    async function snap(label, { axe = false, capture = false } = {}) {
      const size = await page.evaluate(() => ({
        width: innerWidth,
        scroll: document.documentElement.scrollWidth,
        dialog: [...document.querySelectorAll('dialog[open]')].some(
          (d) => d.scrollWidth > d.clientWidth + 1,
        ),
      }))
      assert.ok(
        size.width >= size.scroll - 1 && !size.dialog,
        name + ' layout ' + label + ' ' + JSON.stringify(size),
      )
      run.screensChecked++
      if (capture && grab && name === 'chromium' && !snapshots.includes(label)) {
        snapshots.push(label)
        await page.screenshot({
          path: path.join(dir, label + '.png'),
          fullPage: true,
          animations: 'disabled',
        })
      }
      if (axe && !fast) {
        const results = await new AxeBuilder({ page }).withTags(tags).analyze()
        run.axeScreens.push(label)
        for (const violation of results.violations) {
          const item = {
            label,
            id: violation.id,
            impact: violation.impact,
            target: violation.nodes.slice(0, 3).map((n) => n.target.join(' ')),
            detail: violation.nodes[0].failureSummary?.slice(0, 260),
          }
          run.violations.push(item)
          console.log(name, 'axe', item)
        }
      }
    }
    async function noTrace() {
      const storage = await context.storageState({ indexedDB: true })
      const current = await page.evaluate(async () => ({
        url: location.href,
        local: Object.keys(localStorage),
        session: Object.keys(sessionStorage),
        cookie: document.cookie,
        cache: window.caches ? await caches.keys() : [],
        db:
          typeof indexedDB.databases === 'function'
            ? (await indexedDB.databases()).map((d) => d.name)
            : [],
        beacon: window.probe.beacons,
        history: JSON.stringify(history.state),
      }))
      assert.equal(current.url, url.href)
      assert.equal(current.beacon, 0)
      assert.ok(!JSON.stringify([storage, current]).includes(synthetic))
      for (const key of ['local', 'session', 'cache', 'db']) assert.deepEqual(current[key], [], key)
      assert.equal(current.cookie, '')
      assert.equal(run.leaks, 0)
      assert.equal(run.posts, 0)
      assert.equal(run.photoTransferBytes, 0)
      assert.deepEqual(run.unexpectedRequests, [])
    }
    async function lang(ko) {
      if (ko !== (await page.locator('html').evaluate((el) => el.lang === 'ko')))
        await click('lang')
      await page.locator(ko ? 'html[lang=ko]' : 'html[lang=en]').waitFor({ state: 'attached' })
    }
    async function close() {
      await page.keyboard.press('Escape')
      await page.locator('dialog').waitFor({ state: 'detached' })
    }
    async function modal(id, match, screenshot) {
      await click(id)
      const modal = page.locator('dialog[open]')
      await modal.waitFor()
      assert.match(await modal.innerText(), match)
      if (screenshot) await snap(screenshot, { axe: true, capture: true })
      await close()
    }

    async function demo({
      ko = false,
      goal = 'REFUND',
      allow = true,
      record = false,
      discard = false,
    } = {}) {
      await phase('review')
      await lang(ko)
      await click(goal)
      const refund = goal === 'REFUND'
      const expected = { issue: 'SIZE_MISMATCH', stage: 'DELIVERED', request: goal }
      const prefix = ko ? 'ko-' : 'en-'
      const take = async (label, axe = true) =>
        snap(prefix + label, { capture: record, axe: record && axe })
      if (record) {
        await take('order')
        await modal('receipt', /DEMO-4821/)
        await modal('policy', /Amazon Bedrock/, prefix + 'policy')
        await modal('help', /Buy for Me/)
        await click('privacy')
        assert.deepEqual(JSON.parse(await tid('payload').innerText()), expected)
        await take('privacy')
        await close()
      }
      let before = await log()
      if (discard) {
        await click('allow')
        await phase('draft')
        await click('discard')
        await phase('review')
        assert.equal(await tid('letter').count(), 0)
        before = await log()
        run.journeys.push('discard and reselect')
      }
      await click(allow ? 'allow' : 'skip')
      await phase('draft')
      const after = await log()
      assert.deepEqual(after.received.slice(before.received.length), allow ? [expected] : [])
      assert.equal(after.stopped, before.stopped + Number(allow))
      const text = await tid('letter').innerText()
      assert.ok(text.includes('DEMO-4821'))
      assert.equal(/prepaid|선불/.test(text), allow)
      if (refund && allow) assert.match(text, /5 business days|5영업일/)
      if (!refund) assert.doesNotMatch(text, /5 business days|5영업일/)
      assert.equal(await tid('sources').count(), allow ? 1 : 0)
      if (record && allow) await modal('sources', /Amazon Bedrock/)
      if (record && !allow && discard) {
        assert.match(await root.innerText(), /previously allowed|앞서 세 항목/)
      }
      await take('message')
      await click('submit')
      await phase('waiting')
      await take('reply')
      assert.equal(await tid('finish').count(), 0)
      if (refund) {
        await click('load')
        await phase('gap')
        const balance = await root.innerText()
        for (const value of ['$4.99', '$20.00', '$24.99']) assert.ok(balance.includes(value))
        await take('gap')
        await click('follow')
        await phase('followup')
        assert.match(await tid('letter').innerText(), /\$4\.99/)
        await take('follow-up')
        await click('submit')
        await phase('followPending')
        await click('load')
      } else {
        await click('size-wrong')
        await phase('recheck')
        await take('wrong-again', false)
        await click('follow')
        await phase('followup')
        await click('submit')
        await phase('followPending')
        await click('size-ok')
      }
      await phase('done')
      assert.equal((await log()).received.length, after.received.length)
      if (refund) assert.match(await root.innerText(), /\$0\.00/)
      await take('verified')
      await click('finish')
      await phase('review')
      assert.equal(await tid('REFUND').getAttribute('aria-pressed'), 'true')
      run.journeys.push(
        'demo ' +
          prefix +
          goal +
          ' ' +
          (allow ? 'allow' : 'refuse') +
          ' ' +
          page.viewportSize().width,
      )
      run.sampleRuns++
    }

    async function privateCase(goal, ko, allow, record) {
      await lang(ko)
      await click('private')
      await tid('personal').waitFor()
      const refund = goal === 'REFUND'
      const before = await log()
      const capture = (label, axe = record) =>
        snap((ko ? 'ko-' : 'en-') + label, { capture: record, axe })
      await capture('my-order')
      await set('field-item', 'Test cap ' + synthetic)
      await set('field-expected', 'XL')
      await set('field-received', 'extra large')
      await set('field-amount', '14.53')
      await click('compare')
      await page.locator('.info-panel').waitFor()
      await set('field-received', '?')
      await click('compare')
      await page.locator('.warning-panel').waitFor()
      await set('field-received', 'XS')
      await set('field-amount', '14.535')
      await click('compare')
      await page.locator('.warning-panel').waitFor()
      await set('field-amount', '14.53')
      await page.locator('form summary').click()
      await set('field-seller', 'Other ' + synthetic)
      await set('field-ref', synthetic)
      await click('compare')
      await phase('review')
      assert.doesNotMatch(
        await page.locator('body').innerText(),
        /DEMO-4821|Northline|\$24\.99|Citrus|스트레스볼/,
      )
      assert.equal(await tid('policy').count(), 0)
      await click('edit')
      assert.equal(await tid('field-ref').inputValue(), synthetic)
      await click('compare')
      await click(goal)
      await capture('my-review')
      await click('privacy')
      const payload = { issue: 'SIZE_MISMATCH', stage: 'DELIVERED', request: goal }
      assert.deepEqual(JSON.parse(await tid('payload').innerText()), payload)
      assert.ok(!(await page.locator('dialog').innerText()).includes(synthetic))
      await close()
      await click(allow ? 'allow' : 'skip')
      await phase('draft')
      const after = await log()
      assert.deepEqual(after.received.slice(before.received.length), allow ? [payload] : [])
      assert.equal(after.workers, before.workers + Number(allow))
      assert.ok(!JSON.stringify(after.received).includes(synthetic))
      const text = await tid('letter').textContent()
      assert.ok(text.includes(synthetic))
      assert.doesNotMatch(text, /business days|영업일|DEMO|Northline|\$24\.99/)
      assert.ok(!after.copy)
      await click('copy')
      await page.waitForFunction(() => !!window.probe.copy)
      assert.equal((await log()).copy, text)
      await page.evaluate(() => {
        window.probe.copy = ''
      })
      await noTrace()
      await click('submit')
      await phase('manual')
      assert.doesNotMatch(await root.innerText(), /Demo reply|가상 답변/)
      await capture('manual')
      if (refund) {
        const proof = async (value) => {
          await set('observed', value)
          await click('check-total')
        }
        await proof('1.456')
        await root.getByRole('alert').waitFor()
        await proof('0')
        await phase('gap')
        await proof('7')
        await phase('gap')
        await proof('7')
        assert.match(await root.innerText(), /\$7\.53/)
        await proof('16')
        assert.equal(await tid('follow').count(), 0)
        await proof('12')
        await click('follow')
        await phase('followup')
        assert.match(await tid('letter').innerText(), /\$2\.53/)
        assert.doesNotMatch(await tid('letter').innerText(), /original shipping|기존 배송비/)
        await click('submit')
        await proof('14.53')
        await phase('done')
        await root.locator('summary').click()
        await proof('10')
        await phase('gap')
        await proof('14.53')
      } else {
        await set('replacement', 'unknown')
        await click('verify-size')
        await root.getByRole('alert').waitFor()
        await phase('manual')
        await set('replacement', 'S')
        await click('verify-size')
        await phase('recheck')
        await click('follow')
        await phase('followup')
        await click('submit')
        await set('replacement', 'Extra Large')
        await click('verify-size')
      }
      await phase('done')
      await capture('my-check')
      await noTrace()
      await click('finish')
      assert.equal(await tid('field-item').inputValue(), '')
      assert.ok(
        !(await page.evaluate((value) => document.body.innerText.includes(value), synthetic)),
      )
      await click('sample')
      await phase('review')
      assert.equal((await log()).received.length, after.received.length)
      run.journeys.push(
        'own ' + (ko ? 'ko' : 'en') + ' ' + goal + ' ' + (allow ? 'allow' : 'refuse'),
      )
      run.privateRuns++
    }

    async function policyCase(ko) {
      await lang(ko)
      await click('private')
      await click('practice')
      const prefix = ko ? 'ko-' : 'en-'
      assert.match(await tid('policy-found').innerText(), /2/)
      await snap(prefix + 'policy-paste', { axe: true, capture: true })
      const before = await log()
      await click('compare')
      await phase('review')
      await click('allow')
      await phase('draft')
      // The pasted policy must stay out of the helper's three-field message.
      assert.deepEqual((await log()).received.slice(before.received.length), [
        { issue: 'SIZE_MISMATCH', stage: 'DELIVERED', request: 'REFUND' },
      ])
      const clause =
        'For incorrect items we refund the item price and the original shipping charge.'
      const letter = () => tid('letter').innerText()
      assert.ok((await letter()).includes('“' + clause + '”'))
      assert.doesNotMatch(await letter(), /change your mind|final sale|whether shipping/)
      await tid('quotes').locator('summary').click()
      assert.match(await tid('quotes').innerText(), /If you change your mind/)
      await snap(prefix + 'policy-quotes', { axe: true, capture: true })
      const box = tid('quotes').locator('label', { hasText: clause }).locator('input')
      await box.uncheck()
      assert.ok(!(await letter()).includes(clause))
      await box.check()
      await click('submit')
      await set('observed', '32')
      await click('check-total')
      await phase('gap')
      assert.match(await root.innerText(), /exactly the original shipping|배송비와 같은 금액/)
      await snap(prefix + 'policy-gap', { axe: true, capture: true })
      await click('follow')
      await phase('followup')
      assert.ok((await letter()).includes('$5.50') && (await letter()).includes(clause))
      await snap(prefix + 'policy-follow-up', { axe: true, capture: true })
      await click('submit')
      await set('observed', '37.50')
      await click('check-total')
      await phase('done')
      await noTrace()
      await click('finish')
      assert.equal(await tid('field-policy').inputValue(), '')
      await click('sample')
      await phase('review')
      run.journeys.push('pasted policy ' + (ko ? 'ko' : 'en') + ' ' + page.viewportSize().width)
      run.privateRuns++
    }

    async function issueCases(ko) {
      await lang(ko)
      for (const [issue, code, expected, received, goal] of [
        ['item', 'WRONG_ITEM', 'Blue mug', 'Green mug', 'EXCHANGE'],
        ['missing', 'MISSING_ITEM', '3 jars', '2 jars', 'REFUND'],
        ['damaged', 'DAMAGED_ITEM', '', 'Cracked lid', 'EXCHANGE'],
      ]) {
        const label = (ko ? 'ko-' : 'en-') + 'issue-' + issue
        await click('private')
        await click('issue-' + issue)
        assert.equal(await tid('issue-' + issue).getAttribute('aria-pressed'), 'true')
        await set('field-item', 'Kitchen set ' + synthetic)
        if (expected) await set('field-expected', expected)
        else assert.equal(await tid('field-expected').count(), 0)
        await click('compare')
        await page.locator('.warning-panel').waitFor()
        await set('field-received', received)
        await set('field-amount', '18.20')
        await set(
          'field-policy',
          'We do not accept worn items.\nIf your item is damaged, incorrect or missing, contact us.\nIf an item is missing from your order, we refund it.',
        )
        assert.match(
          await tid('policy-found').innerText(),
          /(?:sentences? covers? this problem|해당하는 문장 \d+개)/,
        )
        await snap(label, { axe: issue === 'damaged', capture: true })
        await click('compare')
        await phase('review')
        await click(goal)
        const before = await log()
        await click('allow')
        await phase('draft')
        assert.deepEqual((await log()).received.slice(before.received.length), [
          { issue: code, stage: 'DELIVERED', request: goal },
        ])
        const text = await tid('letter').innerText()
        assert.ok(text.includes(received) && !/\bsize\b|크기/.test(text))
        await snap(label + '-letter', { axe: issue === 'missing', capture: true })
        await click('submit')
        await phase('manual')
        if (goal === 'REFUND') {
          await set('observed', '18.20')
          await click('check-total')
        } else {
          await click('size-wrong')
          await phase('recheck')
          await snap(label + '-again', { axe: issue === 'item', capture: true })
          await click('follow')
          await phase('followup')
          assert.doesNotMatch(await tid('letter').innerText(), /\bsize\b|크기/)
          await click('submit')
          await click('size-ok')
        }
        await phase('done')
        assert.doesNotMatch(await root.innerText(), /\bsize\b|크기/)
        await noTrace()
        await click('finish')
        await click('sample')
        await phase('review')
        run.journeys.push('own ' + issue + ' ' + (ko ? 'ko' : 'en'))
        run.privateRuns++
      }
    }

    async function readerCase(ko) {
      await lang(ko)
      const prefix = ko ? 'ko-' : 'en-'
      const rule =
        'When the parcel holds something other than your selection, we pay postage both ways and send the right one.'
      const text =
        'Returns are open for 30 days from delivery.\n' + rule + '\nGift cards are final sale.'
      const real = live && name === 'chromium'
      const answers = [
        { status: 429, json: { reason: 'limit' } },
        { status: 503, json: { reason: 'unavailable' } },
        // A cut quote and an invented one. The app must widen the first and drop the second.
        {
          status: 200,
          json: {
            clauses: [
              { quote: 'we pay postage both ways', covers: ['wrong'] },
              { quote: 'We refund twice the price.', covers: ['wrong'] },
            ],
          },
        },
      ]
      const scripted = (route) => route.fulfill(answers.shift())
      await click('private')
      await click('issue-item')
      await set('field-item', synthetic)
      await set('field-expected', 'Blue mug')
      await set('field-received', 'Green mug')
      await set('field-amount', '18.20')
      assert.equal(await tid('read-ai').count(), 0)
      await page.locator('form details summary').first().click()
      await set('field-ref', synthetic)
      // An order number inside the paste stops the request before it starts.
      await set('field-policy', text + ' ' + synthetic)
      await click('read-ai')
      assert.match(await tid('read-result').innerText(), /order number|주문번호/)
      assert.equal(run.posts, 0)
      await set('field-policy', text)
      assert.match(await tid('policy-found').innerText(), /No sentence|문장이 없습니다/)
      reader.open = true
      reader.text = text
      await page.route('**/api/read-policy', scripted)
      for (const word of [/limit is used|한도에 도달/, /could not read|읽지 못했습니다/]) {
        await click('read-ai')
        await tid('read-result').filter({ hasText: word }).waitFor()
      }
      // The browser logs the two scripted failures by itself.
      run.consoleErrors = run.consoleErrors.filter((m) => !/status of (?:429|503)/.test(m))
      if (real) {
        await page.unroute('**/api/read-policy', scripted)
        run.liveReaderCalls++
      }
      await click('read-ai')
      await tid('read-result')
        .filter({ hasText: /AI found 1 more|1개를 더/ })
        .waitFor({ timeout: 35000 })
      await snap(prefix + 'reader', { axe: true, capture: true })
      if (!real) await page.unroute('**/api/read-policy', scripted)
      reader.open = false
      await click('compare')
      await phase('review')
      await click('EXCHANGE')
      await click('allow')
      await phase('draft')
      const letter = () => tid('letter').innerText()
      assert.ok(!(await letter()).includes(rule), 'A model find must not be preselected')
      assert.match(await tid('quotes').innerText(), /Found by AI|AI가 찾음/)
      await snap(prefix + 'reader-quotes', { axe: true, capture: true })
      await tid('quote-A1').check()
      assert.ok((await letter()).includes('“' + rule + '”'))
      await snap(prefix + 'reader-letter', { axe: true, capture: true })
      await noTrace()
      await click('sample')
      await phase('review')
      run.journeys.push('AI policy reader ' + (ko ? 'ko' : 'en') + (real ? ' live' : ' scripted'))
      run.privateRuns++
    }

    async function keyboardDemo() {
      await lang(false)
      await page.keyboard.press('Tab')
      // Use Tab and Enter only for the actual recovery journey.
      for (const target of ['allow', 'submit', 'load', 'follow', 'submit', 'load', 'finish']) {
        for (let attempts = 0; attempts < 24; attempts++) {
          if (await tid(target).evaluate((e) => document.activeElement === e)) break
          await page.keyboard.press('Tab')
        }
        assert.ok(
          await tid(target).evaluate((e) => document.activeElement === e),
          target + ' unreachable via Tab',
        )
        await page.keyboard.press('Enter')
        if (target === 'allow') await phase('draft')
      }
      await phase('review')
      run.journeys.push('keyboard only')
    }
    await open()
    await demo({ record: true })
    await noTrace()
    await resize(mobile)
    await demo({ goal: 'EXCHANGE', ko: true, allow: false, record: true, discard: true })
    await privateCase('REFUND', false, true, true)
    await policyCase(true)
    await issueCases(true)
    await readerCase(true)
    await resize({ width: 320, height: 730 })
    await privateCase('EXCHANGE', true, false, false)
    await noTrace()
    if (!fast) {
      await lang(false)
      for (const v of ['Large', '', 'Small']) {
        await tid('sample-size').selectOption({ value: v })
        assert.equal(await tid('allow').count(), v === 'Small' ? 1 : 0)
        await snap('alternative-' + (v || 'unknown'), { axe: v === 'Large' })
      }
      run.journeys.push('same size and not sure')
      await page.evaluate(() => {
        window.probe.fail = true
      })
      await click('allow')
      await root.getByRole('alert').waitFor()
      await click('skip')
      await phase('draft')
      await click('discard')
      await page.evaluate(() => {
        window.probe.fail = false
        window.probe.stall = true
      })
      await click('allow')
      await phase('asking')
      await click('skip')
      await phase('draft')
      await click('discard')
      await click('allow')
      await phase('asking')
      await click('reset')
      await phase('review')
      await click('allow')
      await root.getByRole('alert').waitFor()
      await page.evaluate(() => {
        window.probe.stall = false
      })
      await click('reset')
      await phase('review')
      const probe = await log()
      assert.equal(probe.workers, probe.stopped)
      run.journeys.push('failure, timeout, cancel and restart')
      await resize(desktop)
      if (name === 'chromium') await keyboardDemo()
      await policyCase(false)
      await issueCases(false)
      await readerCase(false)
      await privateCase('EXCHANGE', false, true, false)
      await privateCase('REFUND', true, false, false)
      await lang(false)
      await click('private')
      await set('field-item', synthetic)
      await page.evaluate(() => {
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
      })
      await phase('review')
      await click('private')
      assert.equal(await tid('field-item').inputValue(), '')
      await set('field-item', synthetic)
      await noTrace()
      run.preReloadWorkers = (await log()).workers
      await open()
      await click('private')
      assert.equal(await tid('field-item').inputValue(), '')
      await click('sample')
      run.journeys.push('reset, simulated BFCache restoration, new page load')
      for (const width of [320, 375, 768, 820, 1024, 1280, 1440]) {
        await resize({ width, height: width < 768 ? 812 : 860 })
        for (const ko of [false, true]) {
          await lang(ko)
          await snap('review-' + width + (ko ? '-ko' : '-en'), {
            capture: [320, 820, 1280].includes(width),
          })
        }
      }
      for (const width of [320, 1280]) {
        await resize({ width, height: width === 320 ? 740 : 800 })
        for (const ko of [false, true])
          for (const goal of ['REFUND', 'EXCHANGE'])
            for (const allow of [true, false]) {
              await demo({ ko, goal, allow })
            }
      }
    }
    await noTrace()
    run.loadAssets = loadRequests.size
    const probe = await log()
    run.workers = (run.preReloadWorkers || 0) + probe.workers
    assert.equal(probe.workers, probe.stopped)
    assert.deepEqual(run.consoleErrors, [])
    assert.deepEqual(run.violations, [])
    await context.close()
    run.completed = true
    console.log(name, 'OK', run.screensChecked, 'screens', run.journeys.length, 'journeys')
  } finally {
    await browser.close()
  }
}
const outcomes = await Promise.allSettled(enabled.map(exercise))
const errors = outcomes.flatMap((result, i) =>
  result.status === 'rejected'
    ? [{ name: enabled[i], message: String(result.reason?.stack || result.reason).slice(0, 1800) }]
    : [],
)
report.finished = new Date().toISOString()
report.passed = !errors.length
report.errors = errors
await writeFile(path.join(dir, 'browser.json'), JSON.stringify(report, null, 2) + '\n')
if (errors.length) {
  console.error(errors)
  process.exitCode = 1
}
