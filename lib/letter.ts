import { type Order, type Goal, money, orderText, missingShipping } from './order'
import { relevant } from './clauses'
import { exampleEligible } from './eligibility'
import rules from './policy-evaluation.json'

export function letter(
  order: Order,
  goal: Goal,
  ko: boolean,
  guided: boolean,
  follow?: { gap: number; received: string },
  quotes: readonly string[] = [],
) {
  const cited = relevant(order.clauses ?? [], goal).filter((c) => quotes.includes(c.id))
  const item = orderText(order, 'item', ko)
  const expected = orderText(order, 'expected', ko)
  const received = orderText(order, 'received', ko)
  const id = order.ref ? (ko ? ' (주문 ' + order.ref + ')' : ' (order ' + order.ref + ')') : ''
  const t = (a: string, b: string) => (ko ? b : a)
  if (follow) {
    if (goal === 'REFUND') {
      const missing = money(follow.gap)
      const paid = money(order.target - follow.gap)
      const same = missingShipping(order, follow.gap)
      const basis = same && cited.find((c) => c.topics.includes('shipping'))
      const reason = {
        en:
          (same ? ' That is exactly what I paid for original shipping.' : '') +
          (basis ? ' Your return policy says: “' + basis.text + '”' : ''),
        ko:
          (same ? ' 이 금액은 제가 결제한 기존 배송비와 같습니다.' : '') +
          (basis ? ' 판매자 반품 약관에는 다음 내용이 있습니다. “' + basis.text + '”' : ''),
      }
      return t(
        'Hello, I’m following up on the refund for ' +
          item +
          id +
          '. I expected ' +
          money(order.target) +
          ' and have received ' +
          paid +
          '.\n\nPlease check the remaining ' +
          missing +
          (exampleEligible(order) ? ' for the original shipping charge' : '') +
          ' and confirm when it will be credited.' +
          reason.en +
          ' Thank you.',
        '안녕하세요. ' +
          item +
          id +
          ' 환불 건으로 연락드립니다. 예상 환불액은 ' +
          money(order.target) +
          '이고 현재 ' +
          paid +
          ' 입금을 확인했습니다.\n\n남은 ' +
          missing +
          (exampleEligible(order) ? '의 기존 배송비' : '') +
          ' 처리 여부와 입금 예정일을 확인해 주세요.' +
          reason.ko +
          ' 감사합니다.',
      )
    }
    return t(
      'Hello, the replacement for ' +
        item +
        id +
        ' was marked “' +
        follow.received +
        '”. I ordered “' +
        expected +
        '”. Please confirm you can send the correct size before arranging another exchange.',
      '안녕하세요. ' +
        item +
        id +
        ' 교환품의 크기 표시는 ‘' +
        (order.mode === 'sample' ? received : follow.received) +
        '’입니다. 주문한 크기는 ‘' +
        expected +
        '’입니다. 다시 교환하기 전에 주문한 크기로 발송할 수 있는지 확인해 주세요.',
    )
  }
  const intro = t(
    'Hello, I ordered ' + item + id + ' in “' + expected + '” but received “' + received + '”.',
    '안녕하세요. ' +
      item +
      id +
      ' 상품을 ‘' +
      expected +
      '’ 크기로 주문했는데 ‘' +
      received +
      '’ 크기를 받았습니다.',
  )
  const total = money(order.target)
  const basic =
    goal === 'REFUND'
      ? t(
          'I’d like to request a refund of ' +
            total +
            '. Please let me know how to return the item. Thank you.',
          '환불 희망 금액은 ' + total + '입니다. 반품 방법을 알려 주세요. 감사합니다.',
        )
      : t(
          'Could I exchange it for the size I ordered? Please send the next steps. Thank you.',
          '주문한 크기로 교환할 수 있을까요? 절차를 안내해 주세요. 감사합니다.',
        )
  const specific =
    goal === 'REFUND'
      ? exampleEligible(order)
        ? t(
            'Please send a prepaid return label and confirm a full refund of ' +
              total +
              ', including the original standard shipping. Will it be issued within ' +
              rules.result.issueBusinessDays +
              ' business days of acceptance?',
            '선불 반품 라벨과 기존 일반 배송비를 포함한 전액 ' +
              total +
              ' 환불을 요청합니다. 반품 승인 후 ' +
              rules.result.issueBusinessDays +
              '영업일 안에 환불이 처리되는지 확인해 주세요.',
          )
        : t(
            'Could you provide a prepaid return label? Please confirm whether a refund of ' +
              total +
              ' is available, whether shipping is covered and when I should expect the credit.',
            '선불 반품 라벨을 제공할 수 있을까요? ' +
              total +
              ' 환불 가능 여부와 배송비 부담, 환불 예정일을 알려 주세요.',
          )
      : !exampleEligible(order)
        ? t(
            'Is the original size in stock? Is there a fee for an exchange, and who covers return shipping? Please confirm the terms before proceeding.',
            '주문한 크기의 재고가 있나요? 교환 비용이 있는지, 반품 배송비는 누가 부담하는지 먼저 알려 주세요.',
          )
        : t(
            'Is the original size available for an exchange at no extra cost? Please confirm stock and send a prepaid return label. Please ask before applying any charge.',
            '추가 비용 없이 주문한 크기로 교환할 수 있는지 재고를 확인하고 선불 반품 라벨을 보내 주세요. 비용이 발생한다면 먼저 제 동의를 받아 주세요.',
          )
  const applied =
    goal === 'REFUND'
      ? t(
          'Please apply these terms to my order, tell me how to return the item and confirm the ' +
            total +
            ' refund and its date. Thank you.',
          '이 조건에 따라 제 주문의 반품 방법을 안내하고 ' +
            total +
            ' 환불 여부와 예정일을 확인해 주세요. 감사합니다.',
        )
      : t(
          'Please apply these terms to my order and confirm that my size is in stock before I return the item. Thank you.',
          '이 조건에 따라 교환 절차를 안내하고 반품 전에 주문한 크기의 재고를 확인해 주세요. 감사합니다.',
        )
  const terms = cited.length
    ? t('Your return policy says:', '판매자 반품 약관에는 다음 내용이 있습니다.') +
      '\n' +
      cited.map((c) => '“' + c.text + '”').join('\n') +
      '\n\n'
    : ''
  return intro + '\n\n' + terms + (cited.length ? applied : guided ? specific : basic)
}
