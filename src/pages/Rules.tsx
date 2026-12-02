import { useState } from 'react'
import { Building2, BookOpen, Zap, Layers, Plus, Trash2, ArrowDown, Lock } from 'lucide-react'
import { useStore } from '../store/store'
import { COMMON_RULES, INDUSTRY_RULES } from '../engine/builtinRules'
import { historySize } from '../engine/history'
import { accountName } from '../domain/accounts'
import { INDUSTRY_LABEL } from '../domain/questions'
import type { Rule } from '../domain/types'
import { AccountPicker, Badge, Button, Card, cx } from '../components/ui'

type Tab = 'client' | 'history' | 'firm' | 'industry' | 'common'

function Sentence({ r }: { r: Rule }) {
  const m = r.match
  const parts: React.ReactNode[] = []
  if (m.bizNo) parts.push(<>사업자번호가 <b className="num">{m.bizNo}</b></>)
  if (m.counterparty) parts.push(<>거래처에 {m.counterparty.split('|').slice(0, 4).map((x) => <code key={x} className="mx-0.5 rounded bg-line-soft px-1 text-[12px]">{x}</code>)}{m.counterparty.split('|').length > 4 && <span className="text-ink-3"> 외 {m.counterparty.split('|').length - 4}개</span>} 포함</>)
  if (m.memo) parts.push(<>적요에 {m.memo.split('|').slice(0, 3).map((x) => <code key={x} className="mx-0.5 rounded bg-line-soft px-1 text-[12px]">{x}</code>)} 포함</>)
  if (m.direction) parts.push(<>{m.direction === 'in' ? '입금' : '출금'}</>)
  if (m.sources) parts.push(<>자료가 {m.sources.map((s) => ({ bank: '통장', card: '카드', cash_receipt: '현금영수증', invoice_purchase: '매입 세금계산서', invoice_sales: '매출 세금계산서' })[s]).join('·')}</>)
  return <span className="text-[13px]">{parts.map((p, i) => <span key={i}>{i > 0 && <span className="text-ink-3"> · </span>}{p}</span>)}</span>
}

