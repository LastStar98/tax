import * as XLSX from 'xlsx'
import type { Field, SourceKind, UploadedFile } from '../domain/types'
import { uid } from './util'

type Cell = string | number | null

// 열 이름 → 공통 필드. 위에 있을수록 우선.
export const FIELD_KEYWORDS: Record<Field, string[]> = {
  date: ['작성일자', '승인일자', '거래일시', '거래일자', '발급일자', '매출일자', '이용일자', '이용일', '사용일', '일자', '날짜', '거래일'],
  // '내용'은 은행마다 받는분/보낸분 이름이 들어가는 열이라 거래처 후보 맨 뒤에 둔다
  counterparty: ['가맹점명', '이용가맹점', '상호', '거래처명', '거래처', '기재내용', '받는분', '보낸분', '사용처', '쓴곳', '가맹점', '내용', '거래내용'],
  bizNo: ['가맹점사업자번호', '사업자등록번호', '등록번호', '사업자번호'],
  supply: ['공급가액', '공급가'],
  vat: ['세액', '부가세', '부가가치세'],
  total: ['합계금액', '총금액', '합계', '승인금액', '이용금액', '매출금액', '거래금액', '금액'],
  deposit: ['입금액', '맡기신금액', '입금'],
  withdraw: ['출금액', '찾으신금액', '출금'],
  memo: ['적요', '품목명', '비고', '메모', '내용', '거래내용'],
  item: ['품목명', '품목'],
  cardCompany: ['카드사'],
  approvalNo: ['승인번호'],
  merchantType: ['가맹점유형', '과세유형'],
  category: ['가맹점업종', '업종명', '업종', '업태', '종목'],
  account: ['계정과목', '계정명'],
  accountCode: ['계정코드', '코드'],
  debit: ['차변'],
  credit: ['대변'],
}

export const REQUIRED: Record<Exclude<SourceKind, 'unknown'>, Field[]> = {
  // 세액은 필수 아님: 홈택스 전자계산서(면세)에는 세액 열이 없다
  invoice_sales: ['date', 'counterparty', 'supply'],
  invoice_purchase: ['date', 'counterparty', 'supply'],
  card: ['date', 'counterparty', 'total'],
  cash_receipt: ['date', 'counterparty', 'total'],
  bank: ['date', 'deposit', 'withdraw'],
  history: ['counterparty', 'debit', 'credit'],
}

export const KIND_LABEL: Record<SourceKind, string> = {
  invoice_sales: '전자세금계산서 · 매출',
  invoice_purchase: '전자세금계산서 · 매입',
  card: '카드 매입',
  cash_receipt: '현금영수증 매입',
  bank: '통장 거래내역',
  history: '과거 전표 (학습용)',
  unknown: '알 수 없음',
}

export const FIELD_LABEL: Record<Field, string> = {
  date: '날짜', counterparty: '거래처', bizNo: '사업자번호', supply: '공급가액', vat: '세액', total: '합계',
  deposit: '입금액', withdraw: '출금액', memo: '적요·내용', item: '품목', cardCompany: '카드사', approvalNo: '승인번호',
  merchantType: '가맹점 유형', category: '업종', account: '계정과목', accountCode: '계정코드', debit: '차변', credit: '대변',
}

export const FIELDS_FOR: Record<Exclude<SourceKind, 'unknown'>, Field[]> = {
  invoice_sales: ['date', 'counterparty', 'bizNo', 'supply', 'vat', 'total', 'item', 'approvalNo', 'memo'],
  invoice_purchase: ['date', 'counterparty', 'bizNo', 'supply', 'vat', 'total', 'item', 'approvalNo', 'memo'],
  card: ['date', 'counterparty', 'bizNo', 'supply', 'vat', 'total', 'cardCompany', 'merchantType', 'category', 'approvalNo', 'memo'],
  cash_receipt: ['date', 'counterparty', 'bizNo', 'supply', 'vat', 'total', 'category', 'approvalNo', 'memo'],
  bank: ['date', 'counterparty', 'memo', 'deposit', 'withdraw'],
  history: ['date', 'counterparty', 'bizNo', 'account', 'accountCode', 'debit', 'credit', 'memo'],
}

