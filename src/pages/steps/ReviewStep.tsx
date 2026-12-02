import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Check, CreditCard, FileText, Landmark, Sparkles, EyeOff, Eye, Layers, X, CircleCheck, Loader2 } from 'lucide-react'
import type { Client, Txn, Workspace } from '../../domain/types'
import { useStore } from '../../store/store'
import { accountName } from '../../domain/accounts'
import { fmtWon, normName } from '../../engine/util'
import { AccountPicker, Badge, Button, Card, Confidence, EmptyState, Kbd, LayerTag, Segmented, cx, toast } from '../../components/ui'
import AiModal from './AiModal'
import { askAi } from '../../engine/autorun'
import { useRunStore } from '../../store/runStore'

type Tab = 'review' | 'auto' | 'confirmed' | 'excluded'
type Src = 'all' | 'invoice' | 'card' | 'cash_receipt' | 'bank'

const SRC: Record<Txn['source'], { icon: React.ReactNode; label: string }> = {
  invoice_purchase: { icon: <FileText size={13} />, label: '세금계산서 매입' },
  invoice_sales: { icon: <FileText size={13} />, label: '세금계산서 매출' },
  card: { icon: <CreditCard size={13} />, label: '카드' },
  cash_receipt: { icon: <FileText size={13} />, label: '현금영수증' },
  bank: { icon: <Landmark size={13} />, label: '통장' },
}

