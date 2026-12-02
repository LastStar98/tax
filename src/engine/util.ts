export const uid = (p = '') => p + Math.random().toString(36).slice(2, 10)

/** 거래처명 비교용: (주)·주식회사·공백·특수문자 제거 */
export function normName(s: string | undefined | null): string {
  return String(s ?? '')
    .replace(/\(주\)|㈜|주식회사|\(유\)|유한회사|\(사\)|\(재\)/g, '')
    .replace(/[\s\-_.,()[\]·]/g, '')
    .toLowerCase()
}

export const normBizNo = (s: unknown) => String(s ?? '').replace(/\D/g, '')

export function parseAmount(v: unknown): number {
  if (v == null || v === '') return 0
  if (typeof v === 'number') return Math.round(v)
  const s = String(v).replace(/[,\s원₩]/g, '')
  const neg = /^\(.*\)$/.test(s) || s.startsWith('-') || s.startsWith('−')
  const n = Number(s.replace(/[()\-−]/g, ''))
  return Number.isFinite(n) ? Math.round(neg ? -n : n) : 0
}

/** 엑셀 날짜 일련번호, 2026-11-03, 2026.11.03, 20261103, 2026/11/03 14:22 등 → YYYY-MM-DD */
export function parseDate(v: unknown): string {
  if (v == null || v === '') return ''
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = new Date(Math.round((v - 25569) * 86400 * 1000))
    return d.toISOString().slice(0, 10)
  }
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  const s = String(v).trim()
  let m = s.match(/(\d{4})[-./년\s]+(\d{1,2})[-./월\s]+(\d{1,2})/)
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  m = s.match(/^(\d{4})(\d{2})(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  return ''
}

export const fmtWon = (n: number) => (n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('ko-KR')

export const daysBetween = (a: string, b: string) =>
  Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000)

/** "a|b|c" 중 하나라도 포함 */
export function includesAny(hay: string, pattern: string | undefined): boolean {
  if (!pattern) return true
  const h = hay.toLowerCase()
  return pattern.split('|').some((p) => p && h.includes(p.toLowerCase()))
}

export function periodOf(date: string, period: 'monthly' | 'quarterly' | 'semiannual'): string {
  const [y, m] = date.split('-').map(Number)
  if (period === 'monthly') return `${y}-${String(m).padStart(2, '0')}`
  if (period === 'quarterly') return `${y}-Q${Math.ceil(m / 3)}`
  return `${y}-H${m <= 6 ? 1 : 2}`
}

export function periodLabel(p: string): string {
  const q = p.match(/^(\d{4})-Q(\d)$/)
  if (q) return `${q[1]}년 ${q[2]}분기`
  const h = p.match(/^(\d{4})-H(\d)$/)
  if (h) return `${h[1]}년 ${h[2] === '1' ? '상' : '하'}반기`
  const m = p.match(/^(\d{4})-(\d{2})$/)
  if (m) return `${m[1]}년 ${Number(m[2])}월`
  return p
}

export function recentPeriods(period: 'monthly' | 'quarterly' | 'semiannual', n: number, from = new Date()): string[] {
  const out: string[] = []
  const d = new Date(from.getFullYear(), from.getMonth(), 1)
  const step = period === 'monthly' ? 1 : period === 'quarterly' ? 3 : 6
  while (out.length < n) {
    const p = periodOf(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`, period)
    if (!out.includes(p)) out.push(p)
    d.setMonth(d.getMonth() - step)
  }
  return out
}
