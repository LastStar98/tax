import type { FirmConfig, JournalEntry, JournalLine, Txn } from '../domain/types'

const L = (side: JournalLine['side'], account: string, amount: number, counterparty?: string, bizNo?: string): JournalLine =>
  ({ side, account, amount, counterparty, bizNo })

/** ⑤ 분류된 거래 → 전표. 계정이 비었거나 제외된 거래는 건너뛴다. */
export function buildJournal(txns: Txn[], cfg: FirmConfig): { entries: JournalEntry[]; skipped: Txn[] } {
  const entries: JournalEntry[] = []
  const skipped: Txn[] = []
  for (const t of txns) {
    if (t.excluded) continue
    const acc = t.cls?.account
    if (!acc) { skipped.push(t); continue }
    const cp = t.counterparty, biz = t.bizNo
    const ded = !!t.cls?.vatDeductible
    // 불공제면 세액을 비용에 얹는다
    const cost = ded ? t.supply : t.supply + t.vat
    const vatLine = ded && t.vat ? [L('debit', '135', t.vat, cp, biz)] : []
    const memo = [cp, t.memo].filter(Boolean).join(' / ').slice(0, 60)
    const base = { id: `j_${t.id}`, date: t.date, txnIds: [t.id], memo }

    switch (t.source) {
      case 'invoice_purchase':
        entries.push({ ...base, kind: 'purchase', evidence: t.vat ? '세금계산서' : '계산서', lines: [L('debit', acc, cost, cp, biz), ...vatLine, L('credit', '251', t.total, cp, biz)] })
        break
      case 'invoice_sales':
        entries.push({ ...base, kind: 'sales', evidence: t.vat ? '세금계산서' : '계산서', lines: [L('debit', '108', t.total, cp, biz), L('credit', acc, t.supply, cp, biz), ...(t.vat ? [L('credit', '255', t.vat, cp, biz)] : [])] })
        break
      case 'card': {
        const payee = cfg.style.cardSettlement === 'payable_by_card' ? (t.cardCompany ?? '카드사') : undefined
        entries.push({ ...base, kind: t.vat && ded ? 'purchase' : 'general', evidence: '카드', lines: [L('debit', acc, cost, cp, biz), ...vatLine, L('credit', '253', t.total, payee)] })
        break
      }
      case 'cash_receipt':
        entries.push({ ...base, kind: t.vat && ded ? 'purchase' : 'general', evidence: '현금영수증', lines: [L('debit', acc, cost, cp, biz), ...vatLine, L('credit', '101', t.total)] })
        break
      case 'bank': {
        const other = acc === '253' && cfg.style.cardSettlement === 'payable_by_card' ? (t.cardCompany ?? cp) : cp
        const lines = t.direction === 'out'
          ? [L('debit', acc, t.total, other), L('credit', '103', t.total)]
          : [L('debit', '103', t.total), L('credit', acc, t.total, other)]
        entries.push({ ...base, kind: 'general', evidence: '없음', lines })
        break
      }
    }
  }
  entries.sort((a, b) => a.date.localeCompare(b.date))
  return { entries, skipped }
}

export function totals(entries: JournalEntry[]) {
  let debit = 0, credit = 0
  for (const e of entries) for (const l of e.lines) l.side === 'debit' ? (debit += l.amount) : (credit += l.amount)
  return { debit, credit, balanced: debit === credit }
}

export const entryBalanced = (e: JournalEntry) =>
  e.lines.reduce((s, l) => s + (l.side === 'debit' ? l.amount : -l.amount), 0) === 0
