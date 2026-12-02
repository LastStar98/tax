import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, PlayCircle, ArrowRight, Wand2, CircleAlert } from 'lucide-react'
import { useStore, wsKey } from '../store/store'
import { wsStats } from '../engine/pipeline'
import { periodLabel, periodOf, recentPeriods } from '../engine/util'
import { ENTITY_LABEL, INDUSTRY_LABEL, VAT_LABEL } from '../domain/questions'
import type { Client, EntityType, Industry, VatType } from '../domain/types'
import { Badge, Button, Card, Modal, Stat, cx, toast } from '../components/ui'
import { loadDemo } from '../demo'
import Intake from './Intake'

const STAGE = {
  empty: { label: '자료 대기', cls: 'bg-line-soft text-ink-3', dot: 'bg-line' },
  mapping: { label: '열 맞추기', cls: 'bg-warn-soft text-warn', dot: 'bg-warn-dot' },
  review: { label: '검토 중', cls: 'bg-warn-soft text-warn', dot: 'bg-warn-dot' },
  ready: { label: '전표 준비', cls: 'bg-brand-soft text-brand', dot: 'bg-brand' },
  done: { label: '내보냄', cls: 'bg-ok-soft text-ok', dot: 'bg-ok' },
}

export function workPeriod(period: 'monthly' | 'quarterly' | 'semiannual') {
  // 기장은 보통 지난 기간을 한다
  const d = new Date(); d.setMonth(d.getMonth() - 1)
  return periodOf(d.toISOString().slice(0, 10), period)
}

