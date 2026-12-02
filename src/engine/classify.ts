import type { Classification, Client, FirmConfig, Rule, Txn } from '../domain/types'
import { accountName, getAccount } from '../domain/accounts'
import { COMMON_RULES, ENTERTAIN_MEMO, INDUSTRY_RULES, MEAL_CATEGORIES, MEAL_KEYWORDS, WELFARE_MEMO } from './builtinRules'
import { lookupHistory } from './history'
import type { HistoryDict } from './normalize'
import { includesAny, normBizNo } from './util'

export interface ClassifyContext {
  cfg: FirmConfig
  client: Client
  /** 사용자가 만든 규칙 (고객별 + 사무소) */
  userRules: Rule[]
  history?: HistoryDict
}

export const LAYER_LABEL: Record<Classification['layer'], string> = {
  client: '고객별 규칙', history: '과거 전표', firm: '사무소 규칙', industry: '업종팩', common: '공통 규칙', ai: 'AI 제안', manual: '직접 지정', none: '근거 없음',
}

export function ruleMatches(r: Rule, t: Txn): boolean {
  const m = r.match
  if (m.sources && !m.sources.includes(t.source)) return false
  if (m.direction && m.direction !== t.direction) return false
  if (m.minAmount !== undefined && Math.abs(t.total) < m.minAmount) return false
  if (m.maxAmount !== undefined && Math.abs(t.total) > m.maxAmount) return false
  if (m.bizNo && normBizNo(m.bizNo) !== t.bizNo) return false
  if (m.counterparty && !includesAny(t.counterparty, m.counterparty)) return false
  if (m.memo && !includesAny(`${t.memo} ${t.counterparty}`, m.memo)) return false
  if (m.category && !includesAny(t.category ?? '', m.category)) return false
  return !!(m.counterparty || m.memo || m.category || m.bizNo || m.sources)
}

type Cand = { account: string; confidence: number; layer: Classification['layer']; reason: string }

function revenueAccount(ctx: ClassifyContext): string {
  switch (ctx.client.industry) {
    case 'manufacturing': return '404'
    case 'rental': return '411'
    case 'franchise_hq': return '408'
    case 'clinic': return '407'
    default: return '401'
  }
}
function purchaseDefault(ctx: ClassifyContext): string {
  switch (ctx.client.industry) {
    case 'restaurant': case 'manufacturing': return '153'
    case 'clinic': return ctx.cfg.style.accountGranularity === 'detailed' ? '839' : '830'
    case 'general': case 'franchise_store': return '146'
    default: return '830'
  }
}

