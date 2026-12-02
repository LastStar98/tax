import type { Txn, UploadedFile, Workspace } from '../domain/types'
import { classifyAll, mergeAi, type ClassifyContext } from './classify'
import { normalizeFile } from './normalize'
import { reconcile, type ReconcileStats } from './reconcile'

/**
 * 파일 → ②정리 → ③대조 → ④분류 를 한 번에 다시 돌린다.
 * 사람이 확정한 분류(confirmed)와 수동 제외는 거래 id 로 이어받는다.
 */
export function runPipeline(files: UploadedFile[], prev: Txn[], ctx: ClassifyContext): { txns: Txn[]; stats: ReconcileStats } {
  const scope = ctx.cfg.automationScope
  const prevById = new Map(prev.map((t) => [t.id, t]))
  let txns = files.flatMap(normalizeFile).map((t) => {
    const p = prevById.get(t.id)
    const keep = p?.ai ? { ...t, ai: p.ai } : t
    return p?.cls?.status === 'confirmed' ? { ...keep, cls: p.cls } : keep
  })
  let stats: ReconcileStats = { cardPayments: 0, invoicePayments: 0, duplicates: 0 }
  if (scope.includes('reconcile')) ({ txns, stats } = reconcile(txns))
  // 사람이 직접 제외/포함한 것은 유지 (대조 결과보다 우선)
  txns = txns.map((t) => {
    const u = prevById.get(t.id)?.userExcluded
    return u === undefined ? t : { ...t, excluded: u, userExcluded: u }
  })
  if (scope.includes('classify')) {
    txns = classifyAll(txns, ctx)
    // AI 의견은 다시 계산해도 남기고, 새 규칙 결과와 다시 합친다
    txns = txns.map((t) => { const m = mergeAi(t, ctx); return m ? { ...t, cls: m.cls } : t })
  }
  else txns = txns.map((t) => ({ ...t, cls: t.cls ?? { account: '', confidence: 0, layer: 'none', reason: '분류 자동화 꺼짐', vatDeductible: t.vat > 0, status: 'review' } }))
  return { txns, stats }
}

/** 처리 결과를 어디서 얼마나 끝냈는지로 나눠 센다 (결과 화면·첫 화면 공용) */
export function summarize(txns: Txn[]) {
  const live = txns.filter((t) => !t.excluded)
  const done = live.filter((t) => t.cls?.status === 'auto' || t.cls?.status === 'confirmed')
  const by = (f: (l?: string, r?: string) => boolean) => done.filter((t) => f(t.cls?.layer, t.cls?.reason)).length
  return {
    total: live.length,
    done: done.length,
    review: live.length - done.length,
    excluded: txns.length - live.length,
    matched: by((_, r) => !!r?.startsWith('대조')),
    history: by((l) => l === 'history'),
    rules: by((l, r) => (l === 'common' || l === 'industry' || l === 'firm' || l === 'client') && !r?.startsWith('대조')),
    ai: by((l) => l === 'ai'),
    aiChecked: done.filter((t) => t.cls?.layer !== 'ai' && t.ai?.account === t.cls?.account).length,
    manual: by((l) => l === 'manual'),
  }
}

export function wsStats(ws: Workspace | undefined) {
  const txns = ws?.txns ?? []
  const live = txns.filter((t) => !t.excluded)
  const review = live.filter((t) => t.cls?.status === 'review').length
  const auto = live.filter((t) => t.cls?.status === 'auto').length
  const confirmed = live.filter((t) => t.cls?.status === 'confirmed').length
  const matched = txns.filter((t) => t.match).length
  const autoRate = live.length ? (auto + confirmed) / live.length : 0
  const stage: 'empty' | 'mapping' | 'review' | 'ready' | 'done' =
    !ws || !ws.files.length ? 'empty'
      : ws.files.some((f) => f.needsMapping) ? 'mapping'
        : ws.exportedAt ? 'done' // 남은 게 있어도 전표를 받았으면 '내보냄' (남은 건수는 따로 보인다)
          : review > 0 ? 'review' : 'ready'
  return { total: live.length, review, auto, confirmed, matched, excluded: txns.length - live.length, autoRate, stage }
}
