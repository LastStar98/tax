import { useEffect, useMemo, useState } from 'react'
import { CircleAlert, Check } from 'lucide-react'
import type { Field, SourceKind, UploadedFile } from '../../domain/types'
import { FIELDS_FOR, FIELD_LABEL, KIND_LABEL, REQUIRED, remap } from '../../engine/detect'
import { Badge, Button, Modal, cx } from '../../components/ui'

const KINDS: Exclude<SourceKind, 'unknown'>[] = ['invoice_purchase', 'invoice_sales', 'card', 'cash_receipt', 'bank', 'history']

export default function MappingModal({ file, onClose, onApply }: { file: UploadedFile | null; onClose: () => void; onApply: (f: UploadedFile) => void }) {
  const [draft, setDraft] = useState<UploadedFile | null>(file)
  const [hover, setHover] = useState<number | undefined>()
  useEffect(() => setDraft(file), [file])
  const fields = draft && draft.kind !== 'unknown' ? FIELDS_FOR[draft.kind] : []
  const required = draft && draft.kind !== 'unknown' ? REQUIRED[draft.kind] : []
  const missing = required.filter((f) => draft?.mapping[f] === undefined)
  const sample = (i?: number) => (i === undefined || !draft ? [] : draft.rows.slice(0, 3).map((r) => r[i]).filter((v) => v !== null && v !== ''))
  const preview = useMemo(() => draft?.rows.slice(0, 8) ?? [], [draft])
  if (!draft) return null
  const mappedCols = fields.filter((f) => draft.mapping[f] !== undefined)

  return (
    <Modal open={!!file} onClose={onClose} width={1040} title={<span className="flex items-center gap-2">열 맞추기 <span className="text-[13px] font-normal text-ink-3">{draft.name}</span></span>}
      footer={<>
        {missing.length > 0 && <span className="mr-auto flex items-center gap-1.5 text-[13px] text-warn"><CircleAlert size={14} />필수 열 {missing.map((m) => FIELD_LABEL[m]).join(', ')}을(를) 골라 주세요</span>}
        <Button onClick={onClose}>취소</Button>
        <Button variant="primary" disabled={draft.kind === 'unknown' || missing.length > 0} onClick={() => onApply({ ...draft, needsMapping: false, detectedBy: draft.detectedBy.includes('직접') ? draft.detectedBy : `${draft.detectedBy} → 직접 맞춤` })}><Check size={15} />적용</Button>
      </>}>
      <div className="grid grid-cols-[380px_1fr]">
        <div className="border-r border-line-soft p-5">
          <div className="text-[12px] font-semibold text-ink-3">1. 이 파일은 어떤 자료인가요?</div>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {KINDS.map((k) => (
              <button key={k} onClick={() => setDraft(remap(draft, k))}
                className={cx('rounded-[6px] border px-2.5 py-1.5 text-left text-[12px]', draft.kind === k ? 'border-brand bg-brand-soft font-semibold text-brand' : 'border-line hover:bg-bg')}>{KIND_LABEL[k]}</button>
            ))}
          </div>
          {draft.kind === 'history' && <p className="mt-2 text-[12px] text-ink-3">과거 전표는 거래 목록에 들어가지 않고, 이 고객의 “거래처 → 계정” 학습에만 쓰여요.</p>}

          <div className="mt-5 text-[12px] font-semibold text-ink-3">2. 열을 맞춰 주세요</div>
          <div className="mt-2 space-y-1.5">
            {draft.kind === 'unknown' && <p className="text-[13px] text-ink-3">먼저 자료 종류를 골라 주세요.</p>}
            {fields.map((f) => {
              const idx = draft.mapping[f]
              const req = required.includes(f)
              return (
                <div key={f} className="grid grid-cols-[92px_1fr] items-center gap-2" onMouseEnter={() => setHover(idx)} onMouseLeave={() => setHover(undefined)}>
                  <span className="text-[13px] font-medium">{FIELD_LABEL[f]}{req && <span className="text-err"> *</span>}</span>
                  <div>
                    <select value={idx ?? ''} onChange={(e) => setDraft({ ...draft, mapping: { ...draft.mapping, [f as Field]: e.target.value === '' ? undefined : Number(e.target.value) } })}
                      className={cx('h-8 w-full rounded-[6px] border bg-surface px-2 text-[13px] outline-none', idx === undefined && req ? 'border-warn' : 'border-line')}>
                      <option value="">— 없음 —</option>
                      {draft.headers.map((h, i) => <option key={i} value={i}>{h || `(${i + 1}열)`}</option>)}
                    </select>
                    {idx !== undefined && <div className="mt-0.5 truncate text-[11px] text-ink-3">예: {sample(idx).slice(0, 3).join(' · ') || '(빈 값)'}</div>}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        <div className="min-w-0 p-5">
          <div className="flex items-center justify-between">
            <div className="text-[12px] font-semibold text-ink-3">미리보기 · 처음 8행</div>
            <span className="text-[12px] text-ink-3">머리글 행: {draft.headerRow + 1}행 · 전체 {draft.rowCount}행</span>
          </div>
          <div className="mt-2 overflow-auto rounded-[8px] border border-line">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="bg-bg">
                  {draft.headers.map((h, i) => {
                    const f = mappedCols.find((x) => draft.mapping[x] === i)
                    return (
                      <th key={i} className={cx('whitespace-nowrap border-b border-line px-2 py-1.5 text-left font-medium', f ? 'bg-brand-soft text-brand' : 'text-ink-3', hover === i && 'ring-2 ring-inset ring-brand')}>
                        <div>{h || `(${i + 1}열)`}</div>
                        {f && <Badge tone="blue" className="mt-0.5">→ {FIELD_LABEL[f]}</Badge>}
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {preview.map((r, ri) => (
                  <tr key={ri} className="border-b border-line-soft last:border-0">
                    {draft.headers.map((_, i) => <td key={i} className={cx('num whitespace-nowrap px-2 py-1.5', mappedCols.some((x) => draft.mapping[x] === i) ? 'text-ink' : 'text-ink-3')}>{String(r[i] ?? '')}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[12px] text-ink-3">파란 열만 가져와요. 맞추지 않은 열은 무시돼요. 같은 형식의 파일은 다음에 자동으로 맞춰지도록 학습하는 기능은 아직 없어요.</p>
        </div>
      </div>
    </Modal>
  )
}