/** 한 거래의 후보들을 계층 순서대로 모은다 (앞쪽이 우선) */
function candidates(t: Txn, ctx: ClassifyContext): Cand[] {
  const out: Cand[] = []
  const { cfg, client } = ctx

  // 0) 대조 결과로 이미 정해진 것
  if (t.match?.kind === 'card_payment') return [{ account: '253', confidence: 1, layer: 'common', reason: `대조: ${t.match.note} → 미지급금 상계` }]
  if (t.match?.kind === 'invoice_payment' && t.source === 'bank') {
    const acc = t.direction === 'out' ? '251' : '108'
    const sure = !t.match.note.includes('확인 필요')
    return [{ account: acc, confidence: sure ? 0.99 : 0.8, layer: 'common', reason: `대조: ${t.match.note}` }]
  }

  // 1) 고객별 규칙
  for (const r of ctx.userRules) if (r.layer === 'client' && r.clientId === client.id && ruleMatches(r, t))
    out.push({ account: r.account, confidence: r.confidence, layer: 'client', reason: `고객별 규칙: ${r.label}` })

  // 2) 과거 전표 (사무소 스타일 그 자체)
  // 돈이 나가는데 수익 계정, 들어오는데 비용 계정이면 과거 전표라도 쓰지 않는다
  const fitsDirection = (acc: string) => { const g = getAccount(acc)?.group; return t.direction === 'out' ? g !== '수익' : g !== '비용' }
  const h = lookupHistory(ctx.history, t.counterparty, t.bizNo, fitsDirection)
  if (h) {
    const conf = Math.min(0.98, (0.55 + 0.43 * h.share) * (h.count >= 3 ? 1 : 0.92))
    out.push({ account: h.top, confidence: conf, layer: 'history', reason: `과거 전표: 이 거래처 ${h.total}건 중 ${h.count}건이 ${accountName(h.top)}` })
    for (const [acc, n] of h.entries.slice(1, 3))
      out.push({ account: acc, confidence: Math.min(0.9, 0.4 * n / h.total + 0.3), layer: 'history', reason: `과거 전표: ${h.total}건 중 ${n}건` })
  }

  // 3) 사무소 규칙
  for (const r of ctx.userRules) if (r.layer === 'firm' && ruleMatches(r, t))
    out.push({ account: r.account, confidence: r.confidence, layer: 'firm', reason: `사무소 규칙: ${r.label}` })

  // 4) 업종팩 (사무소에서 켠 업종 && 고객 업종 일치)
  if (cfg.industries.includes(client.industry))
    for (const r of INDUSTRY_RULES) if (r.industry === client.industry && ruleMatches(r, t))
      out.push({ account: r.account, confidence: r.confidence, layer: 'industry', reason: `업종팩: ${r.label}` })

  // 5) 사무소 스타일: 식당 결제
  // 식사는 카드·현금영수증으로 결제하는 경우만 본다 (세금계산서·통장 이체는 대상 아님)
  const isMeal = t.direction === 'out' && (t.source === 'card' || t.source === 'cash_receipt') &&
    (includesAny(`${t.merchantType ?? ''} ${t.category ?? ''}`, MEAL_CATEGORIES) || includesAny(t.counterparty, MEAL_KEYWORDS))
  if (isMeal) {
    const mode = cfg.style.mealDefault
    // 적요에 용도가 적혀 있으면 (경비정리 파일의 '내용' 등) 그걸 먼저 따른다
    if (includesAny(t.memo, ENTERTAIN_MEMO)) out.push({ account: '813', confidence: 0.88, layer: 'firm', reason: `적요 "${t.memo}" → 기업업무추진비` })
    else if (includesAny(t.memo, WELFARE_MEMO)) out.push({ account: '811', confidence: 0.88, layer: 'firm', reason: `적요 "${t.memo}" → 복리후생비` })
    else if (mode === 'welfare') out.push({ account: '811', confidence: 0.85, layer: 'firm', reason: '사무소 스타일: 식당 → 복리후생비' })
    else if (mode === 'entertainment') out.push({ account: '813', confidence: 0.85, layer: 'firm', reason: '사무소 스타일: 식당 → 기업업무추진비' })
    else {
      out.push({ account: '811', confidence: 0.55, layer: 'firm', reason: '식당 결제 · 직원 식대면 복리후생비 (사무소 설정: 매번 검토)' })
      out.push({ account: '813', confidence: 0.5, layer: 'firm', reason: '식당 결제 · 거래처 접대면 기업업무추진비' })
    }
  }

  // 6) 공통 규칙 (먼저 맞는 것 우선)
  for (const r of COMMON_RULES) if (ruleMatches(r, t))
    out.push({ account: r.account, confidence: r.confidence, layer: 'common', reason: `공통 규칙: ${r.label}` })

  // 7) 자료 종류 기본값
  if (t.source === 'invoice_sales') out.push({ account: revenueAccount(ctx), confidence: 0.96, layer: 'common', reason: '매출 세금계산서 → 매출' })
  if (t.source === 'invoice_purchase') out.push({ account: purchaseDefault(ctx), confidence: 0.6, layer: 'common', reason: '매입 세금계산서 기본값 (업종 기준)' })
  if (t.source === 'bank' && t.direction === 'in') out.push({ account: '108', confidence: 0.45, layer: 'common', reason: '통장 입금 · 매출 대금 회수로 추정' })
  return out
}

function dedupe(cands: Cand[]): Cand[] {
  const seen = new Set<string>()
  return cands.filter((c) => (seen.has(c.account) ? false : (seen.add(c.account), true)))
}

export function classifyTxn(t: Txn, ctx: ClassifyContext): Classification | undefined {
  if (t.excluded) return undefined
  if (t.cls && (t.cls.status === 'confirmed')) return t.cls
  const all = candidates(t, ctx)
  const cands = dedupe(all)
  const th = ctx.cfg.style.reviewThreshold
  if (!cands.length) {
    return { account: '', confidence: 0, layer: 'none', reason: '맞는 규칙·과거 전표 없음', vatDeductible: t.vat > 0, status: 'review', alternatives: [] }
  }
  // 앞쪽 계층이 우선. 같은 계층 안에서는 먼저 나온 것.
  let best = cands[0]
  // 같은 계정을 가리키는 근거가 여럿이면 (예: 가맹점명 규칙 + 업종 규칙 + 과거 전표) 그중 가장 높은 확신도를 쓰고, 근거 하나당 조금씩 올린다.
  // dedupe 전에 세야 한다 (dedupe 는 같은 계정을 하나만 남김)
  const backing = all.filter((c) => c.account === best.account && c.reason !== best.reason)
  const agree = new Set(backing.map((c) => c.reason)).size
  best = { ...best, confidence: Math.max(best.confidence, ...backing.map((c) => c.confidence)) }

  // 사무소 스타일: 자산화 기준 금액
  const cap = ctx.cfg.style.capitalizeThreshold
  let reason = agree ? `${best.reason} (근거 ${agree + 1}개 일치)` : best.reason
  if (cap > 0 && (best.account === '830' || best.account === '829') && Math.abs(t.supply) >= cap) {
    best = { ...best, account: '212', confidence: Math.min(best.confidence, 0.8) }
    reason = `${reason} → ${cap.toLocaleString()}원 이상이라 비품(자산) 추천`
  }
  // 여러 계층이 같은 답이면 확신도를 올리고, 다른 답이면 내린다
  const others = cands.slice(1)
  const strongDisagree = others.find((c) => c.account !== best.account && c.confidence >= best.confidence - 0.05 && c.layer !== best.layer)
  let confidence = best.confidence + agree * 0.03 - (strongDisagree ? 0.15 : 0)
  confidence = Math.max(0, Math.min(0.99, confidence))
  if (best.layer === 'common' && best.reason.startsWith('대조')) confidence = best.confidence

  const vatDeductible = vatOk(t, best.account, ctx)
  return {
    account: best.account,
    confidence,
    layer: best.layer,
    reason,
    vatDeductible,
    status: confidence >= th ? 'auto' : 'review',
    alternatives: others.slice(0, 3).map((c) => ({ account: c.account, confidence: c.confidence, reason: c.reason })),
  }
}

