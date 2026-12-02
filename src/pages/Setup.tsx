import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, CircleHelp, X, Pencil } from 'lucide-react'
import { useStore, DEFAULT_CONFIG } from '../store/store'
import { QUESTIONS, STEPS, getPath, setPath, optionLabel, type OptValue, type Question } from '../domain/questions'
import type { FirmConfig } from '../domain/types'
import { Badge, Button, Kbd, cx } from '../components/ui'

const KEYS = 'ABCDEFGH'
const UNKNOWN = '__unknown__'

type Answers = Record<string, OptValue | OptValue[] | typeof UNKNOWN>

function initialAnswers(cfg: FirmConfig): Answers {
  const a: Answers = {}
  for (const q of QUESTIONS) a[q.id] = cfg.unknowns.includes(q.id) && cfg.configuredBy !== 'default' ? UNKNOWN : (getPath(cfg, q.path) as OptValue | OptValue[])
  return a
}

export default function Setup() {
  const nav = useNavigate()
  const cfg = useStore((s) => s.config)
  const setConfig = useStore((s) => s.setConfig)
  const [params] = useSearchParams()
  const [i, setI] = useState(() => Math.max(0, QUESTIONS.findIndex((x) => x.id === params.get('q'))))
  const [answers, setAnswers] = useState<Answers>(() => initialAnswers(cfg))
  const [touched, setTouched] = useState<Set<string>>(new Set())
  const done = i >= QUESTIONS.length
  const q = QUESTIONS[i]

  const choose = useCallback((q: Question, v: OptValue | typeof UNKNOWN) => {
    setTouched((t) => new Set(t).add(q.id))
    setAnswers((a) => {
      if (v === UNKNOWN) return { ...a, [q.id]: UNKNOWN }
      if (q.type === 'single') return { ...a, [q.id]: v }
      const cur = Array.isArray(a[q.id]) ? (a[q.id] as OptValue[]) : []
      return { ...a, [q.id]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] }
    })
  }, [])

  const canNext = !q || answers[q.id] === UNKNOWN || (q.type === 'single' ? answers[q.id] !== undefined : (answers[q.id] as OptValue[]).length > 0)
  const next = useCallback(() => {
    if (!canNext) return
    // 한 번도 고르지 않고 넘어가면 기본값(추천) 그대로
    setTouched((t) => new Set(t).add(q?.id ?? ''))
    setI((x) => x + 1)
  }, [canNext, q])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (done) return
      if (e.key === 'Enter') { e.preventDefault(); next() }
      else if (e.key === 'Backspace' || (e.key === 'ArrowLeft' && e.altKey)) setI((x) => Math.max(0, x - 1))
      else if (e.key === '?' || e.key === '/' || e.key === '0') choose(q, UNKNOWN)
      else {
        const k = KEYS.indexOf(e.key.toUpperCase())
        if (k >= 0 && q.options[k]) choose(q, q.options[k].value)
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [q, done, next, choose])

  const finish = () => {
    let c: FirmConfig = structuredClone({ ...DEFAULT_CONFIG, localLlm: cfg.localLlm })
    const unknowns: string[] = []
    for (const q of QUESTIONS) {
      const a = answers[q.id]
      if (a === UNKNOWN) { unknowns.push(q.id); c = setPath(c, q.path, q.default) }
      else c = setPath(c, q.path, a)
    }
    c.unknowns = unknowns
    c.configuredBy = 'wizard'
    setConfig(c)
    nav('/settings?saved=1')
  }

  const progress = Math.min(i, QUESTIONS.length) / QUESTIONS.length

  return (
    <div className="flex min-h-full flex-col bg-surface">
      <header className="flex items-center justify-between border-b border-line px-6 h-14">
        <div className="flex items-center gap-3">
          <div className="grid h-7 w-7 place-items-center rounded-[7px] bg-brand text-[13px] font-bold text-white">기</div>
          <span className="text-[14px] font-semibold">사무소 초기 설정</span>
          <span className="num text-[13px] text-ink-3">{Math.min(i + 1, QUESTIONS.length)} / {QUESTIONS.length}</span>
        </div>
        <Button variant="ghost" onClick={() => nav(-1)}><X size={16} />닫기</Button>
      </header>
      <div className="h-1 bg-line-soft"><div className="h-full bg-brand transition-all" style={{ width: `${progress * 100}%` }} /></div>

      <div className="mx-auto grid w-full max-w-[1080px] flex-1 grid-cols-[1fr_300px] gap-10 px-8 py-10">
        {!done ? (
          <div key={q.id}>
            <div className="mb-3 flex items-center gap-2">
              <Badge tone="blue">{STEPS.find((s) => s.id === q.step)?.label}</Badge>
              <span className="text-[12px] text-ink-3">{STEPS.find((s) => s.id === q.step)?.desc}</span>
            </div>
            <h1 className="text-[26px] font-bold leading-snug tracking-[-0.02em]">{q.title}</h1>
            <p className="mt-2 text-[15px] text-ink-2">{q.help}</p>
            {q.type === 'multi' && <p className="mt-1 text-[13px] text-ink-3">여러 개 고를 수 있어요.</p>}

            <div className="mt-7 grid max-w-[620px] gap-2">
              {q.options.map((o, k) => {
                const a = answers[q.id]
                const on = Array.isArray(a) ? a.includes(o.value) : a === o.value
                return (
                  <button key={String(o.value)} onClick={() => choose(q, o.value)}
                    className={cx('group flex items-center gap-3 rounded-[10px] border px-4 py-3 text-left transition-all',
                      on ? 'border-brand bg-brand-soft ring-1 ring-brand' : 'border-line hover:border-ink-3 hover:bg-bg')}>
                    <span className={cx('grid h-6 w-6 shrink-0 place-items-center rounded-[5px] border text-[12px] font-bold', on ? 'border-brand bg-brand text-white' : 'border-line bg-surface text-ink-3')}>
                      {on ? <Check size={14} strokeWidth={3} /> : KEYS[k]}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-[15px] font-semibold">{o.label}{o.recommended && <Badge tone="green">추천</Badge>}</span>
                      {o.desc && <span className="mt-0.5 block text-[13px] text-ink-2">{o.desc}</span>}
                    </span>
                  </button>
                )
              })}
              <button onClick={() => choose(q, UNKNOWN)}
                className={cx('mt-1 flex items-center gap-3 rounded-[10px] border border-dashed px-4 py-3 text-left transition-all',
                  answers[q.id] === UNKNOWN ? 'border-warn bg-warn-soft' : 'border-line hover:bg-bg')}>
                <span className={cx('grid h-6 w-6 shrink-0 place-items-center rounded-[5px] border text-[12px] font-bold', answers[q.id] === UNKNOWN ? 'border-warn bg-warn text-white' : 'border-line text-ink-3')}>?</span>
                <span>
                  <span className="text-[15px] font-semibold">잘 모르겠어요</span>
                  <span className="mt-0.5 block text-[13px] text-ink-2">추천 기본값({optionLabel(q.id, q.default)})으로 두고, 나중에 세무사님께 확인할 목록에 넣어요.</span>
                </span>
              </button>
            </div>

            <div className="mt-8 flex items-center gap-3">
              <Button variant="primary" size="lg" onClick={next} disabled={!canNext}>다음<ArrowRight size={16} /></Button>
              <span className="flex items-center gap-1.5 text-[12px] text-ink-3"><Kbd>Enter</Kbd> 다음 · <Kbd>A</Kbd>~<Kbd>{KEYS[q.options.length - 1]}</Kbd> 선택 · <Kbd>?</Kbd> 모름</span>
              {i > 0 && <Button variant="ghost" className="ml-auto" onClick={() => setI(i - 1)}><ArrowLeft size={16} />이전</Button>}
            </div>
            <details className="mt-10 max-w-[620px] rounded-[8px] bg-bg px-4 py-3 text-[13px] text-ink-2">
              <summary className="cursor-pointer font-medium text-ink-2"><CircleHelp size={13} className="mr-1 inline" />왜 묻나요?</summary>
              <p className="mt-2 leading-relaxed">{q.askWhy}</p>
            </details>
          </div>
        ) : (
          <Summary answers={answers} onEdit={setI} onFinish={finish} />
        )}

        <PipelinePreview answers={answers} current={done ? undefined : q.step} touched={touched} onJump={setI} currentIdx={i} />
      </div>
    </div>
  )
}

