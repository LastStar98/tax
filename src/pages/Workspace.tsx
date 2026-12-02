import { useEffect, useMemo } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Check, ChevronRight, Upload, Link2, ListChecks, FileSpreadsheet, ClipboardCheck, Trash2 } from 'lucide-react'
import { useStore, wsKey } from '../store/store'
import { wsStats } from '../engine/pipeline'
import { periodLabel, recentPeriods } from '../engine/util'
import { ENTITY_LABEL, INDUSTRY_LABEL, VAT_LABEL } from '../domain/questions'
import { Badge, cx, toast } from '../components/ui'
import { useRunStore } from '../store/runStore'
import UploadStep from './steps/UploadStep'
import ReconcileStep from './steps/ReconcileStep'
import ReviewStep from './steps/ReviewStep'
import JournalStep from './steps/JournalStep'
import ClosingStep from './steps/ClosingStep'
import ResultSummary from './steps/ResultSummary'

export type StepId = 'upload' | 'reconcile' | 'review' | 'journal' | 'closing'

export default function Workspace() {
  const { clientId = '', period = '', step } = useParams()
  const nav = useNavigate()
  const client = useStore((s) => s.clients.find((c) => c.id === clientId))
  const cfg = useStore((s) => s.config)
  const ensure = useStore((s) => s.ensureWorkspace)
  const ws = useStore((s) => s.workspaces[wsKey(clientId, period)])
  useEffect(() => { if (client) ensure(clientId, period) }, [client, clientId, period, ensure])

  const st = wsStats(ws)
  const stats = useStore((s) => s.stats[wsKey(clientId, period)])
  const scope = cfg.automationScope
  const steps = useMemo(() => {
    const all: { id: StepId; label: string; icon: React.ReactNode; on: boolean; badge?: React.ReactNode; done?: boolean }[] = [
      { id: 'upload', label: '자료 올리기', icon: <Upload size={15} />, on: true, badge: ws?.files.length ? <span className="num">{ws.files.length}개</span> : undefined, done: !!ws?.files.length && !ws.files.some((f) => f.needsMapping) },
      { id: 'review', label: '처리 결과 · 남은 일', icon: <ListChecks size={15} />, on: true, badge: st.review ? <Badge tone="amber">{st.review}</Badge> : undefined, done: st.total > 0 && st.review === 0 },
      { id: 'reconcile', label: '대조 내역', icon: <Link2 size={15} />, on: scope.includes('reconcile'), badge: st.matched ? <span className="num">{st.matched}건</span> : undefined, done: st.total > 0 },
      { id: 'journal', label: '전표 · 내보내기', icon: <FileSpreadsheet size={15} />, on: scope.includes('journal'), done: !!ws?.exportedAt },
      { id: 'closing', label: '결산 체크', icon: <ClipboardCheck size={15} />, on: scope.includes('closing') },
    ]
    return all.filter((s) => s.on)
  }, [scope, ws, st.matched, st.review, st.total])

  if (!client) return <Navigate to="/" replace />
  // 어디서 들어오든 처음엔 '처리 결과'. 자료가 없는 달이면 그 자리에 끌어다 놓는 상자가 보인다.
  const current = (steps.find((s) => s.id === step)?.id ?? 'review') as StepId
  const empty = !ws?.files.length
  const go = (id: StepId) => nav(`/w/${clientId}/${period}/${id}`)
  const clearMonth = () => {
    if (!ws) return
    const label = periodLabel(period)
    if (!confirm(`${client.name} ${label} 자료를 지울까요?

올린 파일 ${ws.files.length}개와 거래 ${st.total}건의 분류·확정·전표가 지워져요.
고객사, 과거 전표 학습, 규칙은 남아요. 되돌릴 수 없어요.`)) return
    useStore.getState().clearWorkspace(ws.id)
    useStore.getState().ensureWorkspace(client.id, period) // 빈 달로 다시 만들어 끌어다 놓기 상자가 보이게
    const rs = useRunStore.getState()
    if (rs.intake?.wsId === ws.id) rs.setIntake(null)
    toast(`${label} 자료를 지웠어요`)
    go('review')
  }
  const periods = recentPeriods(cfg.period, 6, new Date(new Date().setMonth(new Date().getMonth() - 1)))

  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b border-line bg-surface px-8 pb-4 pt-5">
        <div className="flex items-center gap-1 text-[12px] text-ink-3">
          <Link to="/" className="hover:text-ink">고객사</Link><ChevronRight size={12} />
          <Link to={`/c/${client.id}`} className="hover:text-ink">{client.name}</Link><ChevronRight size={12} />
          <span>{periodLabel(period)}</span>
        </div>
        <div className="mt-1.5 flex items-center gap-3">
          <h1 className="text-[20px] font-bold tracking-[-0.02em]">{client.name}</h1>
          <select value={period} onChange={(e) => nav(`/w/${clientId}/${e.target.value}/review`)}
            className="h-8 rounded-[6px] border border-line bg-surface px-2 text-[13px] font-semibold outline-none">
            {[...new Set([period, ...periods])].map((p) => <option key={p} value={p}>{periodLabel(p)}</option>)}
          </select>
          <span className="text-[12px] text-ink-3">{INDUSTRY_LABEL[client.industry]} · {ENTITY_LABEL[client.entityType]} · {VAT_LABEL[client.vatType]}</span>
          <div className="ml-auto flex items-center gap-4 text-[12px] text-ink-2">
            <span>거래 <b className="num text-ink">{st.total}</b></span>
            <span>자동 <b className="num text-ink">{Math.round(st.autoRate * 100)}%</b></span>
            {stats && (stats.cardPayments + stats.invoicePayments + stats.duplicates) > 0 && <span>대조 <b className="num text-ink">{stats.cardPayments + stats.invoicePayments + stats.duplicates}</b></span>}
          </div>
        </div>
      </header>
      <div className="flex flex-1">
        {/* 이 달 작업 단계: 눌러서 옮겨 다니는 메뉴. 가로 탭은 버튼처럼 안 보여서 왼쪽 세로 메뉴로 뺐다 */}
        <aside className="w-[244px] shrink-0 border-r border-line bg-surface/60">
          <nav className="sticky top-0 space-y-1.5 p-3">
            <div className="px-1 pb-1 pt-1 text-[11px] font-semibold text-ink-3">{periodLabel(period)} 작업</div>
            {steps.map((s, i) => {
              const on = current === s.id
              return (
                <button key={s.id} onClick={() => go(s.id)}
                  className={cx('group flex w-full items-center gap-2.5 rounded-[8px] border px-3 py-2.5 text-left text-[13px] font-semibold transition-colors',
                    on ? 'border-brand bg-brand-soft text-brand shadow-[0_1px_2px_rgba(0,0,0,.06)]' : 'border-line bg-surface text-ink-2 shadow-[0_1px_2px_rgba(0,0,0,.04)] hover:border-ink-3 hover:text-ink')}>
                  <span className={cx('grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px]',
                    s.done ? 'bg-ok text-white' : on ? 'bg-brand text-white' : 'bg-line-soft text-ink-3')}>
                    {s.done ? <Check size={12} strokeWidth={3} /> : i + 1}
                  </span>
                  <span className="min-w-0 flex-1 whitespace-nowrap leading-tight">{s.label}</span>
                  {s.badge && <span className="shrink-0 text-[12px] font-medium text-ink-3">{s.badge}</span>}
                  <ChevronRight size={14} className={cx('shrink-0', on ? 'text-brand' : 'text-ink-3 group-hover:text-ink')} />
                </button>
              )
            })}
            {!empty && (
              <button onClick={clearMonth}
                className="mt-4 flex w-full items-center gap-2 rounded-[8px] px-3 py-2 text-left text-[12px] font-medium text-ink-3 transition-colors hover:bg-err-soft hover:text-err">
                <Trash2 size={14} />이 달 자료 지우기
              </button>
            )}
          </nav>
        </aside>
        <div className="min-w-0 flex-1">
        {ws && (
          <>
            {current === 'upload' && <UploadStep ws={ws} client={client} onNext={() => go('review')} />}
            {current === 'reconcile' && <ReconcileStep ws={ws} onNext={() => go('review')} />}
            {current === 'review' && empty && <UploadStep ws={ws} client={client} onNext={() => go('review')} />}
            {current === 'review' && !empty && <ResultSummary ws={ws} client={client} />}
            {current === 'review' && !empty && <ReviewStep ws={ws} client={client} onNext={() => go(scope.includes('journal') ? 'journal' : 'review')} />}
            {current === 'journal' && <JournalStep ws={ws} client={client} />}
            {current === 'closing' && <ClosingStep ws={ws} client={client} />}
          </>
        )}
        </div>
      </div>
    </div>
  )
}
