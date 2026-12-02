import { useMemo, useState } from 'react'

import { CircleCheck, CircleAlert, Download, Loader2, Sparkles, FileWarning, RotateCw, Lock } from 'lucide-react'
import type { Client, UploadedFile, Workspace } from '../../domain/types'
import { useStore } from '../../store/store'
import { useRunStore } from '../../store/runStore'
import { askAi, runAi } from '../../engine/autorun'
import { summarize } from '../../engine/pipeline'
import { buildJournal } from '../../engine/journal'
import { exportJournal, FORMATS } from '../../engine/export'
import { KIND_LABEL } from '../../engine/detect'
import { Button, cx, toast } from '../../components/ui'
import MappingModal from './MappingModal'

/** 파일을 넣은 뒤 바로 보이는 화면 맨 위: 얼마나 끝났는지, 사람이 볼 게 뭔지, 전표 받기 */
export default function ResultSummary({ ws, client }: { ws: Workspace; client: Client }) {
  const cfg = useStore((s) => s.config)
  const { updateFile, markExported } = useStore()
  const run = useRunStore((s) => s.runs[ws.id])
  const [mapping, setMapping] = useState<UploadedFile | null>(null)

  const s = useMemo(() => summarize(ws.txns), [ws.txns])

  const blocked = ws.files.filter((f) => f.needsMapping)
  const guessed = ws.files.filter((f) => !f.needsMapping && f.detectedBy.includes('확인 필요'))
  const pct = s.total ? Math.round((s.done / s.total) * 100) : 0

  const download = () => {
    const { entries } = buildJournal(ws.txns, cfg)
    exportJournal(entries, cfg.program, client, ws.period)
    markExported(ws.id)
    toast(`${FORMATS[cfg.program].label} 형식으로 전표 ${entries.length}건을 내려받았어요`)
  }

  const aiOn = cfg.aiMode !== 'rules_only'
  const ask = async () => { if ((await askAi(ws.id)) === 'manual') toast('이 PC의 Claude 연결이 없어요. 아래 표의 "AI에게 맡기기"에서 파일로 주고받을 수 있어요') }
  return (
    <div className="mx-auto max-w-[1200px] px-8 pt-6">
      <div className="rounded-[12px] border border-line bg-surface p-5">
        <div className="flex items-start gap-6">
          <div className="min-w-0 flex-1">
            <div className="text-[13px] text-ink-3">자동 처리 결과</div>
            <div className="mt-1 text-[22px] font-bold tracking-[-0.02em]">
              {s.total === 0 ? '아직 거래가 없어요'
                : s.review === 0 ? <span className="text-ok">{s.total}건 모두 처리됐어요</span>
                  : <>{s.total}건 중 <span className="text-brand num">{s.done}건</span> 처리 · <span className="text-warn">남은 {s.review}건</span>만 봐 주세요</>}
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-line-soft"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} /></div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
              {s.matched > 0 && <span>대조로 정리 <b className="num">{s.matched}</b></span>}
              {s.history > 0 && <span>과거 전표대로 <b className="num">{s.history}</b></span>}
              {s.rules > 0 && <span>규칙으로 <b className="num">{s.rules}</b></span>}
              {s.ai > 0 && <span className="text-ai">AI로 <b className="num">{s.ai}</b></span>}
              {s.aiChecked > 0 && <span className="text-ai">그중 AI가 따로 같은 답 <b className="num">{s.aiChecked}</b></span>}
              {s.manual > 0 && <span>직접 정함 <b className="num">{s.manual}</b></span>}
              {s.excluded > 0 && <span className="text-ink-3">중복·카드대금 등 제외 <b className="num">{s.excluded}</b></span>}
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <Button variant={s.review === 0 ? 'primary' : 'secondary'} size="lg" disabled={!s.total} onClick={download}>
              <Download size={16} />{s.review === 0 ? '전표 엑셀 받기' : '지금 상태로 전표 받기'}
            </Button>
            <span className="text-[11px] text-ink-3">{FORMATS[cfg.program].label} 형식{FORMATS[cfg.program].verified ? '' : ' · 양식 미검증'}{s.review > 0 ? ` · 미확인 ${s.review}건은 추천대로 들어가요` : ''}</span>
          </div>
        </div>

        {/* AI 진행 상황 */}
        {aiOn && run && (
          <div className={cx('mt-4 flex items-center gap-2 rounded-[8px] px-3 py-2 text-[13px]',
            run.state === 'running' ? 'bg-ai-soft text-ai' : run.state === 'error' ? 'bg-err-soft text-err' : 'bg-line-soft text-ink-2')}>
            {run.state === 'running' ? <Loader2 size={15} className="animate-spin" /> : run.state === 'error' ? <CircleAlert size={15} /> : <Sparkles size={15} />}
            <span className="flex-1">{run.message}</span>
            {run.state !== 'running' && s.review > 0 && <Button size="sm" variant="ai" onClick={() => runAi(ws.id)}><RotateCw size={13} />남은 것 AI에게 다시</Button>}
          </div>
        )}
        {aiOn && !run && s.review > 0 && (
          <div className="mt-4 flex items-center gap-2 rounded-[8px] bg-line-soft px-3 py-2 text-[13px] text-ink-2">
            <Sparkles size={15} className="text-ai" /><span className="flex-1">남은 {s.review}건을 AI에게 먼저 보여 줄 수 있어요</span>
            <Button size="sm" variant="ai" onClick={ask}><Sparkles size={13} />AI에게 맡기기</Button>
          </div>
        )}
        {!aiOn && s.review > 0 && (
          <div className="mt-4 flex items-center gap-2 rounded-[8px] bg-line-soft px-3 py-2 text-[13px] text-ink-2">
            <Lock size={15} className="text-ink-3" /><span className="flex-1">AI는 안 썼어요 (규칙만). 남은 {s.review}건을 이 PC의 Claude 구독에 보여 주면 더 줄어들 수 있어요 · 사람 이름·번호는 가려요</span>
            <Button size="sm" variant="ai" onClick={ask}><Sparkles size={13} />Claude로 남은 {s.review}건 보기</Button>
          </div>
        )}

        {/* 파일 확인 */}
        {(blocked.length > 0 || guessed.length > 0) && (
          <div className="mt-4 space-y-1.5">
            {[...blocked, ...guessed].map((f) => (
              <div key={f.id} className={cx('flex items-center gap-2 rounded-[8px] px-3 py-2 text-[13px]', f.needsMapping ? 'bg-warn-soft' : 'bg-bg')}>
                <FileWarning size={15} className={f.needsMapping ? 'text-warn' : 'text-ink-3'} />
                <span className="font-medium">{f.name}</span>
                <span className="text-ink-2">{f.needsMapping ? '· 어떤 자료인지 몰라서 아직 처리하지 않았어요' : `· ${KIND_LABEL[f.kind]}(으)로 보고 처리했어요. 맞는지 확인해 주세요`}</span>
                <Button size="sm" className="ml-auto" variant={f.needsMapping ? 'primary' : 'secondary'} onClick={() => setMapping(f)}>{f.needsMapping ? '종류 고르기' : '바꾸기'}</Button>
              </div>
            ))}
          </div>
        )}
        {s.total > 0 && s.review === 0 && !blocked.length && (
          <div className="mt-3 flex items-center gap-1.5 text-[13px] text-ok"><CircleCheck size={15} />사람이 확인할 거래가 없어요{ws.exportedAt ? ' · 전표를 이미 받았어요' : ''}</div>
        )}
      </div>

      <MappingModal file={mapping} onClose={() => setMapping(null)} onApply={(f) => {
        updateFile(ws.id, { ...f, detectedBy: f.detectedBy.replace('(확인 필요)', '').trim() })
        setMapping(null)
        toast(`${f.name}: ${KIND_LABEL[f.kind]}(으)로 다시 처리했어요`)
        void runAi(ws.id)
      }} />
    </div>
  )
}
