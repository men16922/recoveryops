'use client'

import { useEffect, useRef, useReducer, useState, type Dispatch } from 'react'
import {
  ChevronDown,
  CircleHelp,
  Languages,
  LockKeyhole,
  PackageOpen,
  ReceiptText,
  RotateCcw,
  ShieldCheck,
  Store,
  FileCheck2,
  PencilLine,
  ChevronRight,
} from 'lucide-react'
import { initial, transition, type Case, type Event } from '../lib/machine'
import {
  money,
  checkSize,
  orderText,
  blank,
  type LocalFields,
  reconcile,
  goalName,
} from '../lib/order'
import { runAdvisor } from '../lib/assistant'
import { exampleEligible } from '../lib/eligibility'
import productPhoto from '../public/stress-balls.webp'
import { Entry } from './entry'
import { Review, Draft, type PanelProps } from './request'
import { Verify } from './verify'
import { Details, type Info } from './details'
import { Progress, type Translate } from './parts'

function OrderCard({ s, t, ko, show, send }: PanelProps) {
  const o = s.order!
  const demo = s.mode === 'sample'
  const product = orderText(o, 'item', ko)
  const expected = orderText(o, 'expected', ko),
    received = orderText(o, 'received', ko)
  const mismatch = checkSize(o.expected, o.received) === 'mismatch'
  const actual =
    demo && s.phase === 'review' ? (
      <label className="size-picker">
        <i />
        {t('Received', '수령')}
        <b>{received}</b>
        <ChevronDown size={14} />
        <select
          data-testid="sample-size"
          aria-label={t('Size received', '받은 규격')}
          value={o.received}
          onChange={(e) => send({ type: 'sample-size', size: e.target.value })}
        >
          <option value="Small">{t('Small', '소형')}</option>
          <option value="Large">{t('Large', '대형')}</option>
          <option value="">{t('Not sure', '모름')}</option>
        </select>
      </label>
    ) : (
      <span>
        <i />
        {t('Received', '수령')}
        <b>{received}</b>
      </span>
    )
  return (
    <section
      className={'card order-card' + (demo ? '' : ' own')}
      aria-label={t('Original order', '처음 주문한 내용')}
    >
      {demo && mismatch ? (
        <div className="photo">
          <img
            alt={t(
              'Large orange stress ball on the left and a much smaller one on the right.',
              '왼쪽에 큰 주황색 스트레스볼과 오른쪽에 훨씬 작은 스트레스볼이 있습니다.',
            )}
            src={productPhoto.src}
            width={1536}
            height={1024}
            fetchPriority="high"
          />
          <div className="labels">
            <span>
              <i />
              {t('Ordered', '주문')}
              <b>{expected}</b>
            </span>
            {actual}
          </div>
        </div>
      ) : (
        <div className="your-sizes">
          <div>
            <PackageOpen size={24} />
            <span>{t('Ordered', '주문')}</span>
            <b>{expected}</b>
          </div>
          <div>
            <PackageOpen size={24} />
            {demo ? (
              actual
            ) : (
              <>
                <span>{t('Received', '수령')}</span>
                <b>{received}</b>
              </>
            )}
          </div>
        </div>
      )}
      <div className="order-body">
        <div className="row spread order-line">
          <div className="item">
            <h2>{product}</h2>
            <p>
              <Store size={15} />
              {o.seller || t('Your seller', '해당 판매자')}
            </p>
          </div>
          <div className="price">
            {money(o.target)}
            <p>{demo ? t('Incl. shipping', '배송비 포함') : t('Expected refund', '예상 환급액')}</p>
          </div>
        </div>
        <div className="order-actions">
          <button data-testid="receipt" onClick={() => show('receipt')}>
            <ReceiptText size={17} />
            {t('Order details', '주문 상세')}
            <ChevronRight size={14} />
          </button>
          {demo && !mismatch ? null : demo ? (
            <button data-testid="policy" onClick={() => show('policy')}>
              <FileCheck2 size={17} />
              {t('Seller policy', '반품 규정')}
              <ChevronRight size={14} />
            </button>
          ) : (
            <button data-testid="edit" onClick={() => send({ type: 'edit' })}>
              <PencilLine size={16} />
              {t('Edit order', '주문 수정')}
              <ChevronRight size={14} />
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

function headline(s: Case, t: Translate) {
  const demo = s.mode === 'sample',
    refund = s.goal === 'REFUND'
  if (demo && s.order && s.order.received !== 'Small')
    return s.order.received
      ? [
          t('The sizes match.', '두 규격이 일치해요.'),
          '',
          t('Both labels show the same size.', '선택한 규격과 받은 규격이 같습니다.'),
        ]
      : [
          t('Waiting for the size.', '받은 규격을 확인 중입니다.'),
          '',
          t('Choose the size you see on the product.', '상품에 적힌 크기를 선택하세요.'),
        ]
  if (s.phase === 'entry')
    return [
      t('Check your own order', '내 주문 확인하기'),
      '',
      t(
        'Wrong size, wrong item, something missing or damaged.',
        '크기 불일치, 다른 상품, 누락, 파손을 확인합니다.',
      ),
    ]
  if (s.phase === 'review' || s.phase === 'asking')
    return demo
      ? [
          t('You ordered Large.', '대형을 주문했는데'),
          t('Small arrived.', '소형이 왔어요.'),
          t(
            'Your shopping agent bought from an outside store. That store handles the return.',
            '쇼핑 에이전트가 외부 상점에서 구매한 상품입니다. 반품은 해당 판매자가 처리합니다.',
          ),
        ]
      : [
          {
            size: t('The size labels differ.', '주문한 규격과 받은 규격이 달라요.'),
            item: t('That isn’t what you ordered.', '주문한 상품이 아니에요.'),
            missing: t('Part of your order is missing.', '주문한 상품이 일부 빠졌어요.'),
            damaged: t('It didn’t arrive in good shape.', '상품 상태에 문제가 있어요.'),
          }[s.order!.issue],
          '',
          t(
            'Choose what you want to ask your seller for.',
            '판매자에게 요청할 해결 방법을 선택하세요.',
          ),
        ]
  if (s.phase === 'draft')
    return [
      t('You decide', '요청 내용은 직접'),
      t('what to send.', '결정하세요.'),
      demo
        ? t(
            'Check the facts. Only the demo seller will respond.',
            '내용을 확인하세요. 가상 판매자의 답변만 시뮬레이션합니다.',
          )
        : t(
            'Copy the message if it looks right. You control where it goes.',
            '내용을 확인한 뒤 복사해서 원하는 곳에 직접 보내세요.',
          ),
    ]
  if (s.phase === 'followup')
    return [
      t('One more request.', '다시 한 번 요청해요.'),
      '',
      refund
        ? t('Ask the seller to check the remaining balance.', '남은 금액만 판매자에게 확인하세요.')
        : t(
            'Ask the store to check the order before shipping again.',
            '다시 발송하기 전에 주문 내용을 확인해 달라고 요청하세요.',
          ),
    ]
  if (s.phase === 'done')
    return [
      t('Order resolved.', '문제가 해결됐어요.'),
      '',
      demo
        ? t(
            'The sample outcome matches your request.',
            '예시 처리 결과가 요청한 내용과 일치합니다.',
          )
        : t(
            'The result you entered matches your request.',
            '직접 확인한 처리 결과가 요청한 내용과 일치합니다.',
          ),
    ]
  if (s.phase === 'gap' || s.phase === 'recheck')
    return [
      t('Case still open.', '아직 해결되지 않았어요.'),
      '',
      refund
        ? t(
            'The posted amount doesn’t match your expected refund.',
            '입금된 금액과 예상 환급액이 다릅니다.',
          )
        : t(
            'The replacement doesn’t match the original order.',
            '다시 받은 상품도 처음 주문한 내용과 다릅니다.',
          ),
    ]
  return [
    t('Check the result.', '처리 결과를 확인하세요.'),
    '',
    refund
      ? t('Keep the order open until the money arrives.', '실제로 금액이 입금될 때까지 확인하세요.')
      : t(
          'Keep the order open until the right item arrives.',
          '주문한 상품을 받을 때까지 확인하세요.',
        ),
  ]
}

function ProgressNote({ s, t }: { s: Case; t: Translate }) {
  if (!s.order || ['entry', 'review', 'asking'].includes(s.phase)) return null
  const refund = s.goal === 'REFUND'
  const label =
    s.phase === 'done'
      ? t('Verified', '확인 완료')
      : s.phase === 'draft'
        ? t('Ready for review', '문안 검토')
        : t('Open', '확인 중')
  const amount = reconcile(s.order, s.credits).posted
  return (
    <div className="trail" data-testid="trail">
      <span>
        <i className={s.phase === 'done' ? 'complete' : ''} />
        {label}
      </span>
      <span>
        {refund
          ? money(amount) + ' / ' + money(s.order.target) + ' ' + t('credited', '입금')
          : s.phase === 'done'
            ? t('Replacement confirmed', '교환품 확인')
            : t(
                goalName('EXCHANGE', false, s.order.issue),
                goalName('EXCHANGE', true, s.order.issue),
              )}
      </span>
    </div>
  )
}

export default function Home() {
  const [s, dispatch] = useReducer(transition, undefined, () => initial())
  const [ko, setKo] = useState(false)
  const [detail, setDetail] = useState<Info | null>(null)
  const [fields, setFields] = useState<LocalFields>(blank)
  const t: Translate = (a, b) => (ko ? b : a)
  const phase = s.phase
  const demo = s.mode === 'sample'
  const review = phase === 'review' || phase === 'asking'
  const draft = phase === 'draft' || phase === 'followup'
  const index = review || phase === 'entry' ? 0 : draft ? 1 : 2
  const title = useRef<HTMLHeadingElement>(null)
  const previous = useRef('sample-review')
  const [a, b, sub] = headline(s, t)
  const send: Dispatch<Event> = (event) => {
    if (event.type === 'switch') {
      setFields(blank)
      setDetail(null)
    }
    dispatch(event)
  }
  useEffect(() => {
    document.documentElement.lang = ko ? 'ko' : 'en'
  }, [ko])
  useEffect(() => {
    const clear = () => {
      setFields(blank)
      setDetail(null)
      dispatch({ type: 'switch', mode: 'sample' })
    }
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) clear()
    }
    window.addEventListener('pagehide', clear)
    window.addEventListener('pageshow', restore)
    return () => {
      window.removeEventListener('pagehide', clear)
      window.removeEventListener('pageshow', restore)
    }
  }, [])
  useEffect(() => {
    if (phase !== 'asking') return
    let active = true
    let stop: (() => void) | undefined
    queueMicrotask(() => {
      if (active)
        stop = runAdvisor(exampleEligible(s.order!), s.goal, s.order!.issue, (ok) => {
          if (active) dispatch({ type: 'advice', generation: s.generation, ok })
        })
    })
    return () => {
      active = false
      stop?.()
    }
  }, [phase, s.goal, s.generation, s.order])
  useEffect(() => {
    const key = s.mode + '-' + phase
    if (key !== previous.current && phase !== 'asking') {
      title.current?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    }
    previous.current = key
  }, [phase, s.mode])

  const props = { s, send, t, ko, show: setDetail }
  return (
    <>
      <a className="skip-link" href="#content">
        {t('Skip to order', '주문 내용으로 이동')}
      </a>
      <header className="nav">
        <div className="wrap navbar">
          <div className="brand">
            <img src="/icon.svg" alt="" width="35" height="35" />
            RecoveryOps
          </div>
          <div className="modes" role="group" aria-label={t('Choose an order', '주문 선택')}>
            <button
              aria-pressed={demo}
              data-testid="sample"
              onClick={() => {
                if (!demo) send({ type: 'switch', mode: 'sample' })
              }}
            >
              {t('Demo order', '예시 주문')}
            </button>
            <button
              aria-pressed={!demo}
              data-testid="private"
              onClick={() => {
                if (demo) send({ type: 'switch', mode: 'private' })
              }}
            >
              {t('My order', '내 주문')}
            </button>
          </div>
          <div className="utilities">
            <button
              data-testid="help"
              onClick={() => setDetail('help')}
              aria-label={t('How it works', '이용 방법')}
            >
              <CircleHelp size={17} />
              <span>{t('How it works', '이용 방법')}</span>
            </button>
            <button data-testid="lang" lang={ko ? 'en' : 'ko'} onClick={() => setKo(!ko)}>
              <Languages size={17} />
              {ko ? 'English' : '한국어'}
            </button>
          </div>
        </div>
      </header>
      <main
        className={
          'wrap stage ' +
          (review ? 'review' : phase === 'entry' ? 'entry' : 'later') +
          (demo ? ' demo' : ' personal')
        }
        id="content"
      >
        <div className="intro">
          <div className="kicker">
            {demo ? (
              <>
                <span>{t('Sample order', '예시 주문')}</span>
                {t('Bought by a shopping agent', '쇼핑 에이전트가 구매')}
              </>
            ) : (
              <>
                <LockKeyhole size={15} />
                {t('Private order', '내 주문')}
                <i />
                {t('On this device', '이 기기에서 처리')}
              </>
            )}
          </div>
          <div className="title-row">
            <h1 ref={title} tabIndex={-1} aria-live="polite" data-testid="headline">
              {a}
              {b && (
                <>
                  {' '}
                  <em>{b}</em>
                </>
              )}
            </h1>
            <Progress index={index} t={t} />
          </div>
          <p>{sub}</p>
        </div>
        {phase === 'entry' ? (
          <Entry
            key={s.generation}
            fields={fields}
            t={t}
            onChange={setFields}
            onOrder={(order) => send({ type: 'order', order })}
          />
        ) : (
          <div className="board">
            <div className="summary">
              <OrderCard {...props} />
              <ProgressNote s={s} t={t} />
            </div>
            <section
              className="panel"
              data-testid="action"
              data-phase={phase}
              aria-label={t('Next action', '다음 단계')}
            >
              {review ? (
                <Review {...props} />
              ) : draft ? (
                <Draft key={phase + (ko ? 'ko' : 'en')} {...props} />
              ) : (
                <Verify key={phase} {...props} />
              )}
            </section>
          </div>
        )}
        <footer className="footer">
          <button data-testid="data-use" onClick={() => setDetail('privacy')}>
            <ShieldCheck size={17} />
            {t(
              'No sign-in. Order details stay on this device.',
              '로그인 없이 주문 정보는 이 기기에서만 처리합니다.',
            )}
            <ChevronRight size={14} />
          </button>
          <button data-testid="reset" onClick={() => send({ type: 'switch', mode: s.mode })}>
            <RotateCcw size={15} />
            {t('Reset', '초기화')}
          </button>
        </footer>
      </main>
      {detail && <Details kind={detail} state={s} t={t} ko={ko} close={() => setDetail(null)} />}
    </>
  )
}