export default function Rules() {
  const s = useStore()
  const [tab, setTab] = useState<Tab>('firm')
  const [draft, setDraft] = useState({ counterparty: '', memo: '', direction: '' as '' | 'in' | 'out', account: '', clientId: '' })
  const clientRules = s.rules.filter((r) => r.layer === 'client')
  const firmRules = s.rules.filter((r) => r.layer === 'firm')
  const clientName = (id?: string) => s.clients.find((c) => c.id === id)?.name ?? '(삭제된 고객)'

  const add = () => {
    const match: Rule['match'] = {}
    if (draft.counterparty) match.counterparty = draft.counterparty
    if (draft.memo) match.memo = draft.memo
    if (draft.direction) match.direction = draft.direction
    const layer = draft.clientId ? 'client' : 'firm'
    s.addRule({ layer, clientId: draft.clientId || undefined, label: `${draft.counterparty || draft.memo} → ${accountName(draft.account)}`, match, account: draft.account, confidence: layer === 'client' ? 0.97 : 0.9 })
    setDraft({ counterparty: '', memo: '', direction: '', account: '', clientId: '' })
  }

  const order: { id: Tab; label: string; icon: React.ReactNode; desc: string; count: number }[] = [
    { id: 'client', label: '고객별 규칙', icon: <Building2 size={14} />, desc: '특정 고객에만 적용', count: clientRules.length },
    { id: 'history', label: '과거 전표', icon: <BookOpen size={14} />, desc: '고객별로 학습한 사전', count: Object.values(s.history).reduce((n, h) => n + historySize(h), 0) },
    { id: 'firm', label: '사무소 규칙', icon: <Zap size={14} />, desc: '모든 고객에 적용', count: firmRules.length },
    { id: 'industry', label: '업종팩', icon: <Layers size={14} />, desc: '켠 업종만', count: INDUSTRY_RULES.filter((r) => s.config.industries.includes(r.industry!)).length },
    { id: 'common', label: '공통 규칙', icon: <Lock size={14} />, desc: '내장 · 어느 사무소든 같은 판단', count: COMMON_RULES.length },
  ]
  const field = 'h-8 rounded-[6px] border border-line bg-surface px-2.5 text-[13px] outline-none focus:border-brand'

  return (
    <div className="mx-auto max-w-[1100px] space-y-5 px-8 py-7">
      <div>
        <h1 className="text-[22px] font-bold tracking-[-0.02em]">분류 규칙</h1>
        <p className="mt-1 text-[13px] text-ink-2">위에 있는 층이 이겨요. 여러 층이 같은 답이면 확신도가 오르고, 다르면 내려가 검토로 보내요.</p>
      </div>

      <div className="flex items-stretch gap-1.5">
        {order.map((o, i) => (
          <div key={o.id} className="flex flex-1 items-center gap-1.5">
            <button onClick={() => setTab(o.id)} className={cx('flex-1 rounded-[10px] border px-3 py-2.5 text-left transition-colors', tab === o.id ? 'border-brand bg-brand-soft' : 'border-line bg-surface hover:bg-bg')}>
              <div className="flex items-center justify-between"><span className={cx('flex items-center gap-1.5 text-[13px] font-semibold', tab === o.id && 'text-brand')}>{o.icon}{o.label}</span><span className="num text-[12px] text-ink-3">{o.count}</span></div>
              <div className="mt-0.5 text-[11px] text-ink-3">{i + 1}순위 · {o.desc}</div>
            </button>
            {i < order.length - 1 && <ArrowDown size={14} className="-rotate-90 shrink-0 text-ink-3" />}
          </div>
        ))}
      </div>
      <p className="-mt-2 text-[12px] text-ink-3">그 밖에 사무소 스타일(식당 결제 처리 · 자산화 기준 금액)과 자료 종류 기본값(매출 세금계산서 → 매출 등)이 업종팩과 공통 규칙 사이·뒤에서 적용돼요.</p>

      {(tab === 'client' || tab === 'firm') && (
        <Card title="규칙 추가">
          <div className="flex flex-wrap items-center gap-2 p-4 text-[13px]">
            <select className={field} value={draft.clientId} onChange={(e) => setDraft({ ...draft, clientId: e.target.value })}>
              <option value="">사무소 전체</option>{s.clients.map((c) => <option key={c.id} value={c.id}>{c.name}만</option>)}
            </select>
            <span>거래처에</span><input className={cx(field, 'w-40')} placeholder="예: 쿠팡|11번가" value={draft.counterparty} onChange={(e) => setDraft({ ...draft, counterparty: e.target.value })} />
            <span>또는 적요에</span><input className={cx(field, 'w-32')} placeholder="예: 관리비" value={draft.memo} onChange={(e) => setDraft({ ...draft, memo: e.target.value })} />
            <select className={field} value={draft.direction} onChange={(e) => setDraft({ ...draft, direction: e.target.value as '' | 'in' | 'out' })}><option value="">입·출금 모두</option><option value="out">출금만</option><option value="in">입금만</option></select>
            <span>이면 →</span><AccountPicker value={draft.account} onChange={(a) => setDraft({ ...draft, account: a })} />
            <Button variant="primary" disabled={!draft.account || !(draft.counterparty || draft.memo)} onClick={add}><Plus size={14} />추가</Button>
          </div>
        </Card>
      )}

      <Card>
        {tab === 'history' ? (
          <ul className="divide-y divide-line-soft">
            {s.clients.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
                <span className="flex-1 font-semibold">{c.name}</span>
                <span className="num text-ink-2">거래처 {historySize(s.history[c.id])}곳 · {s.historyMeta[c.id]?.lines ?? 0}줄</span>
                <a href={`#/c/${c.id}`} className="text-[12px] text-brand hover:underline">관리</a>
              </li>
            ))}
            {!s.clients.length && <li className="px-4 py-6 text-center text-[13px] text-ink-3">고객사가 없어요</li>}
          </ul>
        ) : (
          <table className="w-full text-[13px]">
            <thead><tr className="border-b border-line bg-bg text-left text-[12px] text-ink-3">
              <th className="px-4 h-9 font-medium">조건</th>{tab === 'client' && <th className="px-3 font-medium">고객</th>}{tab === 'industry' && <th className="px-3 font-medium">업종</th>}
              <th className="px-3 font-medium">계정</th><th className="px-3 text-right font-medium">확신도</th><th className="w-12" />
            </tr></thead>
            <tbody>
              {(tab === 'client' ? clientRules : tab === 'firm' ? firmRules : tab === 'industry' ? INDUSTRY_RULES : COMMON_RULES).map((r) => {
                const off = tab === 'industry' && !s.config.industries.includes(r.industry!)
                return (
                  <tr key={r.id} className={cx('border-b border-line-soft last:border-0', off && 'opacity-40')}>
                    <td className="px-4 py-2"><Sentence r={r} /></td>
                    {tab === 'client' && <td className="px-3">{clientName(r.clientId)}</td>}
                    {tab === 'industry' && <td className="px-3 whitespace-nowrap">{INDUSTRY_LABEL[r.industry!]}{off && <Badge className="ml-1">꺼짐</Badge>}</td>}
                    <td className="px-3 whitespace-nowrap"><span className="num mr-1 text-[12px] text-ink-3">{r.account}</span>{accountName(r.account)}</td>
                    <td className="num px-3 text-right text-ink-2">{Math.round(r.confidence * 100)}%</td>
                    <td className="pr-3 text-right">{!r.builtin && <Button size="sm" variant="ghost" onClick={() => s.removeRule(r.id)}><Trash2 size={13} /></Button>}</td>
                  </tr>
                )
              })}
              {((tab === 'client' && !clientRules.length) || (tab === 'firm' && !firmRules.length)) && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-[13px] text-ink-3">아직 없어요. 분류 검토에서 계정을 고치면 규칙으로 저장할지 물어봐요.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </Card>
      {(tab === 'common' || tab === 'industry') && <p className="text-[12px] text-ink-3">내장 규칙은 <code>src/engine/builtinRules.ts</code> 에 있어요. 세무사님 확인 후 고치거나 늘려 주세요.</p>}
    </div>
  )
}