/**
 * 규칙 결과(t.cls)와 AI 의견(t.ai)을 합친다.
 * - 같은 답: 서로 따로 판단한 두 근거가 일치 → 1-(1-a)(1-b) 로 확신도를 올린다 (최대 0.97)
 * - 다른 답, 규칙이 더 확실: 규칙 유지, AI 답은 다른 후보로
 * - 다른 답, AI가 더 확실: AI 답을 쓰되 규칙과 엇갈렸으니 0.1 내린다
 */
export type AiMerge = 'agreed' | 'alt' | 'applied'
export function mergeAi(t: Txn, ctx: ClassifyContext): { cls: Classification; kind: AiMerge } | undefined {
  const r = t.ai
  const cur = t.cls
  if (!r || t.excluded || cur?.status === 'confirmed') return undefined
  const th = ctx.cfg.style.reviewThreshold
  const aiAlt = { account: r.account, confidence: r.confidence, reason: `AI: ${r.reason}` }
  if (cur?.account === r.account) {
    const confidence = Math.min(0.97, 1 - (1 - cur.confidence) * (1 - r.confidence))
    return { kind: 'agreed', cls: { ...cur, confidence, status: confidence >= th ? 'auto' : 'review', reason: `${cur.reason} · AI도 따로 같은 답: ${r.reason}` } }
  }
  if (cur?.account && cur.confidence >= r.confidence)
    return { kind: 'alt', cls: { ...cur, alternatives: [aiAlt, ...(cur.alternatives ?? []).filter((a) => a.account !== r.account)].slice(0, 3) } }
  const confidence = cur?.account && cur.confidence >= 0.6 ? Math.max(0, r.confidence - 0.1) : r.confidence
  const alternatives = cur?.account
    ? [{ account: cur.account, confidence: cur.confidence, reason: cur.reason }, ...(cur.alternatives ?? []).filter((a) => a.account !== r.account)].slice(0, 3)
    : cur?.alternatives ?? []
  return { kind: 'applied', cls: { account: r.account, confidence, layer: 'ai', reason: aiAlt.reason, vatDeductible: vatOk(t, r.account, ctx), status: confidence >= th ? 'auto' : 'review', alternatives } }
}

/** 매입세액 공제 여부 */
export function vatOk(t: Txn, account: string, ctx: ClassifyContext): boolean {
  if (t.vat <= 0 || t.direction === 'in') return t.vat > 0
  if (ctx.client.vatType === 'exempt') return false // 면세사업자(병의원 등)는 매입세액 공제 없음
  if (ctx.client.vatType === 'simplified') return false
  if (getAccount(account)?.vatBlocked) return false
  if (t.merchantType && /간이|면세/.test(t.merchantType)) return false
  return true
}

export function classifyAll(txns: Txn[], ctx: ClassifyContext): Txn[] {
  return txns.map((t) => ({ ...t, cls: classifyTxn(t, ctx) }))
}

/** 사람이 계정을 정했을 때 */
export function confirm(t: Txn, account: string, ctx: ClassifyContext, layer: Classification['layer'] = 'manual'): Txn {
  return {
    ...t,
    cls: {
      ...(t.cls ?? { reason: '', alternatives: [] }),
      account,
      confidence: 1,
      layer: t.cls?.account === account && layer === 'manual' ? t.cls.layer : layer,
      reason: t.cls?.account === account ? (t.cls.reason || '확인함') : `직접 지정 (원래 추천: ${t.cls?.account ? accountName(t.cls.account) : '없음'})`,
      vatDeductible: vatOk(t, account, ctx),
      status: 'confirmed',
    },
  }
}
