import { CircleCheck, ClipboardCheck, EyeOff, LockKeyhole, ShieldCheck } from 'lucide-react'
import { type Translate, Dialog, Line, Safe } from './parts'
import { type Case } from '../lib/machine'
import { connection } from '../lib/assistant'
import { money, orderText, itemPrice, standardShipping } from '../lib/order'
import policy from '../lib/merchant-policy.json'
import evaluation from '../lib/policy-evaluation.json'

export type Info = 'help' | 'privacy' | 'receipt' | 'policy'
const clauseNames = [
  '오배송이나 규격 오류가 있으면 배송일부터 30일 안에 Northline Goods에 연락하세요.',
  '오배송 시 판매자가 선불 반품 라벨을 무료로 제공합니다.',
  '오배송 환불은 구매한 상품의 가격과 원래의 일반 배송비를 포함합니다.',
  '반품을 승인하고 5영업일 안에 원래 결제 수단으로 환불을 처리합니다.',
  '기존 주문 규격으로 교환하려면 재고가 있어야 합니다. 오배송 교환에는 추가 비용이 없습니다.',
]
export function Details({
  kind,
  state,
  t,
  ko,
  close,
}: {
  kind: Info
  state: Case
  t: Translate
  ko: boolean
  close: () => void
}) {
  const { order, goal } = state
  const choosing = state.phase === 'review'
  const last = state.lastAssist
  const title = {
    privacy: t('What stays private', '정보 사용 범위'),
    help: t('How RecoveryOps works', 'RecoveryOps 이용 방법'),
    receipt: t('Order details', '주문 상세'),
    policy: t('Why this return qualifies', '반품 조건과 근거'),
  }[kind]
  const result = evaluation.result
  const clauses = [
    result.contactSource,
    result.labelSource,
    result.shippingSource,
    result.issueSource,
    result.stockSource,
  ]
  return (
    <Dialog close={close} title={title} t={t}>
      {kind === 'privacy' && (
        <>
          <h3>
            <ShieldCheck />
            {t('Your order stays on this device', '주문 정보는 이 기기에서만 처리합니다')}
          </h3>
          <p>
            {t(
              'We compare the sizes and amounts in this tab. No inbox access, card details or account connection is required.',
              '이 탭에서 크기와 금액을 대조합니다. 메일함 접근 권한, 카드 정보, 계정 연결이 필요하지 않습니다.',
            )}
          </p>
          <p>
            {t(
              'If you press “Ask AI to read it too”, the policy you pasted is sent to Amazon Bedrock once. Your order is not sent, and this app does not save the text.',
              '‘AI에게도 읽어 달라고 하기’를 누르면 붙여넣은 약관만 Amazon Bedrock에 한 번 보냅니다. 주문 정보는 보내지 않으며, 이 앱은 약관을 저장하지 않습니다.',
            )}
          </p>
          {order && order.expected !== order.received && order.received && (
            <>
              <h3>
                <CircleCheck />
                {t('One local check, three fields', '기기 내 1회 확인에 쓰이는 세 항목')}
              </h3>
              <p>
                {choosing
                  ? t(
                      'If you allow guidance, a temporary worker receives these codes. It closes after one suggestion. No order data goes to a cloud model.',
                      '허용하면 임시 프로그램이 아래 코드만 한 번 받아 문안을 제안한 뒤 종료됩니다. 주문 정보는 클라우드 모델에 전달되지 않습니다.',
                    )
                  : last
                    ? t(
                        'Your last permission covered only these three codes for one local check. It cannot send messages or make purchases.',
                        '최근 허용 범위는 아래 세 항목의 기기 내 1회 확인입니다. 메시지 전송이나 구매는 허용되지 않습니다.',
                      )
                    : t(
                        'No helper permission was granted for this order. No order data went to a cloud model.',
                        '이번 주문은 도우미에게 권한을 주지 않았습니다. 클라우드 모델에 전달한 주문 정보도 없습니다.',
                      )}
              </p>
              {(choosing || last) && (
                <pre data-testid="payload">
                  {JSON.stringify(connection(choosing ? goal : last!, order.issue), null, 2)}
                </pre>
              )}
              {choosing && (
                <p>
                  {t(
                    'Choosing a basic message skips the helper entirely.',
                    '기본 문안은 도우미를 실행하지 않고 만듭니다.',
                  )}
                </p>
              )}
            </>
          )}
          <h3>
            <EyeOff />
            {t('Kept out of the helper', '도우미에 전달하지 않는 정보')}
          </h3>
          <p>
            {t(
              'Product, size labels, seller, price, order number, name, address and payment details. Your device adds the relevant facts only to the message you review.',
              '상품, 규격, 판매자, 가격, 주문번호, 이름, 주소, 결제 정보는 도우미에게 전달하지 않습니다. 검토할 문안에 필요한 사실만 이 기기에서 추가합니다.',
            )}
          </p>
          <p>
            {t(
              'The site loads from AWS Amplify. Amazon Bedrock analyzed the public example policy in advance. Personal orders never inherit the demo store’s rules. A policy you paste is searched in this tab by fixed rules, not by a model.',
              'AWS Amplify에서 화면을 제공합니다. Amazon Bedrock은 예시 판매자의 공개 정책만 미리 분석했습니다. 개인 주문에는 예시 상점 조건을 적용하지 않습니다. 붙여넣은 약관은 모델이 아니라 정해진 규칙으로 이 탭에서만 검색합니다.',
            )}
          </p>
          <Safe>
            {t(
              'Reset or reload to clear the current order. Copies you made outside this tab remain under your control.',
              '초기화하거나 새로고침하면 현재 주문이 지워집니다. 직접 복사한 문안은 별도로 관리해 주세요.',
            )}
          </Safe>
        </>
      )}
      {kind === 'receipt' && order && (
        <>
          <p>
            {order.mode === 'sample'
              ? t(
                  'Fictional purchase made by a shopping agent. No account is connected.',
                  '쇼핑 에이전트 구매를 가정한 예시 주문입니다. 실제 계정과 연결되지 않습니다.',
                )
              : t('Based on what you entered in this tab.', '이 탭에서 직접 입력한 내용입니다.')}
          </p>
          <div className="lines">
            <Line a={t('Seller', '판매자')} b={order.seller || t('Your seller', '직접 지정')} />
            <Line a={t('Order number', '주문번호')} b={order.ref || '—'} />
            <Line a={t('Item', '상품')} b={orderText(order, 'item', ko)} />
            <Line a={t('Ordered', '주문한 규격')} b={orderText(order, 'expected', ko)} />
            <Line a={t('Received', '받은 규격')} b={orderText(order, 'received', ko)} />
            {!!order.shipping && (
              <Line a={t('Original shipping', '기존 배송비')} b={money(order.shipping)} />
            )}
            {order.mode === 'sample' && (
              <>
                <Line
                  a={t('Time since delivery', '배송 후 경과')}
                  b={t('1 day (sample)', '1일 (예시)')}
                />
                <Line a={t('Item price', '상품 가격')} b={money(itemPrice)} />
                <Line a={t('Standard shipping', '일반 배송비')} b={money(standardShipping)} />
              </>
            )}
            <Line
              strong
              a={
                order.mode === 'sample'
                  ? t('Total paid', '결제 금액')
                  : t('Expected refund', '예상 환급액')
              }
              b={money(order.target)}
            />
          </div>
          <Safe>
            {t('These details stay in your browser.', '이 항목은 브라우저에서만 처리됩니다.')}
          </Safe>
        </>
      )}
      {kind === 'policy' && order?.mode === 'sample' && (
        <>
          <p>
            {t(
              'Northline Goods is a fictional shop. These example rules apply only to the sample order.',
              'Northline Goods는 가상 상점입니다. 아래 규칙은 예시 주문에만 적용됩니다.',
            )}
          </p>
          <h3>
            <ClipboardCheck />
            {t('Wrong item or size', '오배송 및 규격 오류')}
          </h3>
          <ol className="rules">
            {clauses.map((id, i) => (
              <li key={id}>
                <b>{id}</b>
                <span>{ko ? clauseNames[i] : policy.clauses.find((c) => c.id === id)?.text}</span>
              </li>
            ))}
          </ol>
          <details>
            <summary>{t('See the original store policy', '판매자 정책 원문 보기')}</summary>
            {policy.clauses.map((c) => (
              <p lang="en" key={c.id}>
                {c.id} · {c.text}
              </p>
            ))}
          </details>
          <div className="stamp">
            <b>Amazon Bedrock · Nova Micro</b>
            <p>
              {t(
                'Extracted five terms in advance. Each was checked against its source clause. The model received only the example policy.',
                '다섯 조건을 미리 추출해 각각의 원문 조항과 대조했습니다. 모델에는 예시 정책만 제공했습니다.',
              )}
            </p>
          </div>
        </>
      )}
      {kind === 'help' && (
        <>
          <h3>
            <CircleCheck />
            {t('1. Check one purchase', '1. 주문 한 건 대조')}
          </h3>
          <p>
            {t(
              'An Amazon Buy for Me purchase happens on an outside shop’s site. That shop handles returns. In this demo, a much smaller stress ball arrives than the one selected.',
              'Amazon Buy for Me 주문은 외부 판매자의 사이트에서 체결됩니다. 반품도 해당 판매자가 처리합니다. 예시에서는 주문한 스트레스볼보다 작은 상품이 도착했습니다.',
            )}
          </p>
          <h3>
            <LockKeyhole />
            {t('2. Control the request', '2. 요청 범위 결정')}
          </h3>
          <p>
            {t(
              'Choose a refund or exchange. Use local guidance or skip it. Read your message before simulating the seller reply. In My order, paste the seller’s return policy to quote the sentences that cover a wrong item, then copy the draft and contact your seller.',
              '환불이나 교환을 선택하고 도우미 사용 여부를 정합니다. 문안을 검토한 뒤 예시 답변을 확인하세요. 내 주문에서는 판매자의 반품 약관을 붙여넣어 오배송 관련 문장을 인용할 수 있습니다. 초안은 직접 복사해 전달합니다.',
            )}
          </p>
          <h3>
            <ClipboardCheck />
            {t('3. Check what came back', '3. 실제 결과 확인')}
          </h3>
          <p>
            {t(
              'Compare a posted refund with the amount you expected, or verify the replacement size. An acknowledgment alone keeps the case open.',
              '실제 입금액을 예상 환급액과 대조하거나 교환품 크기를 확인합니다. 접수 답변만으로는 해결됐다고 표시하지 않습니다.',
            )}
          </p>
          <p className="footnote">
            {t(
              'Independent demonstration inspired by a reported size mismatch. The store, price, policy and follow-up are fictional. No connection to Amazon or any financial account.',
              '크기가 달랐던 실제 보도에서 영감을 얻은 독립 시연입니다. 판매자, 금액, 정책, 후속 상황은 가상입니다. Amazon 계정이나 금융 계정에 연결하지 않습니다.',
            )}
          </p>
          <div className="links">
            <a
              href="https://www.aboutamazon.com/news/retail/amazon-shop-direct-external-stores"
              target="_blank"
              rel="noreferrer"
            >
              {t('How Buy for Me works', 'Buy for Me 안내')} ↗
            </a>
            <a
              href="https://techxplore.com/news/2026-01-amazon-ai-tool-blindsides-merchants.html"
              target="_blank"
              rel="noreferrer"
            >
              {t('Source story', '사례 보도')} ↗
            </a>
          </div>
        </>
      )}
    </Dialog>
  )
}
