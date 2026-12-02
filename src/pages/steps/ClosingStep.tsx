import { useMemo, useState } from 'react'
import { ClipboardCheck } from 'lucide-react'
import type { Client, Industry, Workspace } from '../../domain/types'
import { useStore } from '../../store/store'
import { fmtWon } from '../../engine/util'
import { INDUSTRY_LABEL } from '../../domain/questions'
import { Badge, Card, cx } from '../../components/ui'

interface Item { id: string; text: string; detail?: string; figure?: string }

// ⑦ 결산 체크리스트 — 프로토타입: 업종별 "빠뜨리기 쉬운 것" 목록 + 자료에서 계산 가능한 숫자 몇 개.
// 세법 판단을 대신하지 않는다. 항목은 세무사님 확인 후 다듬어야 한다.
export default function ClosingStep({ ws, client }: { ws: Workspace; client: Client }) {
  const cfg = useStore((s) => s.config)
  const [done, setDone] = useState<Set<string>>(new Set())
  const live = ws.txns.filter((t) => !t.excluded)
  const sumAcc = (codes: string[]) => live.filter((t) => codes.includes(t.cls?.account ?? '')).reduce((s, t) => s + t.total, 0)

  const items = useMemo(() => {
    const base: Item[] = [
      { id: 'card_payable', text: '카드 미지급금 잔액이 카드사 청구액과 맞는지', figure: `이번 기간 카드 사용 ${fmtWon(live.filter((t) => t.source === 'card').reduce((s, t) => s + t.total, 0))}원` },
      { id: 'unmatched', text: '짝 없는 통장 입금(매출 누락 가능성) 확인', figure: `${live.filter((t) => t.source === 'bank' && t.direction === 'in' && !t.match).length}건` },
      { id: 'entertain', text: '기업업무추진비 한도 검토 대상 집계', figure: `${fmtWon(sumAcc(['813']))}원` },
      { id: 'asset', text: '비품·차량 취득분 감가상각 대상 등록', figure: `${fmtWon(sumAcc(['212', '208', '206']))}원` },
      { id: 'payroll', text: '급여 이체와 원천세 신고 금액 대조', figure: `급여 ${fmtWon(sumAcc(['802', '801']))}원` },
    ]
    if (client.entityType === 'corporation') base.push({ id: 'loan', text: '가지급금 잔액 · 인정이자 검토 (법인)' })
    const pack: Partial<Record<Industry, Item[]>> = {
      clinic: [
        { id: 'c1', text: '사업장현황신고 수입금액: 공단 · 카드 · 현금 · 비급여 대사', figure: `급여 ${fmtWon(sumAcc(['406']))} / 비급여 ${fmtWon(sumAcc(['407']))}` },
        { id: 'c2', text: '면세사업자 → 매입세액을 비용에 포함했는지 확인' },
        { id: 'c3', text: '의료장비 리스·할부 처리 확인' },
      ],
      restaurant: [
        { id: 'r1', text: '의제매입세액공제 대상 면세 식재료 집계', figure: `원재료 매입 ${fmtWon(sumAcc(['153']))}원 (면세분 따로 확인)` },
        { id: 'r2', text: '배달앱 정산 입금 ↔ 매출 신고액 대사' },
      ],
      rental: [
        { id: 'l1', text: '임대보증금 간주임대료 계산', figure: `보증금 입금 ${fmtWon(sumAcc(['294']))}원` },
        { id: 'l2', text: '관리비 중 공과금 대납분 구분' },
      ],
      franchise_store: [{ id: 'f1', text: '본사 물류 매입 ↔ 본사 발행 세금계산서 대사' }, { id: 'f2', text: '로열티·광고분담금 계정 확인' }],
      franchise_hq: [{ id: 'h1', text: '가맹금 수익 인식 시점 · 예치 여부 확인' }],
      manufacturing: [{ id: 'm1', text: '기말 재고(원재료·재공품·제품) 실사 반영' }, { id: 'm2', text: '외주가공비 ↔ 제조원가 대체' }],
    }
    return { base, pack: cfg.industries.includes(client.industry) ? pack[client.industry] ?? [] : [] }
  }, [live, client, cfg.industries])

  const List = ({ title, list, tag }: { title: string; list: Item[]; tag?: string }) => (
    <Card title={<span className="flex items-center gap-2">{title}{tag && <Badge tone="blue">{tag}</Badge>}</span>} action={<span className="num text-[12px] text-ink-3">{list.filter((i) => done.has(i.id)).length}/{list.length}</span>}>
      <ul className="divide-y divide-line-soft">
        {list.map((i) => (
          <li key={i.id}>
            <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-bg">
              <input type="checkbox" className="accent-brand" checked={done.has(i.id)} onChange={() => setDone((s) => { const n = new Set(s); n.has(i.id) ? n.delete(i.id) : n.add(i.id); return n })} />
              <span className={cx('flex-1 text-[13px]', done.has(i.id) && 'text-ink-3 line-through')}>{i.text}</span>
              {i.figure && <span className="num text-[12px] text-ink-2">{i.figure}</span>}
            </label>
          </li>
        ))}
      </ul>
    </Card>
  )

  return (
    <div className="mx-auto max-w-[900px] space-y-4 px-8 py-6">
      <div className="flex items-center gap-2 text-[13px] text-ink-2"><ClipboardCheck size={16} />빠뜨리기 쉬운 결산 항목이에요. 숫자는 이번 기간 자료에서 계산했고, 판단은 사람이 해요.</div>
      <List title="공통" list={items.base} />
      {items.pack.length > 0 && <List title="업종팩" tag={INDUSTRY_LABEL[client.industry]} list={items.pack} />}
      {!cfg.industries.includes(client.industry) && client.industry !== 'general' && <p className="text-[12px] text-warn">이 고객의 업종({INDUSTRY_LABEL[client.industry]}) 업종팩이 사무소 설정에서 꺼져 있어요.</p>}
    </div>
  )
}
