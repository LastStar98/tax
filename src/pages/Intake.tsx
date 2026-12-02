import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CloudUpload, FileSpreadsheet, Play, X, Lock, Building2, BookOpen, Loader2, CircleCheck, Circle, ArrowRight, CircleAlert, Sparkles } from 'lucide-react'
import type { AiMode, Industry, UploadedFile } from '../domain/types'
import { useStore, wsKey } from '../store/store'
import { ingestFile, KIND_LABEL } from '../engine/detect'
import { detectClient, findClient } from '../engine/intake'
import { runAi } from '../engine/autorun'
import { summarize } from '../engine/pipeline'
import { useRunStore, type IntakeJob } from '../store/runStore'
import { periodLabel } from '../engine/util'
import { ENTITY_LABEL, INDUSTRY_LABEL, VAT_LABEL } from '../domain/questions'
import { Button, Dropzone, cx, toast } from '../components/ui'

/**
 * 첫 화면의 "자료 넣고 정리 시작".
 * 파일을 넣으면 누구의 언제 자료인지 알아내 보여 주고, 버튼 하나로 고객사 만들기 → 정리 → 대조 → 분류 → AI 까지 끝낸다.
 */
const AI_CHOICES: { value: AiMode; label: string }[] = [
  { value: 'rules_only', label: '안 씀 (규칙만)' },
  { value: 'claude_masked', label: 'Claude · 이름·번호 가림' },
  { value: 'claude_subscription', label: 'Claude · 원본 그대로' },
]