const clean = (v: unknown) => String(v ?? '').replace(/\s+/g, '').trim()

function scoreHeaderRow(row: Cell[]): number {
  let s = 0
  const all = Object.values(FIELD_KEYWORDS).flat()
  for (const c of row) {
    const t = clean(c)
    if (!t || t.length > 20) continue
    if (all.some((k) => t === k || t.includes(k))) s++
  }
  return s
}

export async function readWorkbook(file: File): Promise<{ sheetName: string; rows: Cell[][] }> {
  const buf = await file.arrayBuffer()
  // CSV 는 한국 은행에서 EUC-KR(cp949)로 주는 경우가 많다
  const isCsv = /\.csv$/i.test(file.name)
  const wb = isCsv
    ? XLSX.read(decodeCsv(buf), { type: 'string', raw: true })
    : XLSX.read(buf, { type: 'array', cellDates: false })
  // 가장 큰 시트를 고른다
  let best = { sheetName: wb.SheetNames[0], rows: [] as Cell[][] }
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<Cell[]>(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false })
    if (rows.length > best.rows.length) best = { sheetName: name, rows }
  }
  return best
}

function decodeCsv(buf: ArrayBuffer): string {
  const utf8 = new TextDecoder('utf-8').decode(buf)
  if (!utf8.includes('�')) return utf8
  try { return new TextDecoder('euc-kr').decode(buf) } catch { return utf8 }
}

function findCol(headers: string[], field: Field, taken: Set<number>, prefer?: (h: string) => boolean): number | undefined {
  const keys = FIELD_KEYWORDS[field]
  const cands: { i: number; rank: number }[] = []
  headers.forEach((h, i) => {
    if (taken.has(i)) return
    const t = clean(h)
    keys.forEach((k, rank) => {
      if (t === k) cands.push({ i, rank })
      else if (t.includes(k)) cands.push({ i, rank: rank + 0.5 })
    })
  })
  if (!cands.length) return undefined
  cands.sort((a, b) => {
    if (prefer) {
      const pa = prefer(headers[a.i]) ? 0 : 1, pb = prefer(headers[b.i]) ? 0 : 1
      if (pa !== pb) return pa - pb
    }
    return a.rank - b.rank || a.i - b.i
  })
  return cands[0].i
}

export function autoMap(kind: SourceKind, headers: string[]): Partial<Record<Field, number>> {
  if (kind === 'unknown') return {}
  const taken = new Set<number>()
  const map: Partial<Record<Field, number>> = {}
  // 세금계산서: 매입이면 '공급자' 쪽, 매출이면 '공급받는자' 쪽 등록번호·상호.
  // 홈택스 엑셀은 '공급자사업자등록번호 … 상호 … 공급받는자사업자등록번호 … 상호' 처럼 상호 열 이름에 접두어가 없다.
  if (kind === 'invoice_purchase' || kind === 'invoice_sales') {
    const supIdx = headers.findIndex((h) => /^공급자.*등록번호/.test(clean(h)))
    const recIdx = headers.findIndex((h) => /^공급받는자.*등록번호/.test(clean(h)))
    const start = kind === 'invoice_purchase' ? supIdx : recIdx
    if (start >= 0) {
      map.bizNo = start; taken.add(start)
      const end = kind === 'invoice_purchase' && recIdx > start ? recIdx : headers.length
      const nameIdx = headers.findIndex((h, i) => i > start && i < end && clean(h).includes('상호'))
      if (nameIdx >= 0) { map.counterparty = nameIdx; taken.add(nameIdx) }
      // 반대편 등록번호·상호는 후보에서 제외
      const other = kind === 'invoice_purchase' ? recIdx : supIdx
      if (other >= 0) {
        taken.add(other)
        const oEnd = other < start ? start : headers.length
        headers.forEach((h, i) => { if (i > other && i < oEnd && clean(h).includes('상호')) taken.add(i) })
      }
    }
  }
  const party = kind === 'invoice_purchase' ? (h: string) => clean(h).startsWith('공급자') : kind === 'invoice_sales' ? (h: string) => clean(h).includes('공급받는자') : undefined
  const order: Field[] = ['debit', 'credit', 'deposit', 'withdraw', 'supply', 'vat', 'bizNo', 'approvalNo', 'cardCompany', 'merchantType', 'category', 'accountCode', 'account', 'date', 'counterparty', 'item', 'memo', 'total']
  for (const f of order) {
    if (!FIELDS_FOR[kind].includes(f) || map[f] !== undefined) continue
    const i = findCol(headers, f, taken, f === 'counterparty' || f === 'bizNo' ? party : undefined)
    if (i !== undefined) { map[f] = i; taken.add(i) }
  }
  return map
}