export default function ReviewStep({ ws, client, onNext }: { ws: Workspace; client: Client; onNext: () => void }) {
  const cfg = useStore((s) => s.config)
  const { setAccount, acceptSuggestion, setExcluded, addRule } = useStore()
  const th = cfg.style.reviewThreshold
  const [tab, setTab] = useState<Tab>('review')
  const [src, setSrc] = useState<Src>('all')
  const [grouped, setGrouped] = useState(false)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [active, setActive] = useState(0)
  const [pickerFor, setPickerFor] = useState<string | null>(null)
  const [aiOpen, setAiOpen] = useState(false)
  const aiRunning = useRunStore((s) => s.runs[ws.id]?.state === 'running')
  // 이 PC의 Claude 연결이 있으면 바로 돌린다. 없을 때만(정적 빌드 등) 파일을 주고받는 수동 창을 연다.
  const ask = async () => { if ((await askAi(ws.id)) === 'manual') setAiOpen(true) }
  const tableRef = useRef<HTMLDivElement>(null)

  const counts = useMemo(() => ({
    review: ws.txns.filter((t) => !t.excluded && t.cls?.status === 'review').length,
    auto: ws.txns.filter((t) => !t.excluded && t.cls?.status === 'auto').length,
    confirmed: ws.txns.filter((t) => !t.excluded && t.cls?.status === 'confirmed').length,
    excluded: ws.txns.filter((t) => t.excluded).length,
  }), [ws.txns])

  const rows = useMemo(() => {
    let r = ws.txns.filter((t) => (tab === 'excluded' ? t.excluded : !t.excluded && t.cls?.status === tab))
    if (src !== 'all') r = r.filter((t) => (src === 'invoice' ? t.source.startsWith('invoice') : t.source === src))
    r = [...r].sort((a, b) => (grouped ? normName(a.counterparty).localeCompare(normName(b.counterparty)) : 0) || a.date.localeCompare(b.date) || (a.cls?.confidence ?? 0) - (b.cls?.confidence ?? 0))
    return r
  }, [ws.txns, tab, src, grouped])

  const groups = useMemo(() => {
    if (!grouped) return null
    const m = new Map<string, Txn[]>()
    rows.forEach((t) => { const k = normName(t.counterparty) || '(거래처 없음)'; m.set(k, [...(m.get(k) ?? []), t]) })
    return [...m.values()]
  }, [rows, grouped])

  useEffect(() => { setActive((a) => Math.min(a, Math.max(0, rows.length - 1))) }, [rows.length])
  useEffect(() => { setSel(new Set()); setActive(0) }, [tab, src])

  const change = (t: Txn, account: string) => {
    const before = t.cls?.account
    setAccount(ws.id, [t.id], account)
    if (before !== account && t.counterparty) {
      const label = `${t.counterparty} → ${accountName(account)}`
      const match = t.bizNo ? { bizNo: t.bizNo } : { counterparty: t.counterparty }
      toast(<span><b>{t.counterparty}</b> 은(는) 앞으로도 <b>{accountName(account)}</b>?</span>, {
        ttl: 8000,
        actions: [
          { label: '이 고객만', primary: true, onClick: () => { addRule({ layer: 'client', clientId: client.id, label, match, account, confidence: 0.97 }); toast('고객별 규칙을 만들었어요') } },
          { label: '사무소 전체', onClick: () => { addRule({ layer: 'firm', label, match: { counterparty: t.counterparty }, account, confidence: 0.9 }); toast('사무소 규칙을 만들었어요') } },
        ],
      })
    }
  }

  // ── 키보드: J/K 이동 · Enter 확정 · E 계정 · X 선택 · 1~3 다른 후보
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || pickerFor || aiOpen) return
      const t = rows[active]
      if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, rows.length - 1)) }
      else if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
      else if (!t) return
      else if (e.key === 'Enter') { e.preventDefault(); if (t.cls?.account) acceptSuggestion(ws.id, [t.id]); else setPickerFor(t.id) }
      else if (e.key === 'e') { e.preventDefault(); setPickerFor(t.id) }
      else if (e.key === 'x') setSel((s) => { const n = new Set(s); n.has(t.id) ? n.delete(t.id) : n.add(t.id); return n })
      else if (['1', '2', '3'].includes(e.key)) { const alt = t.cls?.alternatives?.[Number(e.key) - 1]; if (alt) change(t, alt.account) }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })
  useEffect(() => { tableRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' }) }, [active])

  const aiTargets = ws.txns.filter((t) => !t.excluded && t.cls?.status === 'review')
  const selIds = [...sel]
  const allSel = rows.length > 0 && rows.every((r) => sel.has(r.id))

  const Row = ({ t, i }: { t: Txn; i: number }) => {
    const c = t.cls
    const isActive = i === active
    return (
      <tr data-idx={i} onClick={() => setActive(i)} className={cx('border-b border-line-soft last:border-0', isActive ? 'row-active' : 'hover:bg-bg')}>
        <td className="w-10 pl-4"><input type="checkbox" checked={sel.has(t.id)} onChange={() => setSel((s) => { const n = new Set(s); n.has(t.id) ? n.delete(t.id) : n.add(t.id); return n })} className="accent-brand" /></td>
        <td className="num whitespace-nowrap px-2 text-[12px] text-ink-2">{t.date.slice(5)}</td>
        <td className="px-2"><span title={SRC[t.source].label} className="grid h-6 w-6 place-items-center rounded-full bg-line-soft text-ink-2">{SRC[t.source].icon}</span></td>
        <td className="max-w-[260px] px-2 py-1.5">
          <div className="truncate font-semibold">{t.counterparty || '(거래처 없음)'}</div>
          <div className="truncate text-[12px] text-ink-3">{[SRC[t.source].label, t.category ?? t.merchantType, t.memo].filter(Boolean).join(' · ')}</div>
        </td>
        <td className={cx('num whitespace-nowrap px-3 text-right font-semibold', t.direction === 'in' && 'text-brand')}>{t.direction === 'in' ? '+' : ''}{fmtWon(t.total)}</td>
        <td className="px-2" onClick={(e) => e.stopPropagation()}>
          <AccountPicker compact value={c?.account ?? ''} onChange={(a) => change(t, a)} open={pickerFor === t.id} onOpenChange={(o) => setPickerFor(o ? t.id : null)} />
          {isActive && !!c?.alternatives?.length && c.status !== 'confirmed' && (
            <div className="mt-1 flex flex-wrap gap-1">
              {c.alternatives.slice(0, 3).map((a, k) => (
                <button key={a.account} title={a.reason} onClick={() => change(t, a.account)} className="inline-flex items-center gap-1 rounded border border-line px-1.5 text-[11px] text-ink-2 hover:border-brand hover:text-brand">
                  <Kbd>{k + 1}</Kbd>{accountName(a.account)}
                </button>
              ))}
            </div>
          )}
        </td>
        <td className="max-w-[300px] px-2"><div className="flex">{c && <LayerTag layer={c.layer} reason={c.reason} />}</div></td>
        <td className="px-2">{c && <Confidence value={c.status === 'confirmed' ? 1 : c.confidence} threshold={th} />}</td>
        <td className="px-2 text-[12px]">{t.vat > 0 && t.direction === 'out' ? (c?.vatDeductible ? <span className="text-ink-2">공제</span> : <Badge tone="amber">불공제</Badge>) : <span className="text-ink-3">—</span>}</td>
        <td className="pr-4 text-right" onClick={(e) => e.stopPropagation()}>
          {tab === 'excluded'
            ? <Button size="sm" variant="ghost" onClick={() => setExcluded(ws.id, [t.id], false)}><Eye size={13} />포함</Button>
            : c?.status !== 'confirmed' && <Button size="sm" variant={isActive ? 'primary' : 'secondary'} disabled={!c?.account} onClick={() => acceptSuggestion(ws.id, [t.id])}><Check size={13} />확정</Button>}
        </td>
      </tr>
    )
  }

  if (!ws.txns.length) return <div className="mx-auto max-w-[1280px] px-8 py-6"><Card><EmptyState title="검토할 거래가 없어요" desc="먼저 자료를 올려 주세요." /></Card></div>

  return (
    <div className="mx-auto max-w-[1280px] space-y-4 px-8 py-6 pb-28">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented value={tab} onChange={setTab} options={[
          { value: 'review', label: '검토 필요', count: counts.review },
          { value: 'auto', label: '자동 분류', count: counts.auto },
          { value: 'confirmed', label: '확정', count: counts.confirmed },
          { value: 'excluded', label: '제외', count: counts.excluded },
        ]} />
        <div className="flex gap-1">
          {([['all', '전체'], ['invoice', '세금계산서'], ['card', '카드'], ['cash_receipt', '현금영수증'], ['bank', '통장']] as [Src, string][]).map(([v, l]) => (
            <button key={v} onClick={() => setSrc(v)} className={cx('rounded-full border px-2.5 h-7 text-[12px] font-medium', src === v ? 'border-ink bg-ink text-white' : 'border-line bg-surface text-ink-2 hover:bg-bg')}>{l}</button>
          ))}
        </div>
        <button onClick={() => setGrouped(!grouped)} className={cx('flex items-center gap-1 rounded-full border px-2.5 h-7 text-[12px] font-medium', grouped ? 'border-brand bg-brand-soft text-brand' : 'border-line bg-surface text-ink-2')}><Layers size={12} />거래처별로 묶기</button>
        <div className="ml-auto flex gap-2">
          {counts.review > 0 && <Button variant="ai" disabled={aiRunning} onClick={ask}>{aiRunning ? <><Loader2 size={14} className="animate-spin" />AI가 보는 중…</> : <><Sparkles size={14} />AI에게 {counts.review}건 맡기기</>}</Button>}
          {tab === 'auto' && counts.auto > 0 && <Button onClick={() => { acceptSuggestion(ws.id, rows.map((r) => r.id)); toast(`${rows.length}건을 확정했어요`) }}><CircleCheck size={14} />보이는 {rows.length}건 모두 확정</Button>}
          {counts.review === 0 && cfg.automationScope.includes('journal') && <Button variant="primary" onClick={onNext}>전표 만들기<ArrowRight size={14} /></Button>}
        </div>
      </div>

      {tab === 'review' && counts.review > 0 && (
        <div className="rounded-[8px] bg-bg px-3 py-2 text-[12px] text-ink-2">
          확신도 <b>{Math.round(th * 100)}%</b> 미만이거나 근거가 없는 거래예요. 계정을 고치면 <b>“앞으로도 이렇게?”</b> 를 물어보고 규칙으로 저장해요.
          {cfg.aiMode === 'rules_only' && <span className="text-ink-3"> · AI 처리 방식이 “규칙만”이라 AI 버튼은 숨겨져 있어요.</span>}
        </div>
      )}

      <Card className="overflow-hidden">
        <div ref={tableRef}>
          {rows.length === 0 ? (
            <EmptyState icon={<CircleCheck size={20} />} title={tab === 'review' ? '검토할 거래가 없어요 🎉' : '해당하는 거래가 없어요'} desc={tab === 'review' ? '모두 자동 분류되었거나 확정됐어요.' : undefined} />
          ) : (
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-line bg-bg text-left text-[12px] text-ink-3">
                  <th className="w-10 pl-4"><input type="checkbox" className="accent-brand" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(rows.map((r) => r.id)))} /></th>
                  <th className="px-2 h-9 font-medium">날짜</th><th className="px-2 font-medium">자료</th><th className="px-2 font-medium">거래처 · 내용</th>
                  <th className="px-3 text-right font-medium">금액(원)</th><th className="px-2 font-medium">계정과목</th><th className="px-2 font-medium">근거</th>
                  <th className="px-2 font-medium">확신도</th><th className="px-2 font-medium">매입세액</th><th className="w-24" />
                </tr>
              </thead>
              <tbody>
                {groups
                  ? groups.map((g) => {
                    const start = rows.indexOf(g[0])
                    const same = g.every((t) => t.cls?.account === g[0].cls?.account) ? g[0].cls?.account : undefined
                    return [
                      <tr key={`g-${g[0].id}`} className="border-b border-line-soft bg-line-soft/50">
                        <td colSpan={4} className="px-4 py-1.5 text-[12px] font-semibold">{g[0].counterparty || '(거래처 없음)'} <span className="font-normal text-ink-3">{g.length}건</span></td>
                        <td className="num px-3 text-right text-[12px] font-semibold">{fmtWon(g.reduce((s, t) => s + t.total, 0))}</td>
                        <td colSpan={5} className="px-2 py-1">
                          <div className="flex items-center gap-2">
                            <AccountPicker compact value={same ?? ''} placeholder="그룹 계정 지정" onChange={(a) => { setAccount(ws.id, g.map((t) => t.id), a); toast(`${g.length}건을 ${accountName(a)}(으)로 확정했어요`) }} />
                            {same && tab !== 'confirmed' && <Button size="sm" onClick={() => acceptSuggestion(ws.id, g.map((t) => t.id))}><Check size={13} />그룹 확정</Button>}
                          </div>
                        </td>
                      </tr>,
                      ...g.map((t, k) => <Row key={t.id} t={t} i={start + k} />),
                    ]
                  })
                  : rows.map((t, i) => <Row key={t.id} t={t} i={i} />)}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {/* 하단: 선택 작업 바 또는 단축키 안내 */}
      <div className="pointer-events-none fixed bottom-4 left-[220px] right-0 flex justify-center">
        {sel.size > 0 ? (
          <div className="pointer-events-auto flex items-center gap-2 rounded-[12px] border border-line bg-surface px-3 py-2 shadow-[0_8px_24px_rgba(25,31,40,.14)]">
            <span className="px-1 text-[13px] font-semibold"><span className="num">{sel.size}</span>건 선택</span>
            <Button size="sm" variant="primary" onClick={() => { acceptSuggestion(ws.id, selIds); setSel(new Set()); toast(`${selIds.length}건을 추천대로 확정했어요`) }}><Check size={13} />추천대로 확정</Button>
            <AccountPicker compact value="" placeholder="계정 일괄 지정" onChange={(a) => { setAccount(ws.id, selIds, a); setSel(new Set()); toast(`${selIds.length}건을 ${accountName(a)}(으)로 확정했어요`) }} />
            <Button size="sm" onClick={() => { setExcluded(ws.id, selIds, tab !== 'excluded'); setSel(new Set()) }}>{tab === 'excluded' ? <><Eye size={13} />포함</> : <><EyeOff size={13} />제외</>}</Button>
            <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}><X size={13} /></Button>
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-full bg-surface/90 px-4 py-1.5 text-[12px] text-ink-3 shadow-[0_2px_8px_rgba(25,31,40,.08)] backdrop-blur">
            <span><Kbd>J</Kbd> <Kbd>K</Kbd> 이동</span><span><Kbd>Enter</Kbd> 확정</span><span><Kbd>E</Kbd> 계정 바꾸기</span><span><Kbd>1</Kbd>~<Kbd>3</Kbd> 다른 후보</span><span><Kbd>X</Kbd> 선택</span>
          </div>
        )}
      </div>

      <AiModal open={aiOpen} onClose={() => setAiOpen(false)} ws={ws} client={client} targets={aiTargets} />
    </div>
  )
}
