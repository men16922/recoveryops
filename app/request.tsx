import { useState, type Dispatch, useRef } from 'react'
import {
  Check,
  ShieldCheck,
  ChevronRight,
  HandCoins,
  Repeat2,
  ArrowLeft,
  Copy,
  LoaderCircle,
  LockKeyhole,
} from 'lucide-react'
import type { Case, Event } from '../lib/machine'
import {
  checkSize,
  goalName,
  money,
  reconcile,
  type Goal,
  orderText,
  issueName,
} from '../lib/order'
import { letter } from '../lib/letter'
import { type Translate, Action, Safe } from './parts'
import type { Info } from './details'
import { applies, relevant, type Clause } from '../lib/clauses'

export type PanelProps = {
  s: Case
  send: Dispatch<Event>
  t: Translate
  ko: boolean
  show: (i: Info) => void
}

export function Review({ s, send, t, ko, show }: PanelProps) {
  const o = s.order!
  const busy = s.phase === 'asking'
  const status = checkSize(o.expected, o.received)
  if (status !== 'mismatch') {
    const match = status === 'match'
    return (
      <>
        <div className="status-icon">{match ? <Check size={26} /> : <ShieldCheck size={26} />}</div>
        <h2>
          {match
            ? t('Both labels say Large', '두 상품 모두 대형입니다')
            : t('Check the label first', '라벨을 먼저 확인하세요')}
        </h2>
        <p className="sub">
          {match
            ? t(
                'There’s no size mismatch to report. No request was created.',
                '크기가 일치해 요청을 만들지 않았습니다.',
              )
            : t(
                'We’ll wait until you can confirm what arrived. A receipt alone can’t tell us what was in the box.',
                '어떤 크기를 받았는지 확인할 때까지 보류합니다. 주문서만으로 실물의 크기를 판단할 수 없습니다.',
              )}
        </p>
        <Safe>
          {t(
            'The helper has not run. No message was prepared.',
            '도우미를 실행하거나 문안을 만들지 않았습니다.',
          )}
        </Safe>
        <Action id="show-mismatch" onClick={() => send({ type: 'sample-size', size: 'Small' })}>
          {t('Try the wrong-size example', '다른 크기를 받은 예시 보기')}
        </Action>
      </>
    )
  }
  function radio(goal: Goal) {
    const checked = s.goal === goal
    return (
      <button
        type="button"
        data-testid={goal}
        aria-pressed={checked}
        disabled={busy}
        className={'option' + (checked ? ' chosen' : '')}
        onClick={() => send({ type: 'goal', goal })}
      >
        {goal === 'REFUND' ? <HandCoins size={22} /> : <Repeat2 size={21} />}
        <span>
          <b>{goalName(goal, ko, o.issue)}</b>
          <small>
            {goal === 'REFUND'
              ? money(o.target)
              : o.issue === 'size'
                ? t('Size', '크기') + ' · ' + orderText(o, 'expected', ko)
                : t('What you ordered', '주문한 상품')}
          </small>
        </span>
        <i>{checked ? <Check size={13} strokeWidth={3} /> : null}</i>
      </button>
    )
  }
  return (
    <>
      <h2>{t('How should we fix it?', '어떻게 해결할까요?')}</h2>
      <div className="option-group" role="group" aria-label={t('Preferred outcome', '원하는 결과')}>
        {radio('REFUND')}
        {radio('EXCHANGE')}
      </div>
      <div className="privacy-block">
        <div className="row spread">
          <h3>
            <ShieldCheck size={19} />
            {t('One-time access', '이번 한 번만 허용')}
          </h3>
          <button className="inline" data-testid="privacy" onClick={() => show('privacy')}>
            {t('See data', '전달값 보기')}
            <ChevronRight size={14} />
          </button>
        </div>
        <p>
          {s.mode === 'sample'
            ? t(
                'The helper checks the store’s return policy on this device using only these details.',
                '기기 내 도우미가 이 세 항목으로 상점의 반품 조건을 확인합니다.',
              )
            : t(
                'The local helper uses just these details to suggest questions for your seller.',
                '아래 세 항목으로 기기에서 판매자에게 물어볼 내용을 제안합니다.',
              )}
        </p>
        <div className="tokens">
          <span>{issueName(o.issue, ko)}</span>
          <span>{t('Delivered', '배송 완료')}</span>
          <span>{goalName(s.goal, ko, o.issue)}</span>
        </div>
        <div className="fineprint">
          <LockKeyhole size={15} />
          <span>
            {t(
              'Your name, order ID and payment details stay out.',
              '이름, 주문번호, 결제 정보는 전달되지 않습니다.',
            )}
          </span>
        </div>
      </div>
      {s.notice && (
        <p role="alert" className="warning-panel">
          {t(
            'The helper could not start. You can still use the basic message.',
            '도우미 실행에 실패했습니다. 기본 문안으로 요청서를 작성할 수 있습니다.',
          )}
        </p>
      )}
      <div className="choices">
        <Action id="allow" disabled={busy} arrow={!busy} onClick={() => send({ type: 'assist' })}>
          {busy ? (
            <>
              <LoaderCircle className="spinner" size={18} />
              {t('Preparing…', '준비 중…')}
            </>
          ) : (
            t('Allow once & draft', '한 번 허용하고 작성')
          )}
        </Action>
        <Action id="skip" tone="outline" arrow={false} onClick={() => send({ type: 'plain' })}>
          {busy
            ? t('Stop & use basic', '중지하고 기본 문안 사용')
            : t('Use basic message', '기본 문안 사용')}
        </Action>
      </div>
      <p className="undertext">
        {t(
          'You’ll review the message before anything happens.',
          '요청하기 전에 내용을 직접 확인합니다.',
        )}
      </p>
    </>
  )
}

