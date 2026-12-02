import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react'
import type { Client, Program, Workspace } from '../../domain/types'
import { useStore } from '../../store/store'
import { accountName } from '../../domain/accounts'
import { buildJournal, entryBalanced, totals } from '../../engine/journal'
import { FORMATS, exportJournal } from '../../engine/export'
import { fmtWon, periodLabel } from '../../engine/util'
import { Badge, Button, Card, EmptyState, Segmented, cx, toast } from '../../components/ui'

export default function JournalStep({ ws, client }: { ws: Workspace; client: Client }) {
  const nav = useNavigate()
  const cfg = useStore((s) => s.config)
  const markExported = useStore((s) => s.markExported)
  const [program, setProgram] = useState<Program>(cfg.program)
  const [kind, setKind] = useState<'all' | 'general' | 'purchase' | 'sales'>('all')
  const { entries, skipped } = useMemo(() => buildJournal(ws.txns, cfg), [ws.txns, cfg])
  const sum = totals(entries)
  const review = ws.txns.filter((t) => !t.excluded && t.cls?.status === 'review').length
  const shown = kind === 'all' ? entries : entries.filter((e) => e.kind === kind)
  const fmt = FORMATS[program]

  const doExport = () => {
    exportJournal(entries, program, client, ws.period)
    markExported(ws.id)
    toast('전표 엑셀을 내려받았어요')
  }

  if (!entries.length) return <div className="mx-auto max-w-[1200px] px-8 py-6"><Card><EmptyState title="만들 전표가 없어요" desc="자료를 올리고 분류를 마치면 전표가 만들어져요." /></Card></div>

  return (
    <div className="mx-auto max-w-[1200px] space-y-4 px-8 py-6 pb-28">
      {review > 0 && (
        <div className="flex items-center gap-3 rounded-[10px] border border-warn/30 bg-warn-soft px-4 py-2.5 text-[13px]">
          <TriangleAlert size={16} className="text-warn" />
          <span className="flex-1">아직 <b>검토 필요 {review}건</b>이 있어요. 추천 계정으로 전표에 들어가 있지만, 확정 전이에요.</span>
          <Button size="sm" onClick={() => nav(`/w/${client.id}/${ws.period}/review`)}>검토하러 가기</Button>
        </div>
      )}
      {skipped.length > 0 && (
        <div className="flex items-center gap-3 rounded-[10px] border border-err/30 bg-err-soft px-4 py-2.5 text-[13px] text-err">
          <CircleAlert size={16} /><span className="flex-1">계정이 비어 있는 <b>{skipped.length}건</b>은 전표에서 빠졌어요.</span>
        </div>
      )}

      <div className="flex items-center gap-3">
        <Segmented value={kind} onChange={setKind} options={[
          { value: 'all', label: '전체', count: entries.length },
          { value: 'purchase', label: '매입', count: entries.filter((e) => e.kind === 'purchase').length },
          { value: 'sales', label: '매출', count: entries.filter((e) => e.kind === 'sales').length },
          { value: 'general', label: '일반', count: entries.filter((e) => e.kind === 'general').length },
        ]} />
        <div className="ml-auto flex items-center gap-2">
          <span className="text-[12px] text-ink-3">내보낼 서식</span>
          <select value={program} onChange={(e) => setProgram(e.target.value as Program)} className="h-8 rounded-[6px] border border-line bg-surface px-2 text-[13px] font-medium outline-none">
            {Object.values(FORMATS).map((f) => <option key={f.program} value={f.program}>{f.label}</option>)}
          </select>
          {!fmt.verified && <Badge tone="amber" className="cursor-help"><span title={fmt.note}>서식 미검증</span></Badge>}
        </div>
      </div>

      <Card className="overflow-hidden">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-line bg-bg text-left text-[12px] text-ink-3">
              <th className="px-4 h-9 font-medium">일자</th><th className="px-2 font-medium">증빙</th><th className="px-2 font-medium">계정과목</th>
              <th className="px-2 font-medium">거래처</th><th className="px-2 font-medium">적요</th>
              <th className="px-3 text-right font-medium">차변</th><th className="px-4 text-right font-medium">대변</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((e) => {
              const bad = !entryBalanced(e)
              return e.lines.map((l, i) => (
                <tr key={`${e.id}-${i}`} className={cx(i === e.lines.length - 1 ? 'border-b border-line' : '', bad && 'bg-err-soft')}>
                  <td className="num px-4 py-1.5 text-[12px] text-ink-2">{i === 0 ? e.date : ''}</td>
                  <td className="px-2 text-[12px]">{i === 0 && <Badge>{e.evidence}</Badge>}</td>
                  <td className={cx('px-2', l.side === 'credit' && 'pl-6')}><span className="num mr-1.5 text-[12px] text-ink-3">{l.account}</span>{accountName(l.account)}</td>
                  <td className="max-w-[160px] truncate px-2 text-ink-2">{l.counterparty ?? ''}</td>
                  <td className="max-w-[240px] truncate px-2 text-[12px] text-ink-3">{i === 0 ? e.memo : ''}</td>
                  <td className="num px-3 text-right">{l.side === 'debit' ? fmtWon(l.amount) : ''}</td>
                  <td className="num px-4 text-right">{l.side === 'credit' ? fmtWon(l.amount) : ''}</td>
                </tr>
              ))
            })}
          </tbody>
        </table>
      </Card>

      <div className="fixed bottom-0 left-[220px] right-0 border-t border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1200px] items-center gap-6 px-8 py-3">
          <div className="text-[12px] text-ink-3">{client.name} · {periodLabel(ws.period)} · 전표 <b className="num text-ink">{entries.length}</b>건</div>
          <div className="ml-auto flex items-center gap-5 text-[13px]">
            <span className="text-ink-3">차변 합계 <b className="num ml-1 text-[16px] text-ink">{fmtWon(sum.debit)}</b></span>
            <span className="text-ink-3">대변 합계 <b className="num ml-1 text-[16px] text-ink">{fmtWon(sum.credit)}</b></span>
            {sum.balanced ? <Badge tone="green"><CircleCheck size={12} />차대 일치</Badge> : <Badge tone="red"><CircleAlert size={12} />차액 {fmtWon(sum.debit - sum.credit)}</Badge>}
          </div>
          <Button variant="primary" size="lg" disabled={!sum.balanced} onClick={doExport}><Download size={16} />엑셀로 내보내기</Button>
        </div>
      </div>
    </div>
  )
}
