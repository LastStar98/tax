import { useMemo, useState } from 'react'
import { ArrowRight, CreditCard, FileText, Copy, Landmark, Link2, Unlink, Eye, EyeOff } from 'lucide-react'
import type { Txn, Workspace } from '../../domain/types'
import { useStore } from '../../store/store'
import { fmtWon } from '../../engine/util'
import { Badge, Button, Card, EmptyState, Segmented, Stat, cx } from '../../components/ui'

const SRC_ICON: Record<Txn['source'], React.ReactNode> = {
  bank: <Landmark size={14} />, card: <CreditCard size={14} />, cash_receipt: <FileText size={14} />,
  invoice_purchase: <FileText size={14} />, invoice_sales: <FileText size={14} />,
}
const SRC_LABEL: Record<Txn['source'], string> = { bank: '통장', card: '카드', cash_receipt: '현금영수증', invoice_purchase: '세금계산서 매입', invoice_sales: '세금계산서 매출' }

function Side({ t, empty }: { t?: Txn; empty?: React.ReactNode }) {
  if (!t) return <div className="flex h-full items-center rounded-[8px] border border-dashed border-line px-3 text-[12px] text-ink-3">{empty}</div>
  return (
    <div className="flex items-center gap-3 rounded-[8px] border border-line bg-surface px-3 py-2">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-line-soft text-ink-2">{SRC_ICON[t.source]}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2"><span className="num text-[12px] text-ink-3">{t.date}</span><span className="text-[11px] text-ink-3">{SRC_LABEL[t.source]}</span></div>
        <div className="truncate text-[13px] font-semibold">{t.counterparty || t.memo || '—'}</div>
      </div>
      <div className={cx('num text-[14px] font-semibold', t.direction === 'in' ? 'text-brand' : 'text-ink')}>{t.direction === 'in' ? '+' : '−'}{fmtWon(Math.abs(t.total))}</div>
    </div>
  )
}

export default function ReconcileStep({ ws, onNext }: { ws: Workspace; onNext: () => void }) {
  const stats = useStore((s) => s.stats[ws.id]) ?? { cardPayments: 0, invoicePayments: 0, duplicates: 0 }
  const setExcluded = useStore((s) => s.setExcluded)
  const [tab, setTab] = useState<'matched' | 'unmatched'>('matched')
  const byId = useMemo(() => new Map(ws.txns.map((t) => [t.id, t])), [ws.txns])
  const bank = ws.txns.filter((t) => t.source === 'bank')
  const matched = ws.txns.filter((t) => t.match && (t.source === 'bank' || t.match.kind === 'duplicate'))
  const unmatchedBank = bank.filter((t) => !t.match)

  if (!ws.txns.length) return <div className="mx-auto max-w-[1200px] px-8 py-6"><Card><EmptyState icon={<Link2 size={20} />} title="대조할 거래가 없어요" desc="먼저 자료를 올려 주세요." /></Card></div>

  return (
    <div className="mx-auto max-w-[1200px] space-y-5 px-8 py-6">
      <div className="grid grid-cols-4 gap-3">
        <Stat label="카드대금 결제" value={`${stats.cardPayments}건`} sub="통장 출금 ↔ 카드사 · 비용 이중계상 방지" tone="brand" />
        <Stat label="세금계산서 결제" value={`${stats.invoicePayments}건`} sub="통장 ↔ 세금계산서 금액·거래처 일치" tone="brand" />
        <Stat label="중복 제거" value={`${stats.duplicates}건`} sub="홈택스 카드 ↔ 카드사 내역" />
        <Stat label="짝 없는 통장 내역" value={`${unmatchedBank.length}건`} sub="분류 검토에서 계정을 정해요" tone={unmatchedBank.length ? 'warn' : 'ok'} />
      </div>

      <div className="flex items-center justify-between">
        <Segmented value={tab} onChange={setTab} options={[{ value: 'matched', label: '맞춘 거래', count: matched.length }, { value: 'unmatched', label: '짝 없는 통장 내역', count: unmatchedBank.length }]} />
        <Button variant="primary" onClick={onNext}>분류 검토로<ArrowRight size={14} /></Button>
      </div>

      {tab === 'matched' ? (
        <Card>
          <div className="grid grid-cols-[1fr_150px_1fr] gap-3 border-b border-line-soft px-4 py-2 text-[12px] font-medium text-ink-3">
            <span>통장 · 원본</span><span className="text-center">대조 결과</span><span>짝</span>
          </div>
          <div className="divide-y divide-line-soft">
            {matched.map((t) => {
              const other = t.match!.withIds[0] ? byId.get(t.match!.withIds[0]) : undefined
              const k = t.match!.kind
              return (
                <div key={t.id} className={cx('grid grid-cols-[1fr_150px_1fr] items-center gap-3 px-4 py-2.5', t.excluded && k !== 'duplicate' && 'opacity-50')}>
                  <Side t={t} />
                  <div className="flex flex-col items-center gap-1 text-center">
                    {k === 'card_payment' && <Badge tone="blue"><CreditCard size={11} />카드대금</Badge>}
                    {k === 'invoice_payment' && <Badge tone={t.match!.note.includes('확인') ? 'amber' : 'green'}><Link2 size={11} />대금 결제</Badge>}
                    {k === 'duplicate' && <Badge><Copy size={11} />중복 · 제외됨</Badge>}
                    <span className="text-[11px] leading-tight text-ink-3">{k === 'card_payment' ? '미지급금 상계' : k === 'duplicate' ? '전표에서 빠져요' : t.direction === 'out' ? '외상매입금 상계' : '외상매출금 회수'}</span>
                    {k === 'duplicate' && (
                      <button onClick={() => setExcluded(ws.id, [t.id], !t.excluded)} className="flex items-center gap-1 text-[11px] text-brand hover:underline">
                        {t.excluded ? <><Eye size={11} />다시 포함</> : <><EyeOff size={11} />제외</>}
                      </button>
                    )}
                  </div>
                  {k === 'card_payment'
                    ? <Side empty={<span className="flex items-center gap-1.5"><CreditCard size={13} />{t.match!.note} · 카드 매입 전표의 미지급금을 지워요</span>} />
                    : <Side t={other} empty="—" />}
                </div>
              )
            })}
            {!matched.length && <EmptyState icon={<Unlink size={20} />} title="자동으로 맞춘 거래가 없어요" desc="통장과 세금계산서·카드 자료를 함께 올리면 결제 내역을 자동으로 짝지어요." />}
          </div>
        </Card>
      ) : (
        <Card>
          <div className="divide-y divide-line-soft">
            {unmatchedBank.map((t) => (
              <div key={t.id} className="grid grid-cols-[1fr_1fr] items-center gap-3 px-4 py-2.5">
                <Side t={t} />
                <div className="text-[12px] text-ink-3">{t.memo && <span className="mr-2">적요: {t.memo}</span>}짝이 되는 증빙이 없어요 → 분류 검토에서 계정을 정해요</div>
              </div>
            ))}
            {!unmatchedBank.length && <EmptyState title="모든 통장 내역에 짝이 있어요" />}
          </div>
        </Card>
      )}
    </div>
  )
}