function Quotes({ s, send, t }: Pick<PanelProps, 's' | 'send' | 't'>) {
  const { issue, clauses: found = [] } = s.order!
  const clauses = relevant(found, s.goal, issue)
  if (!clauses.length) return null
  const scope = (c: Clause) =>
    c.scope === 'seller-error'
      ? applies(c, issue)
        ? c.source
          ? t('Found by AI · read before adding', 'AI가 찾음 · 읽어 보고 추가하세요')
          : t('Seller’s mistake', '판매자 실수')
        : t('Different problem or limit', '다른 문제·제한 조건')
      : c.scope === 'change-of-mind'
        ? t('Change of mind', '단순 변심')
        : t('General term', '일반 조건')
  const option = (c: Clause) => (
    <label key={c.id} data-scope={c.scope}>
      <input
        type="checkbox"
        data-testid={'quote-' + c.id}
        checked={s.quotes.includes(c.id)}
        onChange={() => send({ type: 'quote', id: c.id })}
      />
      <span>
        <b>{scope(c)}</b>
        <span lang={c.source ? undefined : 'en'}>{c.text}</span>
      </span>
    </label>
  )
  const covers = clauses.filter((c) => applies(c, issue))
  const others = clauses.filter((c) => !applies(c, issue))
  return (
    <fieldset className="quotes" data-testid="quotes">
      <legend>{t('From the policy you pasted', '붙여넣은 약관에서 찾은 문장')}</legend>
      {covers.length ? (
        covers.map(option)
      ) : (
        <p>
          {t(
            'Nothing here clearly covers this problem, so the message asks the seller.',
            '이 문제에 명확히 해당하는 문장이 없어 판매자에게 묻는 문안을 만들었습니다.',
          )}
        </p>
      )}
      {others.length > 0 && (
        <details>
          <summary>
            {t('Left out of your message', '문안에서 제외한 문장')} ({others.length})
          </summary>
          <div className="left-out">{others.map(option)}</div>
        </details>
      )}
      <p>
        {t(
          'Checked sentences are quoted word for word. Compare them with the seller’s page before you send.',
          '선택한 문장을 원문 그대로 인용합니다. 보내기 전에 판매자 페이지와 대조하세요.',
        )}
      </p>
    </fieldset>
  )
}

