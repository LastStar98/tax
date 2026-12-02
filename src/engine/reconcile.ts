import type { Txn } from '../domain/types'
import { CARD_COMPANIES } from '../domain/accounts'
import { daysBetween, normName } from './util'

export interface ReconcileStats { cardPayments: number; invoicePayments: number; duplicates: number }

const cardCompanyIn = (s: string) =>
  CARD_COMPANIES.find((c) => s.replace(/\s/g, '').toUpperCase().includes(c.toUpperCase()))

/**
 * ③ 대조. 원본을 바꾸지 않고 match/excluded 를 붙인 새 배열을 돌려준다.
 *  - 통장 출금이 카드사 이름 → 카드대금 결제 (비용 아님, 미지급금 상계)
 *  - 통장 입출금 금액·거래처가 세금계산서와 맞음 → 대금 결제 (외상매출금/외상매입금 상계)
 *  - 홈택스 카드 매입 ↔ 카드사 이용내역 같은 날·같은 금액 → 중복 (카드사 쪽 제외)
 */
export function reconcile(input: Txn[]): { txns: Txn[]; stats: ReconcileStats } {
  const txns: Txn[] = input.map((t) => ({ ...t, match: undefined, excluded: false }))
  const stats: ReconcileStats = { cardPayments: 0, invoicePayments: 0, duplicates: 0 }
  const bank = txns.filter((t) => t.source === 'bank')
  const invoices = txns.filter((t) => t.source === 'invoice_purchase' || t.source === 'invoice_sales')
  const usedInvoice = new Set<string>()

  for (const b of bank) {
    const text = `${b.counterparty} ${b.memo}`
    const cc = b.direction === 'out' ? cardCompanyIn(text) : undefined
    if (cc) {
      b.match = { kind: 'card_payment', withIds: [], note: `${cc} 카드대금 결제` }
      b.cardCompany = cc
      stats.cardPayments++
      continue
    }
    const want = b.direction === 'out' ? 'invoice_purchase' : 'invoice_sales'
    const cand = invoices
      .filter((iv) => iv.source === want && !usedInvoice.has(iv.id) && iv.total === b.total)
      .map((iv) => {
        const d = daysBetween(iv.date, b.date)
        const nameHit = normName(text).includes(normName(iv.counterparty).slice(0, 4)) && normName(iv.counterparty).length >= 2
        return { iv, d, nameHit }
      })
      .filter((c) => c.d >= -5 && c.d <= 90)
      .sort((a, b2) => Number(b2.nameHit) - Number(a.nameHit) || Math.abs(a.d) - Math.abs(b2.d))
    if (cand[0] && (cand[0].nameHit || cand.length === 1)) {
      const iv = cand[0].iv
      usedInvoice.add(iv.id)
      b.match = { kind: 'invoice_payment', withIds: [iv.id], note: `${iv.date} ${iv.counterparty} 세금계산서 ${b.direction === 'out' ? '대금 지급' : '대금 회수'}${cand[0].nameHit ? '' : ' (금액만 일치 · 확인 필요)'}` }
      iv.match = { kind: 'invoice_payment', withIds: [b.id], note: `${b.date} 통장 ${b.direction === 'out' ? '출금' : '입금'}으로 결제됨` }
      stats.invoicePayments++
    }
  }

  // 카드 중복: 홈택스 카드(가맹점사업자번호 있음) 우선, 카드사 내역 쪽을 제외
  const cards = txns.filter((t) => t.source === 'card')
  const seen = new Map<string, Txn>()
  for (const c of cards) {
    const key = `${c.date}|${c.total}|${normName(c.counterparty).slice(0, 4)}`
    const prev = seen.get(key)
    if (prev && prev.fileId !== c.fileId) {
      const [keep, drop] = prev.bizNo || !c.bizNo ? [prev, c] : [c, prev]
      drop.excluded = true
      drop.match = { kind: 'duplicate', withIds: [keep.id], note: '다른 파일의 같은 카드 거래와 중복' }
      if (!keep.cardCompany && drop.cardCompany) keep.cardCompany = drop.cardCompany
      seen.set(key, keep)
      stats.duplicates++
    } else if (!prev) seen.set(key, c)
  }
  return { txns, stats }
}
