import type { Client, EntityType, FirmConfig, Industry, UploadedFile, VatType } from '../domain/types'
import { normalizeFile } from './normalize'
import { normBizNo, periodOf } from './util'

/**
 * 올린 파일만 보고 "누구의, 언제 자료인지" 알아낸다. 사람이 고객사를 만들거나 기간을 고르지 않아도 되게.
 * - 회사명·사업자번호: 세금계산서의 우리 쪽(매입이면 공급받는자, 매출이면 공급자) 칸
 * - 개인/법인·면세: 사업자번호 가운데 두 자리 (81~88 법인, 90~99 면세 개인)
 * - 업종: 회사명(치과·의원·식당…)과 과거 전표의 계정(의료수입·임대료수입…)
 * - 기간: 거래 날짜가 가장 많이 몰린 달
 */
export interface Detected {
  name: string
  bizNo: string
  industry: Industry
  entityType: EntityType
  vatType: VatType
  period: string
  why: string[]
}

const clean = (s: string) => s.replace(/\s/g, '')

function ownParty(f: UploadedFile): { bizNo: string; name: string } | undefined {
  if (f.kind !== 'invoice_purchase' && f.kind !== 'invoice_sales') return undefined
  const side = f.kind === 'invoice_purchase' ? /^공급받는자.*등록번호/ : /^공급자.*등록번호/
  const bi = f.headers.findIndex((h) => side.test(clean(h)))
  if (bi < 0) return undefined
  const ni = f.headers.findIndex((h, i) => i > bi && clean(h).includes('상호'))
  for (const row of f.rows) {
    const bizNo = normBizNo(row[bi])
    if (bizNo) return { bizNo, name: ni >= 0 ? String(row[ni] ?? '').trim() : '' }
  }
  return undefined
}

export function industryFrom(name: string, history: UploadedFile[]): { industry: Industry; why?: string } {
  if (/치과|의원|병원|한의원|메디컬|클리닉/.test(name)) return { industry: 'clinic', why: `이름에 "${name.match(/치과|의원|병원|한의원|메디컬|클리닉/)![0]}"` }
  if (/식당|음식|치킨|피자|카페|커피|베이커리|분식|주점|횟집|고깃집/.test(name)) return { industry: 'restaurant', why: '이름이 음식점' }
  if (/빌딩|타워|임대|부동산/.test(name)) return { industry: 'rental', why: '이름이 건물·임대' }
  const codes = new Set<string>()
  history.forEach((f) => { const i = f.mapping.accountCode; if (i !== undefined) f.rows.forEach((r) => codes.add(String(r[i] ?? ''))) })
  if (codes.has('406') || codes.has('407')) return { industry: 'clinic', why: '과거 전표에 의료수입' }
  if (codes.has('411') || codes.has('412')) return { industry: 'rental', why: '과거 전표에 임대료수입' }
  if (codes.has('404') || codes.has('153')) return { industry: 'manufacturing', why: '과거 전표에 제품매출·원재료' }
  return { industry: 'general' }
}

export function detectClient(files: UploadedFile[], cfg: FirmConfig): Detected {
  const why: string[] = []
  const own = files.map(ownParty).find(Boolean)
  const name = own?.name || ''
  const bizNo = own?.bizNo || ''
  if (own) why.push(`세금계산서의 우리 쪽 상호·사업자번호`)
  const mid = Number(bizNo.slice(3, 5))
  const corp = bizNo.length === 10 && mid >= 81 && mid <= 88
  const exemptNo = bizNo.length === 10 && mid >= 90
  const { industry, why: iw } = industryFrom(name, files.filter((f) => f.kind === 'history'))
  if (iw) why.push(`업종: ${iw}`)
  const vatType: VatType = exemptNo || industry === 'clinic' ? 'exempt' : 'general'
  if (bizNo) why.push(corp ? '사업자번호 가운데 두 자리 → 법인' : exemptNo ? '사업자번호 가운데 두 자리 → 면세 개인사업자' : '사업자번호 → 개인사업자')

  // 기간: 거래가 가장 많이 몰린 달
  const count = new Map<string, number>()
  files.filter((f) => f.kind !== 'history' && !f.needsMapping).flatMap(normalizeFile).forEach((t) => {
    const p = periodOf(t.date, cfg.period); count.set(p, (count.get(p) ?? 0) + 1)
  })
  const period = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? periodOf(new Date().toISOString().slice(0, 10), cfg.period)
  return { name, bizNo, industry, entityType: corp ? 'corporation' : 'individual_double', vatType, period, why }
}

export function findClient(clients: Client[], d: Pick<Detected, 'bizNo' | 'name'>): Client | undefined {
  return (d.bizNo && clients.find((c) => normBizNo(c.bizNo) === d.bizNo)) || (d.name ? clients.find((c) => c.name === d.name) : undefined)
}