export function Draft({ s, send, t, ko, show }: PanelProps) {
  const o = s.order!
  const follow = s.phase === 'followup'
  const refund = s.goal === 'REFUND'
  const isSample = s.mode === 'sample'
  const receipt = reconcile(o, s.credits)
  const text = letter(
    o,
    s.goal,
    ko,
    s.guided,
    follow ? { gap: receipt.gap, received: s.replacement } : undefined,
    s.quotes,
  )
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState(false)
  const txt = useRef<HTMLDivElement>(null)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setError(false)
    } catch {
      const range = document.createRange()
      if (txt.current) {
        range.selectNodeContents(txt.current)
        window.getSelection()?.removeAllRanges()
        window.getSelection()?.addRange(range)
      }
      setError(true)
    }
  }
  return (
    <>
      <button className="inline back" data-testid="discard" onClick={() => send({ type: 'back' })}>
        <ArrowLeft size={16} />
        {t('Discard draft', '초안 버리기')}
      </button>
      <h2>
        {follow
          ? refund
            ? t(
                'Ask for the missing ' + money(receipt.gap),
                '차액 ' + money(receipt.gap) + ' 요청하기',
              )
            : t('Report the replacement', '교환품 다시 문의하기')
          : t('Review your request', '요청 내용을 확인하세요')}
      </h2>
      <div className="message">
        <div className="line">
          <span>{t('To', '받는 곳')}</span>
          <b>{o.seller || t('Your seller', '해당 판매자')}</b>
        </div>
        <div className="prose" data-testid="letter" ref={txt}>
          {text}
        </div>
        {s.guided && isSample && (
          <button className="inline citations" data-testid="sources" onClick={() => show('policy')}>
            <ShieldCheck size={16} />
            {follow
              ? refund
                ? t('Shipping covered by clause C', '배송비 근거 C조')
                : t('Exchange terms in clause E', '교환 근거 E조')
              : refund
                ? t('See return terms B, C and D', '반품 근거 B·C·D조 보기')
                : t('See exchange terms B and E', '교환 근거 B·E조 보기')}
            <ChevronRight size={14} />
          </button>
        )}
      </div>
      {!isSample && !follow && <Quotes s={s} send={send} t={t} />}
      <Safe>
        {follow
          ? t(
              'This follow-up uses only the evidence you just checked.',
              '방금 확인한 결과를 이용해 기기에서 작성했습니다.',
            )
          : s.guided
            ? t(
                'Three details used once. The helper has closed. Order details were added here on your device.',
                '세 항목을 한 번 사용한 뒤 도우미가 종료됐습니다. 주문 정보는 기기에서 문안에 넣었습니다.',
              )
            : s.lastAssist
              ? t(
                  'Basic message. You previously allowed a three-field check. This draft made no new request.',
                  '앞서 세 항목의 사용을 허용했습니다. 이 기본 문안은 추가 요청 없이 작성했습니다.',
                )
              : t(
                  'Basic template. Nothing was shared with the helper.',
                  '기본 문안입니다. 도우미에게 전달한 정보가 없습니다.',
                )}
      </Safe>
      {isSample ? (
        <>
          <Action id="submit" onClick={() => send({ type: 'submit', generation: s.generation })}>
            {t('Send to demo seller', '예시 판매자에게 요청')}
          </Action>
          <p className="undertext">
            {t(
              'Simulation only. No real message or transaction.',
              '예시입니다. 실제 발송이나 거래는 없습니다.',
            )}
          </p>
        </>
      ) : (
        <>
          <p className="sub">
            {t(
              'Send this yourself through the seller’s official support channel. Switching orders or reloading clears your entries.',
              '판매자의 공식 고객센터에 직접 전달하세요. 주문을 전환하거나 새로고침하면 기록이 지워집니다.',
            )}
          </p>
          <div className="choices">
            <Action id="copy" arrow={false} onClick={copy}>
              {copied ? <Check size={17} /> : <Copy size={17} />}
              {copied ? t('Copied', '복사됨') : t('Copy message', '문안 복사')}
            </Action>
            <Action
              id="submit"
              tone="outline"
              onClick={() => send({ type: 'submit', generation: s.generation })}
            >
              {t('Check result', '결과 확인')}
            </Action>
          </div>
          {error && (
            <p role="status">
              {t('Select and copy the text above manually.', '위 문안을 선택해 직접 복사하세요.')}
            </p>
          )}
        </>
      )}
    </>
  )
}
