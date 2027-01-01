import { useState } from 'react'
import {
  ArrowRight,
  BadgeCheck,
  Check,
  CircleDashed,
  Clock3,
  RotateCcw,
  TriangleAlert,
} from 'lucide-react'
import type { PanelProps } from './request'
import { checkSize, money, parseMoney, reconcile, orderText, missingShipping } from '../lib/order'
import { Action, Line, Safe } from './parts'

export function Verify({ s, send, ko, t }: PanelProps) {
  const o = s.order!
  const demo = s.mode === 'sample',
    refund = s.goal === 'REFUND'
  const { result, posted, gap } = reconcile(o, s.credits)
  const waiting = s.phase === 'waiting' || s.phase === 'followPending'
  const done = s.phase === 'done'
  const expected = orderText(o, 'expected', ko)
  const sized = o.issue === 'size'
  const [amount, setAmount] = useState('')
  const [size, setSize] = useState('')
  const [invalid, setInvalid] = useState(false)
  const proof = () => {
    const value = parseMoney(amount)
    if (value === null) {
      setInvalid(true)
      return
    }
    send({ type: 'total', amount: value })
    setAmount('')
    setInvalid(false)
  }
  const verifySize = () => {
    if (checkSize(o.expected, size) === 'unknown') {
      setInvalid(true)
      return
    }
    send({ type: 'replacement', size: size.trim() })
    setSize('')
    setInvalid(false)
  }
  const retry = () => send({ type: 'follow' })
  function balance() {
    return (
      <div className="balance">
        <Line a={t('Expected refund', '예상 환급액')} b={money(o.target)} />
        {demo ? (
          s.credits.map((c, i) => (
            <Line
              key={c.id}
              a={i === 0 ? t('Item credit', '상품 대금 입금') : t('Shipping credit', '배송비 입금')}
              b={money(c.amount)}
            />
          ))
        ) : (
          <Line a={t('Confirmed so far', '직접 확인한 누적액')} b={money(posted)} />
        )}
        <Line
          strong
          a={gap < 0 ? t('Above expected', '초과 금액') : t('Still owed', '남은 금액')}
          b={money(Math.abs(gap))}
        />
      </div>
    )
  }
  function manualAmount() {
    return (
      <div className="manual">
        <label htmlFor="observed">
          {t('Total already credited (USD)', '지금까지 실제 입금된 총액 (USD)')}
        </label>
        <div className="measure">
          <input
            autoComplete="off"
            id="observed"
            data-testid="observed"
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            maxLength={11}
            onKeyDown={(e) => {
              if (e.key === 'Enter') proof()
            }}
            onChange={(e) => {
              setInvalid(false)
              setAmount(e.target.value)
            }}
          />
          <button className="btn solid" data-testid="check-total" onClick={proof}>
            {t('Check', '확인')}
            <ArrowRight size={16} />
          </button>
        </div>
        {invalid && (
          <p role="alert">
            {t(
              'Enter a valid amount, including 0 if nothing has posted.',
              '정확한 금액을 입력하세요. 입금 전이라면 0을 입력하세요.',
            )}
          </p>
        )}
      </div>
    )
  }
  function exchangeCheck() {
    return (
      <>
        <div className="compare-pair">
          <span>
            {sized
              ? t('Size you ordered', '주문했던 크기')
              : t('You should have', '받아야 할 상품')}
          </span>
          <b>{expected}</b>
        </div>
        <p className="sub">
          {t(
            'Check the replacement only after delivery. Until then, leave the case open.',
            '교환품을 받은 뒤 확인하세요. 받기 전에는 미확인 상태로 둡니다.',
          )}
        </p>
        {demo || !sized ? (
          <div className="stack">
            <Action id="size-ok" onClick={() => send({ type: 'replacement', size: o.expected })}>
              {demo
                ? t('Large arrived', '대형을 받았어요')
                : t('The right item arrived', '제대로 받았어요')}
            </Action>
            <Action
              id="size-wrong"
              tone="outline"
              arrow={false}
              onClick={() => send({ type: 'replacement', size: o.received })}
            >
              {demo
                ? t('Small arrived again', '소형이 또 왔어요')
                : t('It’s still not right', '아직 문제가 있어요')}
            </Action>
          </div>
        ) : (
          <>
            <div className="manual">
              <label htmlFor="received-new">{t('Replacement size', '교환품의 크기')}</label>
              <div className="measure">
                <input
                  maxLength={32}
                  value={size}
                  autoComplete="off"
                  id="received-new"
                  data-testid="replacement"
                  spellCheck={false}
                  onChange={(e) => {
                    setInvalid(false)
                    setSize(e.target.value)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') verifySize()
                  }}
                />
                <button
                  data-testid="verify-size"
                  className="btn solid"
                  disabled={!size.trim()}
                  onClick={verifySize}
                >
                  {t('Check', '확인')}
                  <Check size={17} />
                </button>
              </div>
              {invalid && (
                <p role="alert">
                  {t(
                    'Wait until you can confirm the replacement label.',
                    '교환품 라벨을 확인한 뒤 입력해 주세요.',
                  )}
                </p>
              )}
            </div>
          </>
        )}
      </>
    )
  }
  if (done)
    return (
      <>
        <div className="status-icon success">
          <BadgeCheck size={32} />
        </div>
        <h2>
          {refund
            ? t('Full refund matched', '전액 환급을 확인했어요')
            : sized
              ? t('The size matches', '교환품의 크기가 맞아요')
              : t('The right item arrived', '주문한 상품을 받았어요')}
        </h2>
        <p className="sub">
          {refund
            ? demo
              ? t(
                  'Both credits now add up to the amount paid, including shipping.',
                  '두 입금액을 더하면 배송비를 포함한 결제 금액과 일치합니다.',
                )
              : t(
                  'Your confirmed total matches your expected refund.',
                  '직접 확인한 누적 입금액이 예상 환급액과 일치합니다.',
                )
            : t(
                'The replacement matches your original order.',
                '교환품이 처음 주문한 내용과 일치합니다.',
              )}
        </p>
        {refund ? (
          balance()
        ) : (
          <div className="balance">
            <Line a={t('Ordered', '주문')} b={expected} />
            <Line strong a={t('Replacement', '교환품')} b={expected} />
          </div>
        )}
        <Safe>
          {demo
            ? t(
                'Sample outcome. No money or goods changed hands.',
                '예시 결과입니다. 실제 금전이나 상품은 이동하지 않았습니다.',
              )
            : t(
                'Based only on your entries. No bank or seller account was accessed.',
                '직접 입력한 값만 대조했습니다. 은행이나 판매자 계정에는 접근하지 않았습니다.',
              )}
        </Safe>
        {!demo && (
          <details>
            <summary>{t('Correct my result', '결과 다시 입력')}</summary>
            {refund ? manualAmount() : exchangeCheck()}
          </details>
        )}
        <Action id="finish" arrow={false} onClick={() => send({ type: 'switch', mode: s.mode })}>
          <RotateCcw size={17} />
          {t('Clear & start again', '기록 지우고 다시 시작')}
        </Action>
      </>
    )
  if (!refund && s.phase === 'recheck')
    return (
      <>
        <div className="status-icon warn">
          <TriangleAlert />
        </div>
        <h2>
          {sized
            ? t('The replacement still differs', '교환품도 크기가 달라요')
            : t('The replacement isn’t right', '다시 받은 상품에도 문제가 있어요')}
        </h2>
        <div className="balance">
          <Line a={t('Ordered', '주문')} b={expected} />
          <Line
            a={t('Replacement', '교환품')}
            b={demo ? orderText(o, 'received', ko) : s.replacement}
          />
        </div>
        <Action id="follow" onClick={retry}>
          {t('Ask for a correction', '다시 문의하기')}
        </Action>
        <details className="edit-proof">
          <summary>{t('Check again', '다시 확인')}</summary>
          {exchangeCheck()}
        </details>
      </>
    )
  if (refund && s.phase === 'gap')
    return (
      <>
        <div className="status-icon warn">
          <TriangleAlert />
        </div>
        <h2>
          {result === 'review'
            ? t('Double-check the amount', '입금액을 다시 확인하세요')
            : result === 'pending'
              ? t('No credit confirmed yet', '아직 입금되지 않았어요')
              : t(money(gap) + ' is still missing', money(gap) + '가 아직 부족해요')}
        </h2>
        <p className="sub">
          {demo
            ? t(
                'The item was refunded. The original shipping charge was left out.',
                '상품 금액만 입금됐고 원래 결제한 배송비가 빠졌습니다.',
              )
            : result === 'review'
              ? t(
                  'The total is higher than expected. Check for other orders or repeated credits.',
                  '입력한 금액이 예상보다 큽니다. 다른 주문이나 중복 내역을 확인하세요.',
                )
              : missingShipping(o, gap)
                ? t(
                    'That is exactly the original shipping you paid. The seller may have refunded only the item.',
                    '처음 결제한 배송비와 같은 금액입니다. 상품 대금만 환불됐을 수 있습니다.',
                  )
                : t(
                    'Compare only posted credits for this order. Exclude pending amounts.',
                    '이 주문에서 입금이 확정된 금액만 더하세요. 처리 중인 금액은 제외합니다.',
                  )}
        </p>
        {balance()}
        {!demo && manualAmount()}
        {result !== 'review' && (
          <Action id="follow" onClick={retry}>
            {t('Request the remaining ' + money(gap), '차액 ' + money(gap) + ' 문의하기')}
          </Action>
        )}
      </>
    )
  if (demo && waiting)
    return (
      <>
        <div className="status-icon">
          <Clock3 size={28} />
        </div>
        <h2>
          {refund
            ? s.phase === 'followPending'
              ? t('Shipping refund approved', '배송비 환불이 승인됐어요')
              : t('Refund approved. Check the credit.', '환불이 승인됐어요. 입금을 확인하세요.')
            : t('Replacement shipped', '교환품을 발송했어요')}
        </h2>
        <div className="reply">
          <b>
            {t('Demo reply', '가상 답변')} · {o.seller}
          </b>
          <p>
            {refund
              ? s.phase === 'followPending'
                ? t(
                    '“We missed the shipping charge. We’ve issued a separate refund for $4.99.”',
                    '“배송비를 누락했습니다. 4.99달러를 별도로 환불했습니다.”',
                  )
                : t(
                    '“We accepted the return and issued your refund. Check your original payment method.”',
                    '“반품을 승인하고 환불을 처리했습니다. 결제 수단에서 확인해 주세요.”',
                  )
              : t(
                  '“Your replacement is on its way. Please check the size when it arrives.”',
                  '“교환품을 보냈습니다. 받으신 뒤 크기를 확인해 주세요.”',
                )}
          </p>
        </div>
        {refund ? (
          <>
            <p className="sub">
              {t(
                'A seller reply is not proof of payment. Compare the sample credits with the ' +
                  money(o.target) +
                  ' you paid.',
                '판매자 답변만으로는 입금을 확인할 수 없습니다. 예시 입금 내역을 결제 금액 ' +
                  money(o.target) +
                  '와 대조하세요.',
              )}
            </p>
            <Action id="load" onClick={() => send({ type: 'load', generation: s.generation })}>
              {s.phase === 'followPending'
                ? t('Verify both credits', '두 입금 내역 검증')
                : t('Check sample credit', '예시 입금 내역 확인')}
            </Action>
          </>
        ) : (
          exchangeCheck()
        )}
      </>
    )
  return (
    <>
      <div className="status-icon">
        <CircleDashed size={28} />
      </div>
      <h2>
        {refund
          ? t('Check the credited amount', '입금액 확인')
          : t('Check the replacement', '교환품 확인')}
      </h2>
      {refund ? (
        <>
          <p className="sub">
            {t(
              'Enter the total you can confirm for this order. Exclude pending amounts or unrelated credits.',
              '이 주문에 대해 입금이 확정된 총액을 입력하세요. 예정 금액과 다른 주문은 제외합니다.',
            )}
          </p>
          <div className="compare-pair">
            <span>{t('Expected refund', '예상 환급액')}</span>
            <b>{money(o.target)}</b>
          </div>
          {manualAmount()}
        </>
      ) : (
        exchangeCheck()
      )}
      <Safe>
        {t(
          'Your entries stay in this tab. You can check again without sharing a statement.',
          '입력값은 이 탭에만 남습니다. 거래 명세서를 공유할 필요가 없습니다.',
        )}
      </Safe>
    </>
  )
}