export function guessKind(fileName: string, titleText: string, headers: string[]): { kind: SourceKind; why: string } {
  const h = headers.map(clean).join('|')
  const ctx = (fileName + ' ' + titleText).replace(/\s+/g, '')
  const has = (...ks: string[]) => ks.every((k) => h.includes(k))
  if (has('차변', '대변') && (h.includes('계정'))) return { kind: 'history', why: '차변·대변·계정 열이 있음 → 과거 전표' }
  if ((h.includes('입금') && h.includes('출금')) || (h.includes('맡기신') && h.includes('찾으신'))) return { kind: 'bank', why: '입금·출금 열이 있음 → 통장' }
  if (ctx.includes('현금영수증')) return { kind: 'cash_receipt', why: '제목/파일명에 "현금영수증"' }
  if (h.includes('공급자') || h.includes('공급받는자') || (has('승인번호', '공급가액') && !h.includes('가맹점'))) {
    if (/매출/.test(ctx)) return { kind: 'invoice_sales', why: '세금계산서 열 + 제목/파일명에 "매출"' }
    if (/매입/.test(ctx)) return { kind: 'invoice_purchase', why: '세금계산서 열 + 제목/파일명에 "매입"' }
    return { kind: 'invoice_purchase', why: '세금계산서 열 (매입/매출 구분 불명 → 매입으로 가정, 확인 필요)' }
  }
  if (h.includes('가맹점') || h.includes('카드') || /카드/.test(ctx)) return { kind: 'card', why: '가맹점/카드 열이 있음 → 카드 매입' }
  // 고객이 직접 만든 경비 정리표: 날짜·금액·쓴 곳만 있음 → 현금 지출로 보고 일단 처리 (결과 화면에서 확인 요청)
  if (/날짜|일자|일시/.test(h) && /금액|합계/.test(h) && /쓴곳|사용처|거래처|상호|내용|적요/.test(h))
    return { kind: 'cash_receipt', why: '날짜·금액·사용처만 있는 경비 정리표 → 현금 지출로 추정 (확인 필요)' }
  return { kind: 'unknown', why: '자동 판별 실패 → 직접 선택' }
}

export async function ingestFile(file: File): Promise<UploadedFile> {
  const { rows } = await readWorkbook(file)
  // 머리글 행 찾기 (홈택스 파일은 위에 제목 행이 몇 줄 있다)
  let headerRow = 0, best = -1
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const s = scoreHeaderRow(rows[i] ?? [])
    if (s > best) { best = s; headerRow = i }
  }
  const headers = (rows[headerRow] ?? []).map((c) => String(c ?? '').trim())
  const title = rows.slice(0, headerRow).flat().filter(Boolean).join(' ')
  const { kind, why } = guessKind(file.name, title, headers)
  const body = rows.slice(headerRow + 1).filter((r) => r.some((c) => c !== null && c !== ''))
  const mapping = autoMap(kind, headers)
  const needsMapping = kind === 'unknown' || REQUIRED[kind as Exclude<SourceKind, 'unknown'>].some((f) => mapping[f] === undefined)
  return { id: uid('f_'), name: file.name, kind, detectedBy: why, headerRow, headers, mapping, rows: body, rowCount: body.length, needsMapping }
}

export function remap(f: UploadedFile, kind: SourceKind): UploadedFile {
  const mapping = autoMap(kind, f.headers)
  const needsMapping = kind === 'unknown' || REQUIRED[kind as Exclude<SourceKind, 'unknown'>].some((x) => mapping[x] === undefined)
  return { ...f, kind, mapping, needsMapping }
}

export function missingRequired(f: UploadedFile): Field[] {
  if (f.kind === 'unknown') return []
  return REQUIRED[f.kind].filter((x) => f.mapping[x] === undefined)
}
