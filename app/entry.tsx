import { type FormEvent, useMemo, useState } from 'react'
import { ArrowRight, ShieldCheck, Check, Info } from 'lucide-react'
import {
  checkSize,
  personalOrder,
  parseMoney,
  practice,
  type LocalFields,
  type Order,
} from '../lib/order'
import { findClauses, policyLimit } from '../lib/clauses'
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
  const result = checkSize(fields.expected, fields.received)
  const covering = useMemo(
    () => findClauses(fields.policy).filter((c) => c.helps).length,
    [fields.policy],
  )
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
  function input(key: keyof LocalFields, label: string, placeholder: string, limit = 80) {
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
          <h2>{t('What arrived?', '어떤 상품을 받았나요?')}</h2>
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
            'Use the wording on the order and the label. A short item name is enough.',
            '주문 내역과 상품 라벨에 적힌 규격을 써 주세요. 상품명은 짧게 적어도 됩니다.',
          )}
        </p>
        {input('item', t('Item', '상품'), t('e.g. Cotton sweatshirt', '예시 맨투맨'))}
        <div className="duo">
          {input('expected', t('Size ordered', '주문한 규격'), t('Large', '대형'), 32)}
          {input('received', t('Size received', '받은 규격'), t('Small', '소형'), 32)}
        </div>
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
              'Paste the returns page in English. It stays in this tab.',
              '영문 반품 안내를 붙여넣으세요. 이 탭에서만 처리합니다.',
            )}
            onChange={(e) => onChange({ ...fields, policy: e.target.value })}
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
                'We look for sentences about a wrong item and skip change-of-mind rules.',
                '오배송에 해당하는 문장을 찾고 단순 변심 규정은 제외합니다.',
              )
            : covering
              ? t(
                  covering +
                    (covering === 1 ? ' sentence covers' : ' sentences cover') +
                    ' a seller’s mistake.',
                  '판매자 실수에 해당하는 문장 ' + covering + '개를 찾았습니다.',
                )
              : t(
                  'No sentence clearly covers a wrong item. You can still ask the seller.',
                  '오배송에 명확히 해당하는 문장이 없습니다. 판매자에게 문의할 수 있습니다.',
                )}
        </p>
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
                    'The size labels match. There’s no size mismatch to report.',
                    '두 규격이 일치합니다. 크기 불일치로 요청할 필요가 없습니다.',
                  )
                : result === 'unknown'
                  ? t(
                      'Check both size labels before continuing.',
                      '두 규격을 모두 확인한 뒤 진행하세요.',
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
          {t('Compare sizes', '규격 비교')}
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
            'If the labels differ, choose a refund or exchange, copy your request, and compare the result yourself. Check the actual seller’s policy for fees and deadlines.',
            '표시가 다르면 환불 또는 교환 요청서를 복사하고 결과를 직접 확인할 수 있습니다. 비용과 기한은 해당 판매자 규정을 확인하세요.',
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