export default function Intake({ big }: { big: boolean }) {
  const nav = useNavigate()
  const cfg = useStore((s) => s.config)
  const clients = useStore((s) => s.clients)
  const [staged, setStaged] = useState<UploadedFile[]>([])
  const [reading, setReading] = useState(false)
  const [starting, setStarting] = useState(false)
  const [edit, setEdit] = useState<{ name?: string; industry?: Industry }>({})
  const job = useRunStore((s) => s.intake)
  const setJob = useRunStore((s) => s.setIntake)

  const det = useMemo(() => (staged.length ? detectClient(staged, cfg) : null), [staged, cfg])
  const name = edit.name ?? det?.name ?? ''
  const industry = edit.industry ?? det?.industry ?? 'general'
  const existing = det ? findClient(clients, { bizNo: det.bizNo, name }) : undefined
  const hist = staged.filter((f) => f.kind === 'history')
  const work = staged.filter((f) => f.kind !== 'history')
  const rows = work.reduce((n, f) => n + f.rowCount, 0)

  const onFiles = async (fs: File[]) => {
    setReading(true)
    const ok: UploadedFile[] = []
    for (const f of fs) {
      if (staged.some((s) => s.name === f.name)) continue
      try { ok.push(await ingestFile(f)) } catch (e) { toast(`${f.name}: 읽지 못했어요 (${(e as Error).message})`) }
    }
    setStaged((s) => [...s, ...ok])
    setReading(false)
  }

  const start = async () => {
    if (!det || !name.trim()) return
    setStarting(true)
    const s = useStore.getState()
    const client = existing ?? s.addClient({ name: name.trim(), bizNo: det.bizNo, industry, entityType: det.entityType, vatType: industry === 'clinic' ? 'exempt' : det.vatType })
    const wsId = useStore.getState().ensureWorkspace(client.id, det.period)
    const st = useStore.getState()
    const already = new Set([...(st.workspaces[wsKey(client.id, det.period)]?.files.map((f) => f.name) ?? []), ...(st.historyMeta[client.id]?.files ?? [])])
    const fresh = staged.filter((f) => !already.has(f.name))
    useStore.getState().addFiles(wsId, fresh)
    const ws = useStore.getState().workspaces[wsId]
    setJob({
      wsId, clientId: client.id, period: det.period, name: client.name, isNew: !existing,
      files: fresh.length, skipped: staged.length - fresh.length, rows: fresh.filter((f) => f.kind !== 'history').reduce((n, f) => n + f.rowCount, 0),
      histRows: fresh.filter((f) => f.kind === 'history').reduce((n, f) => n + f.rowCount, 0),
      first: summarize(ws?.txns ?? []), matched: (ws?.txns ?? []).filter((t) => t.match).length, aiOn: cfg.aiMode !== 'rules_only',
    })
    setStaged([]); setEdit({}); setStarting(false)
    void runAi(wsId)
  }

  if (job) return <Progress job={job} onClose={() => setJob(null)} onOpen={() => nav(`/w/${job.clientId}/${job.period}/review`)} />

  return (
    <section className={cx('rounded-[12px] border bg-surface', staged.length ? 'border-brand/40' : 'border-line')}>
      {!staged.length ? (
        <Dropzone onFiles={onFiles}>
          <div className={cx('flex flex-col items-center text-center', big ? 'py-10' : 'py-2')}>
            <div className="grid h-12 w-12 place-items-center rounded-full bg-brand-soft text-brand">{reading ? <Loader2 size={22} className="animate-spin" /> : <CloudUpload size={22} />}</div>
            <div className="mt-3 text-[16px] font-bold">{reading ? '읽는 중…' : '고객사 한 곳의 한 달 자료를 전부 끌어다 놓으세요'}</div>
            <div className="mt-1 text-[13px] text-ink-2">홈택스 세금계산서·계산서·카드·현금영수증, 통장, 고객이 정리한 엑셀, (있으면) 과거 전표까지 한꺼번에.</div>
            <div className="mt-1 text-[13px] text-ink-2">어느 고객사의 몇 월 자료인지는 파일에서 알아내요. 고객사를 미리 만들 필요 없어요.</div>
            <div className="mt-2 flex items-center gap-1 text-[12px] text-ink-3"><Lock size={12} />파일은 이 브라우저 안에서만 읽어요</div>
            <Button variant="primary" className="mt-4">파일 고르기</Button>
          </div>
        </Dropzone>
      ) : (
        <div className="p-5">
          <div className="flex items-start gap-5">
            <div className="min-w-0 flex-1">
              <div className="text-[13px] text-ink-3">이 자료는</div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Building2 size={18} className="text-brand" />
                <input value={name} onChange={(e) => setEdit((x) => ({ ...x, name: e.target.value }))} placeholder="고객사 이름 (파일에서 못 찾았어요)"
                  className={cx('h-9 min-w-[220px] rounded-[6px] border px-2 text-[18px] font-bold outline-none focus:border-brand', name ? 'border-transparent hover:border-line' : 'border-warn')} />
                <span className="text-[13px] text-ink-3">{det?.bizNo ? `${det.bizNo.slice(0, 3)}-${det.bizNo.slice(3, 5)}-${det.bizNo.slice(5)}` : ''}</span>
                <span className="text-[18px] font-bold">· {det && periodLabel(det.period)} 자료</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
                <select value={industry} onChange={(e) => setEdit((x) => ({ ...x, industry: e.target.value as Industry }))} className="h-7 rounded-[6px] border border-line bg-surface px-1.5 text-[13px]">
                  {Object.entries(INDUSTRY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <span>{det && ENTITY_LABEL[det.entityType]} · {det && VAT_LABEL[industry === 'clinic' ? 'exempt' : det.vatType]}</span>
                <span className={cx('rounded-full px-2 py-0.5 text-[12px] font-semibold', existing ? 'bg-line-soft text-ink-2' : 'bg-brand-soft text-brand')}>{existing ? '기존 고객사' : '새 고객사로 추가돼요'}</span>
              </div>
              {det && det.why.length > 0 && <div className="mt-1 text-[11px] text-ink-3">알아낸 근거: {det.why.join(' · ')}</div>}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-2">
              <Button variant="primary" size="lg" disabled={!name.trim() || starting || !work.length} onClick={start}>
                {starting ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}정리 시작
              </Button>
              <label className="flex items-center gap-1.5 text-[12px] text-ink-2">AI
                <select value={cfg.aiMode} onChange={(e) => useStore.getState().setConfig({ ...cfg, aiMode: e.target.value as AiMode })}
                  className="h-7 rounded-[6px] border border-line bg-surface px-1.5 text-[12px]">
                  {AI_CHOICES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  {!AI_CHOICES.some((o) => o.value === cfg.aiMode) && <option value={cfg.aiMode}>{cfg.aiMode}</option>}
                </select>
              </label>
              <span className="text-[11px] text-ink-3">{cfg.aiMode === 'rules_only' ? '정리 · 대조 · 분류까지 한 번에' : '남은 건 AI가 한 번 더 봐요 (1~2분)'}</span>
            </div>
          </div>

          <div className="mt-4 rounded-[10px] border border-line-soft">
            <div className="flex items-center justify-between border-b border-line-soft px-3 h-9 text-[12px] text-ink-3">
              <span>파일 {staged.length}개 · 거래 자료 {rows}행{hist.length ? ` · 과거 전표 ${hist.length}개(학습용)` : ''}</span>
              <Dropzone onFiles={onFiles} compact><span className="cursor-pointer text-brand hover:underline">+ 파일 더 넣기</span></Dropzone>
            </div>
            {staged.map((f) => (
              <div key={f.id} className="flex items-center gap-2 border-b border-line-soft px-3 h-9 text-[13px] last:border-0">
                {f.kind === 'history' ? <BookOpen size={14} className="text-ai" /> : <FileSpreadsheet size={14} className="text-ok" />}
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                <span className={cx('text-[12px]', f.needsMapping ? 'text-warn' : f.detectedBy.includes('확인 필요') ? 'text-ink-2' : 'text-ink-3')}>
                  {f.needsMapping ? '종류를 못 알아봤어요 (정리 후 고를 수 있어요)' : `${KIND_LABEL[f.kind]}${f.detectedBy.includes('확인 필요') ? ' (추정)' : ''}`}
                </span>
                <button className="text-ink-3 hover:text-ink" onClick={() => setStaged((s) => s.filter((x) => x.id !== f.id))} title="빼기"><X size={14} /></button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

type Job = IntakeJob

/** 정리 시작을 누른 뒤: 화면은 그대로 두고, 이 상자 안에서 단계가 하나씩 끝나는 걸 보여 준다 */
function Progress({ job, onClose, onOpen }: { job: Job; onClose: () => void; onOpen: () => void }) {
  const txns = useStore((s) => s.workspaces[job.wsId]?.txns)
  const run = useRunStore((s) => s.runs[job.wsId])
  const now = useMemo(() => summarize(txns ?? []), [txns])
  const aiBusy = job.aiOn && (!run || run.state === 'running')
  const pct = now.total ? Math.round((now.done / now.total) * 100) : 0
  const f = job.first
  const aiNow = () => {
    const st = useStore.getState()
    if (st.config.aiMode === 'rules_only') st.setConfig({ ...st.config, aiMode: 'claude_masked' })
    useRunStore.getState().setIntake({ ...job, aiOn: true, aiCount: now.review })
    void runAi(job.wsId)
  }
  const steps: { label: string; detail: string }[] = [
    { label: '파일 읽기', detail: `${job.files}개 · 거래 ${job.rows}행${job.histRows ? ` · 과거 전표 ${job.histRows}줄 읽고 거래처별 계정 익힘` : ''}${job.skipped ? ` · 이미 넣은 ${job.skipped}개 건너뜀` : ''}` },
    { label: job.isNew ? '고객사 추가' : '고객사 찾음', detail: `${job.name} · ${periodLabel(job.period)}${job.isNew ? ' (새로 만들었어요)' : ' (기존 고객사에 이어 붙였어요)'}` },
    { label: '서로 맞춰 보기 (대조)', detail: job.matched ? `통장 출금 ↔ 카드대금·세금계산서 대금 ${job.matched}건 짝 맞춤${f.excluded ? ` · 그중 ${f.excluded}건은 두 번 잡히지 않게 전표에서 뺌` : ''}` : '맞춰 볼 짝이 없었어요' },
    { label: '계정 분류', detail: `과거 전표대로 ${f.history}건 · 규칙으로 ${f.rules}건 → ${f.total}건 중 ${f.done}건 확정, ${f.review}건 남음` },
  ]

  return (
    <section className="rounded-[12px] border border-brand/40 bg-surface p-5">
      <div className="flex items-center gap-2 text-[13px] text-ink-3"><Building2 size={15} className="text-brand" /><b className="text-ink">{job.name}</b> · {periodLabel(job.period)} 자료 {aiBusy ? '정리 중…' : '정리 끝'}</div>

      <div className="mt-3 flex items-end gap-4">
        <div className="min-w-0 flex-1">
          <div className="text-[22px] font-bold tracking-[-0.02em]">
            {now.review === 0 ? <span className="text-ok">{now.total}건 모두 처리됐어요</span>
              : <>{now.total}건 중 <span className="num text-brand">{now.done}건</span> 처리 <span className="num text-[16px] text-ink-3">({pct}%)</span> · <span className="text-warn">남은 {now.review}건</span></>}
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-line-soft">
            <div className={cx('h-full rounded-full transition-all duration-700', now.review === 0 ? 'bg-ok' : 'bg-brand')} style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-1.5 text-[12px] text-ink-2">
            {aiBusy ? 'AI가 남은 걸 보는 중이에요. 끝나면 숫자가 여기서 바로 바뀌어요. 기다리지 않고 먼저 확인하러 가도 돼요.'
              : now.review ? '남은 건 확신이 낮거나 근거가 없는 거래예요. 추천 계정이 달려 있어서 맞으면 Enter 한 번으로 확정돼요.' : '전표를 바로 받을 수 있어요.'}
            {!job.aiOn && now.review > 0 && ' 아래에서 AI에게 맡기면 더 줄어들 수 있어요.'}
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button size="lg" onClick={onClose}>다른 자료 넣기</Button>
          <Button variant="primary" size="lg" onClick={onOpen}>{now.review ? `남은 ${now.review}건 확인하기` : '결과 보기'}<ArrowRight size={16} /></Button>
        </div>
      </div>

      <ol className="mt-4 space-y-2.5 border-t border-line-soft pt-4">
        {steps.map((st) => (
          <Step key={st.label} state="done" label={st.label} detail={st.detail} />
        ))}
        {job.aiOn ? (
          <Step state={!run || run.state === 'running' ? 'busy' : run.state === 'error' ? 'error' : 'done'}
            label={`남은 ${job.aiCount ?? f.review}건 AI가 한 번 더 보기`} detail={run?.message ?? '시작하는 중…'} />
        ) : now.review > 0 && (
          <li className="flex items-start gap-2.5">
            <span className="mt-0.5"><Circle size={18} className="text-line" /></span>
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-semibold text-ink-3">AI는 안 썼어요 (규칙만)</div>
              <div className="text-[12px] text-ink-2">남은 {now.review}건을 이 PC의 Claude 구독에 보여 주면 더 줄어들 수 있어요. 사람 이름·계좌·카드번호는 가리고 보내요. 보통 1분 안팎.</div>
              <Button variant="primary" size="sm" className="mt-2" onClick={aiNow}><Sparkles size={14} />Claude로 남은 {now.review}건 보기</Button>
            </div>
          </li>
        )}
      </ol>

    </section>
  )
}

function Step({ state, label, detail }: { state: 'done' | 'busy' | 'wait' | 'error'; label: string; detail: string }) {
  return (
    <li className="flex items-start gap-2.5">
      <span className="mt-0.5">
        {state === 'done' ? <CircleCheck size={18} className="text-ok" />
          : state === 'busy' ? <Loader2 size={18} className="animate-spin text-brand" />
            : state === 'error' ? <CircleAlert size={18} className="text-warn" />
              : <Circle size={18} className="text-line" />}
      </span>
      <div className="min-w-0">
        <div className={cx('text-[14px] font-semibold', state === 'wait' && 'text-ink-3')}>{label}</div>
        {detail && <div className="text-[12px] text-ink-2">{detail}</div>}
      </div>
    </li>
  )
}