export default function Dashboard() {
  const nav = useNavigate()
  const { clients, workspaces, config } = useStore()
  const [adding, setAdding] = useState(false)
  const [loading, setLoading] = useState(false)
  // 작업 기간: 자료를 넣은 가장 최근 기간 (없으면 지난달). 10월 자료를 넣었는데 11월 0%로 보이면 헷갈린다.
  const current = useMemo(() => {
    const withFiles = Object.values(workspaces).filter((w) => w.files.length).map((w) => w.period).sort()
    return withFiles.at(-1) ?? workPeriod(config.period)
  }, [workspaces, config.period])
  const periods = useMemo(() => {
    const [y, mo] = current.split('-').map(Number)
    const d = Number.isFinite(mo) ? new Date(y, mo - 1, 15) : new Date()
    return recentPeriods(config.period, 4, d).reverse()
  }, [config.period, current])

  // 고객사마다 "마지막으로 작업한 달"을 본다 (자료 넣기·확정·전표 받기). 한 달로 통일하면 10월을 작업한 치과가 11월 기준으로 '—'가 된다.
  const latestOf = useMemo(() => {
    const m: Record<string, { period: string; key: string }> = {}
    for (const w of Object.values(workspaces)) {
      if (!w.files.length) continue
      const key = `${w.touchedAt ?? ''}|${w.period}` // 손댄 때가 같으면(옛 자료) 늦은 달
      if (!m[w.clientId] || key > m[w.clientId].key) m[w.clientId] = { period: w.period, key }
    }
    return (clientId: string) => m[clientId]?.period ?? current
  }, [workspaces, current])

  const totals = useMemo(() => {
    let review = 0, total = 0, auto = 0, done = 0
    for (const c of clients) {
      const st = wsStats(workspaces[wsKey(c.id, latestOf(c.id))])
      review += st.review; total += st.total; auto += st.auto + st.confirmed
      if (st.stage === 'done') done++
    }
    return { review, rate: total ? auto / total : 0, done }
  }, [clients, workspaces, latestOf])

  const demo = async () => {
    setLoading(true)
    try {
      const { hanbit, period } = await loadDemo()
      toast('샘플 고객사 3곳과 11월 자료를 불러왔어요')
      nav(`/w/${hanbit.id}/${period}/upload`)
    } catch (e) { toast(`불러오기 실패: ${(e as Error).message}`) } finally { setLoading(false) }
  }

  return (
    <div className="mx-auto max-w-[1200px] px-8 py-7">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-[22px] font-bold tracking-[-0.02em]">고객사</h1>
          <p className="mt-1 text-[13px] text-ink-2">최근 자료 <b className="text-ink">{periodLabel(current)}</b> · 수임 고객 {clients.length}곳</p>
        </div>
        <div className="flex gap-2">
          {clients.length === 0 && <Button onClick={demo} disabled={loading}><PlayCircle size={15} />{loading ? '불러오는 중…' : '샘플로 둘러보기'}</Button>}
          <Button variant="primary" onClick={() => setAdding(true)}><Plus size={15} />고객사 추가</Button>
        </div>
      </div>

      <div className="mt-5"><Intake big={clients.length === 0} /></div>

      {config.configuredBy === 'default' && (
        <div className="mt-5 flex items-center gap-3 rounded-[10px] border border-brand/20 bg-brand-soft px-4 py-3">
          <Wand2 size={18} className="text-brand" />
          <div className="flex-1 text-[13px]"><b>아직 사무소 설정 전이에요.</b> <span className="text-ink-2">질문 13개에 답하면 회계 프로그램·업종·AI 처리 방식에 맞게 화면과 규칙이 바뀌어요. 모르는 건 “모름”으로 넘겨도 돼요.</span></div>
          <Link to="/setup"><Button variant="primary" size="sm">설정 시작<ArrowRight size={14} /></Button></Link>
        </div>
      )}

      {clients.length > 0 && (
        <div className="mt-5 grid grid-cols-3 gap-3">
          <Stat label="자동 처리율" value={`${Math.round(totals.rate * 100)}%`} sub="고객사마다 마지막으로 작업한 달 · (자동 + 확정) / 전체" tone="brand" />
          <Stat label="검토 대기" value={`${totals.review}건`} sub="사람 확인이 필요한 거래" tone={totals.review ? 'warn' : 'ok'} />
          <Stat label="전표 내보냄" value={`${totals.done} / ${clients.length}`} sub="마지막으로 작업한 달의 전표를 받은 고객사" />
        </div>
      )}

      {clients.length > 0 && <Card className="mt-5 overflow-hidden">
        {(
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-line bg-bg text-left text-[12px] text-ink-3">
                <th className="px-4 h-9 font-medium">고객사</th>
                <th className="px-3 font-medium">업종 · 형태</th>
                {periods.map((p) => <th key={p} className={cx('px-2 text-center font-medium', p === current && 'text-ink')}>{periodLabel(p).replace(/^\d{4}년 /, '')}</th>)}
                <th className="px-3 font-medium">자동 처리율</th>
                <th className="px-3 text-right font-medium">검토</th>
                <th className="w-[120px]" />
              </tr>
            </thead>
            <tbody>
              {clients.map((c) => {
                const last = latestOf(c.id)
                const st = wsStats(workspaces[wsKey(c.id, last)])
                const industryOff = !config.industries.includes(c.industry)
                return (
                  <tr key={c.id} className="group border-b border-line-soft last:border-0 hover:bg-bg">
                    <td className="px-4 h-12">
                      <Link to={`/c/${c.id}`} className="font-semibold hover:text-brand">{c.name}</Link>
                      <div className="num text-[12px] text-ink-3">{c.bizNo}</div>
                    </td>
                    <td className="px-3">
                      <div className="flex items-center gap-1">
                        <span>{INDUSTRY_LABEL[c.industry]}</span>
                        {industryOff && <span title="사무소 설정에서 이 업종팩이 꺼져 있어 업종 규칙이 적용되지 않아요"><CircleAlert size={13} className="text-warn" /></span>}
                      </div>
                      <div className="text-[12px] text-ink-3">{ENTITY_LABEL[c.entityType]} · {VAT_LABEL[c.vatType]}</div>
                    </td>
                    {periods.map((p) => {
                      const s = wsStats(workspaces[wsKey(c.id, p)])
                      const m = STAGE[s.stage]
                      return (
                        <td key={p} className="px-2 text-center">
                          <Link to={`/w/${c.id}/${p}`} className={cx('inline-flex items-center gap-1 rounded-full px-2 h-6 text-[11px] font-semibold', m.cls)}>
                            <span className={cx('h-1.5 w-1.5 rounded-full', m.dot)} />{m.label}{s.stage === 'review' && <span className="num">{s.review}</span>}
                          </Link>
                        </td>
                      )
                    })}
                    <td className="px-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-line-soft"><div className="h-full bg-brand" style={{ width: `${st.autoRate * 100}%` }} /></div>
                        <span className="num text-[12px] text-ink-2">{st.total ? `${Math.round(st.autoRate * 100)}%` : '—'}</span>
                        {st.total > 0 && <span className="text-[11px] text-ink-3">{periodLabel(last).replace(/^\d{4}년 /, '')}</span>}
                      </div>
                    </td>
                    <td className="num px-3 text-right">{st.review ? <Badge tone="amber">{st.review}건</Badge> : <span className="text-ink-3">—</span>}</td>
                    <td className="px-3 text-right">
                      <Link to={`/w/${c.id}/${last}`}><Button size="sm">작업 열기<ArrowRight size={13} /></Button></Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Card>}
      <AddClientModal open={adding} onClose={() => setAdding(false)} onAdded={(c) => nav(`/c/${c.id}`)} />
    </div>
  )
}

export function AddClientModal({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (c: Client) => void }) {
  const { config, addClient } = useStore()
  const industries = (['general', ...config.industries.filter((x) => x !== 'general')] as Industry[])
  const [f, setF] = useState({ name: '', bizNo: '', industry: industries[0], entityType: config.entityTypes[0] ?? 'individual_double', vatType: 'general' as VatType })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v, ...(k === 'industry' && v === 'clinic' ? { vatType: 'exempt' as VatType } : {}) }))
  const ok = f.name.trim().length > 0
  const field = 'h-9 w-full rounded-[6px] border border-line bg-surface px-3 text-[13px] outline-none focus:border-brand'
  return (
    <Modal open={open} onClose={onClose} title="고객사 추가" width={480}
      footer={<><Button onClick={onClose}>취소</Button><Button variant="primary" disabled={!ok} onClick={() => { const c = addClient({ ...f, entityType: f.entityType as EntityType }); onClose(); onAdded(c) }}>추가</Button></>}>
      <div className="grid gap-4 p-5">
        <label className="grid gap-1.5"><span className="text-[12px] font-medium text-ink-2">상호</span><input autoFocus className={field} value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="(주)예시상사" /></label>
        <label className="grid gap-1.5"><span className="text-[12px] font-medium text-ink-2">사업자등록번호</span><input className={cx(field, 'num')} value={f.bizNo} onChange={(e) => set('bizNo', e.target.value)} placeholder="000-00-00000" /></label>
        <div className="grid gap-1.5">
          <span className="text-[12px] font-medium text-ink-2">업종 <span className="font-normal text-ink-3">· 사무소 설정에서 켠 업종만 보여요</span></span>
          <div className="flex flex-wrap gap-1.5">
            {industries.map((x) => <button key={x} onClick={() => set('industry', x)} className={cx('rounded-[6px] border px-2.5 h-8 text-[13px]', f.industry === x ? 'border-brand bg-brand-soft font-semibold text-brand' : 'border-line hover:bg-bg')}>{INDUSTRY_LABEL[x]}</button>)}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5"><span className="text-[12px] font-medium text-ink-2">사업자 형태</span>
            <select className={field} value={f.entityType} onChange={(e) => set('entityType', e.target.value as EntityType)}>
              {(['individual_double', 'individual_simple', 'corporation'] as EntityType[]).map((x) => <option key={x} value={x}>{ENTITY_LABEL[x]}</option>)}
            </select></label>
          <label className="grid gap-1.5"><span className="text-[12px] font-medium text-ink-2">과세 유형</span>
            <select className={field} value={f.vatType} onChange={(e) => set('vatType', e.target.value as VatType)}>
              {Object.entries(VAT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
        </div>
        {f.vatType === 'exempt' && <p className="rounded-[8px] bg-bg px-3 py-2 text-[12px] text-ink-2">면세사업자는 매입세액을 공제받지 않아요. 세액은 비용에 포함해 전표를 만들어요.</p>}
      </div>
    </Modal>
  )
}
