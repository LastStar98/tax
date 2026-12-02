import type { Field, Txn, UploadedFile } from '../domain/types'
import { CARD_COMPANIES } from '../domain/accounts'
import { normBizNo, parseAmount, parseDate } from './util'

const get = (row: UploadedFile['rows'][number], f: UploadedFile, field: Field) => {
  const i = f.mapping[field]
  return i === undefined ? null : row[i]
}
const str = (v: unknown) => String(v ?? '').trim()

/** 업로드 파일 하나 → 공통 거래 목록 */
export function normalizeFile(f: UploadedFile): Txn[] {
  if (f.kind === 'history' || f.kind === 'unknown' || f.needsMapping) return []
  const source = f.kind
  const out: Txn[] = []
  f.rows.forEach((row, ri) => {
    const date = parseDate(get(row, f, 'date'))
    if (!date) return // 합계행·빈행
    let counterparty = str(get(row, f, 'counterparty'))
    const memo = [str(get(row, f, 'memo')), str(get(row, f, 'item'))].filter(Boolean).join(' · ')
    let supply = parseAmount(get(row, f, 'supply'))
    let vat = parseAmount(get(row, f, 'vat'))
    let total = parseAmount(get(row, f, 'total'))
    let direction: Txn['direction'] = 'out'

    if (source === 'bank') {
      const dep = parseAmount(get(row, f, 'deposit'))
      const wd = parseAmount(get(row, f, 'withdraw'))
      if (!dep && !wd) return
      direction = dep > 0 ? 'in' : 'out'
      total = dep > 0 ? dep : wd
      supply = total; vat = 0
      if (!counterparty) counterparty = memo
    } else {
      if (source === 'invoice_sales') direction = 'in'
      if (!total) total = supply + vat
      if (!supply && total) { supply = total - vat }
      // 카드 취소(음수)는 방향만 유지하고 금액 부호 그대로 둔다
    }
    if (!total) return

    let cardCompany = str(get(row, f, 'cardCompany')) || undefined
    if (source === 'card' && !cardCompany) cardCompany = CARD_COMPANIES.find((c) => f.name.includes(c.replace('카드', ''))) ?? undefined

    out.push({
      id: `${f.id}:${ri}`, fileId: f.id, source, date, counterparty,
      bizNo: normBizNo(get(row, f, 'bizNo')) || undefined,
      direction, total, supply, vat, memo,
      cardCompany,
      merchantType: str(get(row, f, 'merchantType')) || undefined,
      category: str(get(row, f, 'category')) || undefined,
    })
  })
  return out
}

// ───────── 과거 전표 학습 ─────────
export interface HistoryEntry { account: string; count: number }
/** key: 'b:' + 사업자번호 또는 'n:' + 정규화 거래처명 → 계정별 횟수 */
export type HistoryDict = Record<string, Record<string, number>>