function PipelinePreview({ answers, current, onJump, currentIdx }: { answers: Answers; current?: string; touched: Set<string>; onJump: (i: number) => void; currentIdx: number }) {
  const scope = answers.automationScope === UNKNOWN ? (QUESTIONS.find((q) => q.id === 'automationScope')!.default as string[]) : (answers.automationScope as string[])
  const on = (id: string) => (id === 'normalize' ? scope.includes('collect') : id === 'review' ? true : scope.includes(id))
  return (
    <aside className="sticky top-6 self-start">
      <div className="text-[12px] font-semibold text-ink-3">기장 파이프라인</div>
      <ol className="mt-3 space-y-1">
        {STEPS.map((s) => {
          const qs = QUESTIONS.map((q, idx) => ({ q, idx })).filter((x) => x.q.step === s.id)
          return (
            <li key={s.id} className={cx('rounded-[8px] border px-3 py-2', current === s.id ? 'border-brand bg-brand-soft' : 'border-transparent')}>
              <div className="flex items-center justify-between">
                <span className={cx('text-[13px] font-semibold', on(s.id) ? 'text-ink' : 'text-ink-3 line-through')}>{s.label}</span>
                {on(s.id) ? <Badge tone="green">자동</Badge> : <Badge>사람</Badge>}
              </div>
              {qs.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {qs.map(({ q, idx }) => (
                    <button key={q.id} onClick={() => onJump(idx)} title={q.title}
                      className={cx('rounded px-1.5 text-[11px] font-medium', idx === currentIdx ? 'bg-brand text-white' : answers[q.id] === UNKNOWN ? 'bg-warn-soft text-warn' : idx < currentIdx ? 'bg-line-soft text-ink-2' : 'text-ink-3')}>
                      {q.title.replace(/[?？].*$/, '').slice(0, 12)}
                    </button>
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </aside>
  )
}

function Summary({ answers, onEdit, onFinish }: { answers: Answers; onEdit: (i: number) => void; onFinish: () => void }) {
  const unknown = useMemo(() => QUESTIONS.filter((q) => answers[q.id] === UNKNOWN), [answers])
  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">이렇게 설정할게요</h1>
      <p className="mt-2 text-[15px] text-ink-2">
        {unknown.length ? <>모르는 항목 <b className="text-warn">{unknown.length}개</b>는 추천 기본값으로 두고 “확인 필요”로 표시해요.</> : '모든 항목이 정해졌어요.'}
      </p>
      <div className="mt-6 max-w-[620px] divide-y divide-line-soft rounded-[10px] border border-line">
        {QUESTIONS.map((q, idx) => (
          <div key={q.id} className="flex items-center gap-3 px-4 py-2.5">
            <span className="w-[200px] shrink-0 text-[13px] text-ink-2">{q.title.replace(/[?？]$/, '')}</span>
            <span className="min-w-0 flex-1 text-[13px] font-semibold">
              {answers[q.id] === UNKNOWN ? <><Badge tone="amber">모름</Badge> <span className="font-normal text-ink-2">기본값: {optionLabel(q.id, q.default)}</span></> : optionLabel(q.id, answers[q.id])}
            </span>
            <button onClick={() => onEdit(idx)} className="rounded p-1 text-ink-3 hover:bg-line-soft hover:text-ink"><Pencil size={14} /></button>
          </div>
        ))}
      </div>
      <div className="mt-6 flex gap-2">
        <Button variant="primary" size="lg" onClick={onFinish}><Check size={16} />저장하고 시작하기</Button>
        <Button size="lg" onClick={() => onEdit(0)}>처음부터 다시</Button>
      </div>
    </div>
  )
}
