import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { ChevronRight, ChevronLeft, BookOpen, Trash2, ArrowRight, Upload, CalendarDays } from 'lucide-react'
import { useStore, wsKey } from '../store/store'
import { wsStats } from '../engine/pipeline'
import { ingestFile, remap } from '../engine/detect'
import { periodLabel, periodOf } from '../engine/util'
import { STAGE, periodsOfYear, removeClientWithConfirm } from './clientShared'
import { accountName } from '../domain/accounts'
import { ENTITY_LABEL, INDUSTRY_LABEL, VAT_LABEL } from '../domain/questions'
import type { EntityType, Industry, VatType } from '../domain/types'
import { Badge, Button, Card, Dropzone, EmptyState, cx, toast } from '../components/ui'

export default function ClientPage() {
  const { clientId = '' } = useParams()
  const nav = useNavigate()
  const s = useStore()
  const client = s.clients.find((c) => c.id === clientId)
  const hist = s.history[clientId]
  const meta = s.historyMeta[clientId]
  const rules = s.rules.filter((r) => r.clientId === clientId)
  const [busy, setBusy] = useState(false)
  // 월별 현황: 한 해를 통째로 보여 준다. 처음엔 마지막으로 작업한 해(없으면 올해).
  const lastYear = useMemo(() => {
    const ps = Object.values(s.workspaces).filter((w) => w.clientId === clientId && w.files.length).map((w) => w.period).sort()
    return ps.length ? Number(ps.at(-1)!.slice(0, 4)) : new Date().getFullYear()
  }, [s.workspaces, clientId])
  const [year, setYear] = useState<number | null>(null)
  const y = year ?? lastYear
  const periods = periodsOfYear(y, s.config.period)
  const nowPeriod = periodOf(new Date().toISOString().slice(0, 10), s.config.period)
  const learned = useMemo(() => Object.entries(hist ?? {}).filter(([k]) => k.startsWith('n:')).map(([k, v]) => {
    const e = Object.entries(v).sort((a, b) => b[1] - a[1])
    return { name: k.slice(2), top: e[0][0], n: e.reduce((x, [, c]) => x + c, 0), share: e[0][1] / e.reduce((x, [, c]) => x + c, 0) }
  }).sort((a, b) => b.n - a.n), [hist])

  if (!client) return <Navigate to="/" replace />

  const onHistory = async (fs: File[]) => {
    setBusy(true)
    for (const f of fs) {
      try {
        let u = await ingestFile(f)
        if (u.kind !== 'history') u = remap(u, 'history')
        if (u.needsMapping) { toast(`${f.name}: 계정·차변·대변 열을 찾지 못했어요. 작업 화면의 “열 맞추기”를 써 주세요`); continue }
        const n = s.addHistory(client.id, u)
        toast(`${f.name}: ${n}줄을 학습했어요`)
      } catch (e) { toast(`${f.name}: ${(e as Error).message}`) }
    }
    setBusy(false)
  }
  const sel = 'h-8 rounded-[6px] border border-line bg-surface px-2 text-[13px] outline-none'

  return (
    <div className="mx-auto max-w-[1100px] space-y-5 px-8 py-7">
      <div>
        <div className="flex items-center gap-1 text-[12px] text-ink-3"><Link to="/" className="hover:text-ink">고객사</Link><ChevronRight size={12} />{client.name}</div>
        <div className="mt-1 flex items-center gap-3">
          <h1 className="text-[22px] font-bold tracking-[-0.02em]">{client.name}</h1>
          <span className="num text-[13px] text-ink-3">{client.bizNo}</span>
          <Button variant="danger" size="sm" className="ml-auto" onClick={() => { if (removeClientWithConfirm(client)) nav('/') }}><Trash2 size={13} />고객사 삭제</Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">
          <select className={sel} value={client.industry} onChange={(e) => s.updateClient({ ...client, industry: e.target.value as Industry })}>{Object.entries(INDUSTRY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}{k !== 'general' && !s.config.industries.includes(k as Industry) ? ' (업종팩 꺼짐)' : ''}</option>)}</select>
          <select className={sel} value={client.entityType} onChange={(e) => s.updateClient({ ...client, entityType: e.target.value as EntityType })}>{Object.entries(ENTITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select className={sel} value={client.vatType} onChange={(e) => s.updateClient({ ...client, vatType: e.target.value as VatType })}>{Object.entries(VAT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <span className="text-[12px] text-ink-3">바꾸면 모든 기간의 분류를 다시 계산해요</span>
        </div>
      </div>

      <Card title={<span className="flex items-center gap-2"><CalendarDays size={15} />월별 현황 <span className="font-normal text-ink-3">— 달을 누르면 그 달 처리 결과로 가요</span></span>}
        action={
          <div className="flex items-center gap-1">
            <Button size="sm" variant="ghost" onClick={() => setYear(y - 1)} title="작년"><ChevronLeft size={14} /></Button>
            <span className="num w-[56px] text-center text-[13px] font-semibold">{y}년</span>
            <Button size="sm" variant="ghost" onClick={() => setYear(y + 1)} title="내년"><ChevronRight size={14} /></Button>
          </div>
        }>
        <div className={cx('grid gap-2.5 p-4', periods.length === 12 ? 'grid-cols-6' : periods.length === 4 ? 'grid-cols-4' : 'grid-cols-2')}>
          {periods.map((p) => {
            const ws = s.workspaces[wsKey(client.id, p)]
            const st = wsStats(ws)
            const m = STAGE[st.stage]
            const future = p > nowPeriod
            const label = periodLabel(p).replace(/^\d{4}년 /, '')
            if (future) return (
              <div key={p} className="rounded-[10px] border border-dashed border-line-soft px-3 py-2.5 text-ink-3">
                <div className="text-[14px] font-semibold">{label}</div>
                <div className="mt-1 text-[11px]">아직</div>
              </div>
            )
            return (
              <Link key={p} to={`/w/${client.id}/${p}/review`}
                className={cx('group rounded-[10px] border px-3 py-2.5 transition-colors hover:shadow-[0_1px_3px_rgba(0,0,0,.08)]',
                  st.stage === 'empty' ? 'border-line bg-surface hover:border-ink-3' : 'border-line bg-surface hover:border-brand')}>
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-bold">{label}</span>
                  <ArrowRight size={13} className="text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
                <span className={cx('mt-1.5 inline-flex items-center gap-1 rounded-full px-2 h-5 text-[11px] font-semibold', m.cls)}>
                  <span className={cx('h-1.5 w-1.5 rounded-full', m.dot)} />{m.label}
                </span>
                {st.total > 0 ? (
                  <>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line-soft"><div className={cx('h-full rounded-full', st.review ? 'bg-brand' : 'bg-ok')} style={{ width: `${Math.round(st.autoRate * 100)}%` }} /></div>
                    <div className="mt-1 flex justify-between text-[11px] text-ink-2">
                      <span className="num">{Math.round(st.autoRate * 100)}% · {st.total}건</span>
                      {st.review > 0 && <span className="num font-semibold text-warn">남은 {st.review}</span>}
                    </div>
                  </>
                ) : <div className="mt-2 text-[11px] text-ink-3">자료 넣으러 가기</div>}
              </Link>
            )
          })}
        </div>
      </Card>

      <Card title={<span className="flex items-center gap-2"><BookOpen size={15} />과거 전표 학습 <span className="font-normal text-ink-3">— 이 고객의 “거래처 → 계정” 사전</span></span>}
        action={hist && <Button size="sm" variant="ghost" onClick={() => s.clearHistory(client.id)}><Trash2 size={13} />학습 지우기</Button>}>
        <div className="grid grid-cols-[300px_1fr] gap-5 p-4">
          <div>
            <Dropzone compact onFiles={onHistory}>
              <div className="flex flex-col items-center gap-1 text-center text-[13px]">
                <Upload size={18} className="text-brand" />
                <b>{busy ? '학습 중…' : '과거 전표 엑셀 올리기'}</b>
                <span className="text-[12px] text-ink-3">세무사랑·더존에서 내보낸 일반전표/매입매출전표. 거래처·계정·차변·대변 열이 필요해요.</span>
              </div>
            </Dropzone>
            {meta && <div className="mt-2 text-[12px] text-ink-3">{meta.files.length}개 파일 · {meta.lines}줄 학습<br />{meta.files.join(', ')}</div>}
            {s.config.history !== 'upload' && <p className="mt-2 text-[12px] text-warn">사무소 설정에서 과거 전표 학습이 “{s.config.history === 'later' ? '나중에' : '아니요'}”로 되어 있어요. 올리면 그래도 쓰여요.</p>}
          </div>
          <div className="max-h-[280px] overflow-auto rounded-[8px] border border-line">
            {learned.length ? (
              <table className="w-full text-[13px]">
                <thead className="sticky top-0 bg-bg"><tr className="text-left text-[12px] text-ink-3"><th className="px-3 h-8 font-medium">거래처</th><th className="px-3 font-medium">주로 쓴 계정</th><th className="px-3 text-right font-medium">횟수</th><th className="px-3 text-right font-medium">일관성</th></tr></thead>
                <tbody>{learned.map((l) => (
                  <tr key={l.name} className="border-t border-line-soft"><td className="px-3 py-1.5">{l.name}</td><td className="px-3"><span className="num mr-1 text-[12px] text-ink-3">{l.top}</span>{accountName(l.top)}</td><td className="num px-3 text-right">{l.n}</td>
                    <td className="px-3 text-right"><span className={cx('num text-[12px]', l.share < 0.8 ? 'text-warn' : 'text-ok')}>{Math.round(l.share * 100)}%</span></td></tr>
                ))}</tbody>
              </table>
            ) : <EmptyState title="아직 학습한 전표가 없어요" desc="과거 전표가 곧 사무소의 기장 스타일이에요. 올리면 같은 거래처는 같은 계정으로 자동 분류해요." />}
          </div>
        </div>
      </Card>

      <Card title="이 고객 전용 규칙" action={<Link to="/rules" className="text-[12px] text-brand hover:underline">전체 규칙 보기</Link>}>
        {rules.length ? (
          <ul className="divide-y divide-line-soft">{rules.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-2 text-[13px]">
              <span className="flex-1">{r.label}</span><Badge tone="blue">{accountName(r.account)}</Badge>
              <Button size="sm" variant="ghost" onClick={() => s.removeRule(r.id)}><Trash2 size={13} /></Button>
            </li>
          ))}</ul>
        ) : <div className="px-4 py-6 text-center text-[13px] text-ink-3">분류 검토에서 계정을 고칠 때 “이 고객만”을 누르면 여기에 쌓여요.</div>}
      </Card>
    </div>
  )
}
