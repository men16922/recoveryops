import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ShieldCheck, Check, Info, ScanSearch } from 'lucide-react'
import {
  checkSize,
  personalOrder,
  parseMoney,
  practice,
  issues,
  issueName,
  type LocalFields,
  type Order,
} from '../lib/order'
import { applies, findClauses, policyLimit } from '../lib/clauses'
import { accept, readable, readerMinimum } from '../lib/reader'
import { type Translate, Safe } from './parts'

export function Entry({
  fields,
  onChange,
  onOrder,
  t,
}: {
  fields: LocalFields
  onChange: (f: LocalFields) => void
  onOrder: (o: Order) => void
  t: Translate
}) {
  const [attempt, setAttempt] = useState(false)
  const damaged = fields.issue === 'damaged'
  const result = checkSize(damaged ? 'Undamaged' : fields.expected, fields.received)
  const wording = {
    size: {
      a: t('Size ordered', '주문한 규격'),
      b: t('Size received', '받은 규격'),
      ax: t('Large', '대형'),
      bx: t('Small', '소형'),
    },
    item: {
      a: t('What you ordered', '주문한 상품'),
      b: t('What arrived', '받은 상품'),
      ax: t('Blue, 12 oz', '파란색, 350ml'),
      bx: t('Green, 16 oz', '초록색, 470ml'),
    },
    missing: {
      a: t('What it should include', '포함돼야 할 구성'),
      b: t('What arrived', '받은 구성'),
      ax: t('3 jars', '3병'),
      bx: t('2 jars', '2병'),
    },
    damaged: {
      a: '',
      b: t('What is wrong with it?', '어떤 문제가 있나요?'),
      ax: '',
      bx: t('Cracked lid', '뚜껑 깨짐'),
    },
  }[fields.issue]
  const covering = useMemo(
    () => findClauses(fields.policy).filter((c) => applies(c, fields.issue)).length,
    [fields.policy, fields.issue],
  )
  // The optional reader sends the policy text alone, and only after a click.
  const [reading, setReading] = useState<'idle' | 'busy' | 'done' | 'limit' | 'failed' | 'ref'>(
    'idle',
  )
  const call = useRef<AbortController | null>(null)
  const latest = useRef(fields)
  latest.current = fields
  useEffect(() => () => call.current?.abort(), [])
  const paste = useMemo(() => readable(fields.policy), [fields.policy])
  const extra = fields.extra.filter((c) => applies(c, fields.issue)).length
  function setPolicy(policy: string) {
    call.current?.abort()
    setReading('idle')
    onChange({ ...fields, policy, extra: [] })
  }
  async function readWithAI() {
    const { policy, ref } = fields
    // The order number is the one order detail a pasted page could plausibly contain.
    if (ref.trim().length > 3 && policy.includes(ref.trim())) return setReading('ref')
    const control = new AbortController()
    call.current = control
    setReading('busy')
    try {
      const response = await fetch('/api/read-policy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({ policy: paste.text }),
        signal: AbortSignal.any([control.signal, AbortSignal.timeout(28000)]),
      })
      if (!response.ok) return setReading(response.status === 429 ? 'limit' : 'failed')
      const { clauses } = (await response.json()) as { clauses?: unknown }
      if (control.signal.aborted) return
      // Checked again here, against the text in this tab.
      const found = accept(paste.text, clauses, findClauses(policy))
      onChange({ ...latest.current, extra: found })
      setReading('done')
    } catch {
      if (!control.signal.aborted) setReading('failed')
    }
  }
  const badShipping =
    !!fields.shipping.trim() &&
    (parseMoney(fields.shipping) === null ||
      parseMoney(fields.shipping)! >= (parseMoney(fields.amount) ?? Infinity))
  function submit(e: FormEvent) {
    e.preventDefault()
    setAttempt(true)
    const order = personalOrder(fields)
    if (order) onOrder(order)
  }
  function input(
    key: Exclude<keyof LocalFields, 'extra' | 'policy' | 'issue'>,
    label: string,
    placeholder: string,
    limit = 80,
  ) {
    return (
      <label>
        {label}
        <input
          data-testid={'field-' + key}
          value={fields[key]}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          inputMode={key === 'amount' || key === 'shipping' ? 'decimal' : 'text'}
          maxLength={limit}
          placeholder={placeholder}
          onChange={(e) => {
            setAttempt(false)
            onChange({ ...fields, [key]: e.target.value })
          }}
        />
      </label>
    )
  }
  return (
    <div className="private-section">
      <form onSubmit={submit} autoComplete="off" className="panel form-card" data-testid="personal">
        <div className="row spread">
          <h2>{t('What went wrong?', '무엇이 잘못됐나요?')}</h2>
          <button
            type="button"
            className="inline"
            data-testid="practice"
            onClick={() => {
              setAttempt(false)
              onChange(practice)
            }}
          >
            {t('Fill in an example', '예시로 채우기')}
          </button>
        </div>
        <p className="sub">
          {t(
            'Pick the problem, then use the wording on the order and the label.',
            '문제 유형을 고르고 주문 내역과 상품에 적힌 내용을 써 주세요.',
          )}
        </p>
        <div className="issues" role="group" aria-label={t('What went wrong', '문제 유형')}>
          {issues.map((issue) => (
            <button
              type="button"
              key={issue}
              data-testid={'issue-' + issue}
              aria-pressed={fields.issue === issue}
              onClick={() => {
                setAttempt(false)
                onChange({ ...fields, issue })
              }}
            >
              {issueName(issue, t('en', 'ko') === 'ko')}
            </button>
          ))}
        </div>
        {input('item', t('Item', '상품'), t('e.g. Cotton sweatshirt', '예시 맨투맨'))}
        {damaged ? (
          input('received', wording.b, wording.bx, 60)
        ) : (
          <div className="duo">
            {input('expected', wording.a, wording.ax, 32)}
            {input('received', wording.b, wording.bx, 32)}
          </div>
        )}
        <div className="duo">
          {input('amount', t('Expected refund (USD)', '예상 환급액 (USD)'), '0.00', 11)}
          {input('shipping', t('Shipping included (optional)', '포함된 배송비 (선택)'), '0.00', 11)}
        </div>
        <label>
          {t('Seller’s return policy (optional)', '판매자 반품 약관 (선택)')}
          <textarea
            data-testid="field-policy"
            value={fields.policy}
            rows={5}
            maxLength={policyLimit}
            spellCheck={false}
            autoComplete="off"
            aria-describedby="policy-found"
            placeholder={t(
              'Paste the store’s returns page. It stays in this tab unless you ask AI to read it.',
              '판매자의 반품 안내를 붙여넣으세요. AI에게 요청하지 않으면 이 탭에서만 처리합니다.',
            )}
            onChange={(e) => setPolicy(e.target.value)}
          />
        </label>
        <p
          className={covering ? 'found ok' : 'found'}
          id="policy-found"
          role="status"
          data-testid="policy-found"
        >
          {!fields.policy.trim()
            ? t(
                'We look for sentences about this problem and skip change-of-mind rules.',
                '이 문제에 해당하는 문장을 찾고 단순 변심 규정은 제외합니다.',
              )
            : covering
              ? t(
                  covering +
                    (covering === 1 ? ' sentence covers' : ' sentences cover') +
                    ' this problem.',
                  '이 문제에 해당하는 문장 ' + covering + '개를 찾았습니다.',
                )
              : t(
                  'No sentence clearly covers this problem. You can still ask the seller.',
                  '이 문제에 명확히 해당하는 문장이 없습니다. 판매자에게 문의할 수 있습니다.',
                )}
        </p>
        {fields.policy.trim().length >= readerMinimum && (
          <div className="reader">
            <button
              type="button"
              className="btn outline"
              data-testid="read-ai"
              disabled={reading === 'busy' || reading === 'done'}
              onClick={readWithAI}
            >
              <ScanSearch size={18} />
              {reading === 'busy'
                ? t('Reading…', '읽는 중…')
                : t('Ask AI to read it too', 'AI에게도 읽어 달라고 하기')}
            </button>
            <p role="status" data-testid="read-result">
              {reading === 'done'
                ? extra
                  ? t(
                      'AI found ' +
                        extra +
                        ' more. Check ' +
                        (extra === 1 ? 'it' : 'them') +
                        ' in your draft before adding.',
                      'AI가 ' + extra + '개를 더 찾았습니다. 문안 화면에서 확인하고 추가하세요.',
                    )
                  : t(
                      'AI found nothing more for this problem.',
                      'AI가 이 문제에 해당하는 문장을 더 찾지 못했습니다.',
                    )
                : reading === 'limit'
                  ? t(
                      'Today’s AI reading limit is used up. The on-device check still works.',
                      '오늘의 AI 사용 한도에 도달했습니다. 기기 내 확인은 계속 됩니다.',
                    )
                  : reading === 'failed'
                    ? t(
                        'AI could not read it this time. The on-device check still works.',
                        '이번에는 AI가 읽지 못했습니다. 기기 내 확인은 계속 됩니다.',
                      )
                    : reading === 'ref'
                      ? t(
                          'Your order number is in this text. Remove it before asking AI.',
                          '이 글에 주문번호가 있습니다. 지운 뒤 AI에게 요청하세요.',
                        )
                      : paste.clipped
                        ? t(
                            'Sends the first part of this long page to Amazon Bedrock. Your order stays here.',
                            '긴 약관의 앞부분만 Amazon Bedrock에 보냅니다. 주문 정보는 보내지 않습니다.',
                          )
                        : t(
                            'Sends only this policy to Amazon Bedrock. Your order stays here.',
                            '이 약관만 Amazon Bedrock에 보냅니다. 주문 정보는 보내지 않습니다.',
                          )}
            </p>
          </div>
        )}
        <details>
          <summary>
            {t('Add seller and order number (optional)', '판매자와 주문번호 추가 (선택)')}
          </summary>
          <div className="duo">
            {input('seller', t('Seller', '판매자'), t('Store name', '상점 이름'), 45)}
            {input('ref', t('Order number', '주문번호'), t('Reference only', '주문 식별자'), 45)}
          </div>
        </details>
        {attempt && (
          <div role="status" className={result === 'match' ? 'info-panel' : 'warning-panel'}>
            {result === 'match' ? <Check size={18} /> : <Info size={18} />}
            <span>
              {result === 'match'
                ? t(
                    'Both descriptions match. There’s no problem to report.',
                    '두 내용이 일치합니다. 요청할 문제가 없습니다.',
                  )
                : result === 'unknown'
                  ? t(
                      'Describe what you can confirm before continuing.',
                      '확인한 내용을 입력한 뒤 진행하세요.',
                    )
                  : !parseMoney(fields.amount)
                    ? t(
                        'Enter a positive dollar amount with up to two decimal places.',
                        '0보다 큰 금액을 소수점 둘째 자리까지 입력해 주세요.',
                      )
                    : badShipping
                      ? t(
                          'Shipping must be a dollar amount lower than the expected refund.',
                          '배송비는 예상 환급액보다 작은 금액으로 입력해 주세요.',
                        )
                      : t(
                          'Check the item name and use plain labels.',
                          '상품명과 규격을 일반 문자로 입력해 주세요.',
                        )}
            </span>
          </div>
        )}
        <button type="submit" className="btn solid" data-testid="compare">
          {t('Continue', '계속')}
          <ArrowRight size={18} />
        </button>
      </form>
      <section className="private-info">
        <div className="emblem">
          <ShieldCheck size={32} />
        </div>
        <h2>{t('One order. No account access.', '한 건만 확인합니다')}</h2>
        <p>
          {t(
            'No store sign-in, inbox access or card number. We check what you type on this device.',
            '쇼핑몰 로그인, 메일함 접근, 카드번호가 필요하지 않습니다. 입력한 내용은 기기 안에서만 대조합니다.',
          )}
        </p>
        <p>
          {t(
            'Choose a refund or replacement, copy your request, and check the result yourself. Check the actual seller’s policy for fees and deadlines.',
            '환불 또는 교환 요청서를 복사하고 결과를 직접 확인할 수 있습니다. 비용과 기한은 해당 판매자 규정을 확인하세요.',
          )}
        </p>
        <Safe>
          {t(
            'Do not enter contact or payment details. Switching orders or reloading clears this form.',
            '연락처나 결제 정보는 적지 마세요. 주문을 전환하거나 새로고침하면 입력 내용이 지워집니다.',
          )}
        </Safe>
      </section>
    </div>
  )
}
