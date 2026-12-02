import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FileSpreadsheet, Trash2, Columns3, CircleCheck, CircleAlert, CloudUpload, ArrowRight, Camera, BookOpen, Download, Lock } from 'lucide-react'
import type { Client, SourceKind, UploadedFile, Workspace } from '../../domain/types'
import { useStore } from '../../store/store'
import { KIND_LABEL } from '../../engine/detect'
import { processUpload } from '../../engine/autorun'
import { historySize } from '../../engine/history'
import { Badge, Button, Card, Dropzone, cx, toast } from '../../components/ui'
import MappingModal from './MappingModal'
import { demoFileList } from '../../demo'

interface Slot { key: string; label: string; kinds: SourceKind[]; hint: string }

export default function UploadStep({ ws, client, onNext }: { ws: Workspace; client: Client; onNext: () => void }) {
  const cfg = useStore((s) => s.config)
  const { updateFile, removeFile } = useStore()
  const hist = useStore((s) => s.history[client.id])
  const histMeta = useStore((s) => s.historyMeta[client.id])
  const [busy, setBusy] = useState(false)
  const [mapping, setMapping] = useState<UploadedFile | null>(null)
  const [demo, setDemo] = useState<string[]>([])
  useEffect(() => { demoFileList().then(setDemo).catch(() => {}) }, [])

  const slots: Slot[] = []
  if (cfg.intake.includes('hometax_invoice')) {
    slots.push({ key: 'is', label: '세금계산서 매출', kinds: ['invoice_sales'], hint: '홈택스 > 전자(세금)계산서 > 목록조회' })
    slots.push({ key: 'ip', label: '세금계산서 매입', kinds: ['invoice_purchase'], hint: '홈택스 > 전자(세금)계산서 > 목록조회' })
  }
  if (cfg.intake.includes('hometax_card') || cfg.intake.includes('card_company')) slots.push({ key: 'card', label: '카드 매입', kinds: ['card'], hint: cfg.intake.includes('card_company') ? '홈택스 사업용카드 또는 카드사 이용내역' : '홈택스 사업용카드 매입내역' })
  if (cfg.intake.includes('hometax_card')) slots.push({ key: 'cash', label: '현금영수증 매입', kinds: ['cash_receipt'], hint: '홈택스 현금영수증 매입내역' })
  if (cfg.intake.includes('bank')) slots.push({ key: 'bank', label: '통장 거래내역', kinds: ['bank'], hint: '인터넷뱅킹 엑셀/CSV' })

  // 파일을 넣으면 끝까지 자동으로 돌고, 결과(남은 일) 화면으로 바로 간다
  const onFiles = async (fs: File[]) => {
    setBusy(true)
    const { added, failed } = await processUpload(ws.id, fs)
    setBusy(false)
    failed.forEach((m) => toast(`읽지 못했어요 · ${m}`))
    if (added.length) onNext()
  }

  const addDemo = async (name: string) => {
    const { fetchDemoFile } = await import('../../demo')
    onFiles([await fetchDemoFile(name)])
  }

  const ready = ws.files.length > 0 && !ws.files.some((f) => f.needsMapping)

  return (
    <div className="mx-auto max-w-[1200px] space-y-5 px-8 py-6">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-2">
        {slots.map((s) => {
          const files = ws.files.filter((f) => s.kinds.includes(f.kind))
          const rows = files.reduce((n, f) => n + f.rowCount, 0)
          return (
            <div key={s.key} className={cx('rounded-[10px] border px-3 py-2.5', files.length ? 'border-ok/30 bg-ok-soft/50' : 'border-line bg-surface')}>
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold">{s.label}</span>
                {files.length ? <CircleCheck size={15} className="text-ok" /> : <span className="text-[11px] text-ink-3">미제출</span>}
              </div>
              <div className="mt-0.5 text-[11px] text-ink-3">{files.length ? <span className="num">파일 {files.length} · {rows}행</span> : s.hint}</div>
            </div>
          )
        })}
        {cfg.history === 'upload' && (
          <Link to={`/c/${client.id}`} className={cx('rounded-[10px] border px-3 py-2.5', hist ? 'border-ok/30 bg-ok-soft/50' : 'border-dashed border-line bg-surface hover:bg-bg')}>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-[13px] font-semibold"><BookOpen size={13} />과거 전표 학습</span>
              {hist ? <CircleCheck size={15} className="text-ok" /> : <span className="text-[11px] text-ink-3">없음</span>}
            </div>
            <div className="mt-0.5 text-[11px] text-ink-3">{hist ? <span className="num">거래처 {historySize(hist)}곳 · {histMeta?.lines ?? 0}줄</span> : '올리면 분류가 정확해져요'}</div>
          </Link>
        )}
        {cfg.intake.includes('receipt_photo') && (
          <div className="rounded-[10px] border border-dashed border-line bg-surface px-3 py-2.5 opacity-70">
            <div className="flex items-center justify-between"><span className="flex items-center gap-1 text-[13px] font-semibold"><Camera size={13} />영수증 사진</span><Badge>준비 중</Badge></div>
            <div className="mt-0.5 text-[11px] text-ink-3">로컬 OCR이 필요해요</div>
          </div>
        )}
      </div>

      <Dropzone onFiles={onFiles}>
        <div className="flex flex-col items-center text-center">
          <div className="grid h-12 w-12 place-items-center rounded-full bg-brand-soft text-brand"><CloudUpload size={22} /></div>
          <div className="mt-3 text-[15px] font-semibold">{busy ? '읽는 중…' : '이번 달 자료를 전부 끌어다 놓으세요'}</div>
          <div className="mt-1 text-[13px] text-ink-2">세금계산서·카드·현금영수증·통장·경비정리 파일을 한꺼번에 넣으면 정리·대조·분류까지 자동으로 끝내고, 사람이 볼 것만 남겨요.</div>
          <div className="mt-2 flex items-center gap-1 text-[12px] text-ink-3"><Lock size={12} />파일은 이 브라우저 안에서만 읽고, 어디에도 보내지 않아요</div>
          <Button variant="primary" className="mt-4">파일 고르기</Button>
        </div>
      </Dropzone>

      {ws.files.length > 0 && (
        <Card title={`올린 파일 ${ws.files.length}개`} action={ready && <Button variant="primary" size="sm" onClick={onNext}>다음 단계<ArrowRight size={14} /></Button>}>
          <table className="w-full text-[13px]">
            <thead><tr className="border-b border-line-soft text-left text-[12px] text-ink-3">
              <th className="px-4 h-8 font-medium">파일</th><th className="px-3 font-medium">판별 결과</th><th className="px-3 text-right font-medium">행</th><th className="px-3 font-medium">상태</th><th className="w-[170px]" />
            </tr></thead>
            <tbody>
              {ws.files.map((f) => (
                <tr key={f.id} className="border-b border-line-soft last:border-0">
                  <td className="px-4 h-12"><div className="flex items-center gap-2"><FileSpreadsheet size={16} className="shrink-0 text-ok" /><span className="truncate font-medium">{f.name}</span></div></td>
                  <td className="px-3"><div className="font-medium">{KIND_LABEL[f.kind]}</div><div className="text-[11px] text-ink-3">{f.detectedBy}</div></td>
                  <td className="num px-3 text-right">{f.rowCount}</td>
                  <td className="px-3">{f.needsMapping ? <Badge tone="amber"><CircleAlert size={11} />열 맞추기 필요</Badge> : <Badge tone="green"><CircleCheck size={11} />준비됨</Badge>}</td>
                  <td className="px-3 text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant={f.needsMapping ? 'primary' : 'secondary'} onClick={() => setMapping(f)}><Columns3 size={13} />열 맞추기</Button>
                      <Button size="sm" variant="ghost" onClick={() => { if (confirm(`${f.name} 파일을 뺄까요?

이 파일에서 나온 거래와 그 분류·확정이 같이 빠져요.`)) { removeFile(ws.id, f.id); toast(`${f.name}을(를) 뺐어요`) } }} title="이 파일 빼기"><Trash2 size={13} /></Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {demo.length > 0 && (
        <details className="rounded-[10px] border border-line bg-surface px-4 py-3 text-[13px]">
          <summary className="cursor-pointer font-medium text-ink-2">샘플 파일 (가짜 데이터) — 내려받아 끌어다 놓아 보거나, 바로 넣기</summary>
          <ul className="mt-2 grid grid-cols-2 gap-1">
            {demo.map((n) => (
              <li key={n} className="flex items-center gap-2">
                <a className="flex items-center gap-1 text-brand hover:underline" href={`${import.meta.env.BASE_URL}demo/${encodeURIComponent(n)}`} download={n}><Download size={12} />{n}</a>
                <button className="text-[12px] text-ink-3 hover:text-ink" onClick={() => addDemo(n)}>바로 넣기</button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <MappingModal file={mapping} onClose={() => setMapping(null)} onApply={(f) => { updateFile(ws.id, f); setMapping(null); toast(f.kind === 'history' ? '과거 전표를 학습했어요' : '열을 맞췄어요. 거래 목록을 다시 만들었어요') }} />
    </div>
  )
}
