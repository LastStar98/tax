import { Link, useSearchParams } from 'react-router-dom'
import { Wand2, Download, Upload, RotateCcw, Trash2, CircleCheck, Monitor, ArrowRight, FileJson, Sparkles, Cpu, Lock } from 'lucide-react'
import { useStore } from '../store/store'
import { QUESTIONS, STEPS, getPath, optionLabel } from '../domain/questions'
import { downloadJson } from '../engine/ai'
import type { FirmConfig } from '../domain/types'
import { Badge, Button, Card, Dropzone, cx, toast } from '../components/ui'

export default function Settings() {
  const [params] = useSearchParams()
  const { config, configSource, setConfig, useFileConfig, resetAll } = useStore()
  const saved = params.get('saved')

  const importJson = async (fs: File[]) => {
    try {
      const c = JSON.parse(await fs[0].text()) as FirmConfig
      if (!c.program || !c.style) throw new Error('firm-config 형식이 아니에요')
      setConfig(c); toast('설정을 불러왔어요')
    } catch (e) { toast(`불러오기 실패: ${(e as Error).message}`) }
  }

  return (
    <div className="mx-auto max-w-[1000px] space-y-5 px-8 py-7">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-[22px] font-bold tracking-[-0.02em]">사무소 설정</h1>
          <p className="mt-1 text-[13px] text-ink-2">
            {configSource === 'file' ? <>지금은 저장소의 <code className="rounded bg-line-soft px-1">config/firm-config.json</code> 을 그대로 쓰고 있어요.</> : <>앱에서 바꾼 설정을 쓰고 있어요 (이 브라우저에 저장).</>}
            {' '}작성: <b>{{ default: '기본값', wizard: '설정 마법사', claude: '세무사님 Claude' }[config.configuredBy]}</b>
          </p>
        </div>
        <Link to="/setup"><Button variant="primary"><Wand2 size={15} />마법사로 다시 설정</Button></Link>
      </div>

      {saved && <div className="flex items-center gap-2 rounded-[10px] bg-ok-soft px-4 py-2.5 text-[13px] text-ok"><CircleCheck size={16} />저장했어요. 모든 작업 공간의 분류를 새 설정으로 다시 계산했어요.</div>}
      {config.unknowns.length > 0 && (
        <div className="rounded-[10px] border border-warn/30 bg-warn-soft px-4 py-3 text-[13px]">
          <b className="text-warn">세무사님 확인 필요 {config.unknowns.length}개</b>
          <span className="text-ink-2"> — “모름”으로 답해 추천 기본값이 들어간 항목이에요: </span>
          {config.unknowns.map((id) => QUESTIONS.find((q) => q.id === id)?.title.replace(/[?？]$/, '')).join(' · ')}
        </div>
      )}

      {STEPS.map((step) => {
        const qs = QUESTIONS.filter((q) => q.step === step.id)
        if (!qs.length) return null
        return (
          <Card key={step.id} title={<span className="flex items-center gap-2">{step.label}<span className="font-normal text-ink-3">{step.desc}</span></span>}>
            <ul className="divide-y divide-line-soft">
              {qs.map((q) => {
                const unknown = config.unknowns.includes(q.id)
                return (
                  <li key={q.id} className="grid grid-cols-[260px_1fr_auto] items-center gap-3 px-4 py-2.5">
                    <span className="text-[13px] text-ink-2">{q.title.replace(/[?？]$/, '')}</span>
                    <span className="flex items-center gap-2 text-[13px] font-semibold">{optionLabel(q.id, getPath(config, q.path))}{unknown && <Badge tone="amber">모름 · 기본값</Badge>}</span>
                    <Link to={`/setup?q=${q.id}`} className="text-[12px] text-brand hover:underline">바꾸기</Link>
                  </li>
                )
              })}
              {step.id === 'classify' && config.aiMode === 'local_llm' && (
                <li className="grid grid-cols-[260px_1fr] items-center gap-3 px-4 py-2.5">
                  <span className="text-[13px] text-ink-2">로컬 LLM 주소 · 모델</span>
                  <span className="flex gap-2">
                    <input className="h-8 w-56 rounded-[6px] border border-line px-2 text-[13px]" defaultValue={config.localLlm.endpoint} onBlur={(e) => setConfig({ ...config, localLlm: { ...config.localLlm, endpoint: e.target.value } })} />
                    <input className="h-8 w-48 rounded-[6px] border border-line px-2 text-[13px]" defaultValue={config.localLlm.model} onBlur={(e) => setConfig({ ...config, localLlm: { ...config.localLlm, model: e.target.value } })} />
                  </span>
                </li>
              )}
            </ul>
          </Card>
        )
      })}

      <Card title="AI 처리 방식에 따른 자료 흐름">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2 p-4">
          {([
            ['rules_only', <Lock size={15} />, '규칙만', '브라우저 안에서 끝. 아무 데도 안 나감'],
            ['claude_masked', <Sparkles size={15} />, 'Claude · 사람·번호 가림', '가게·회사 이름은 보내고 개인 이름·계좌·번호만 가림 → Claude Code(구독)'],
            ['claude_pseudonymized', <Sparkles size={15} />, 'Claude · 거래처명 전부 가림', '모든 거래처명을 거래처-001로 가림 → Claude Code(구독). 근거가 적어 정확도 낮음'],
            ['claude_subscription', <Sparkles size={15} />, 'Claude · 원본', '묶음 파일(원본) → Claude Code(구독) → 결과 파일'],
            ['local_llm', <Cpu size={15} />, '로컬 LLM', '이 컴퓨터의 Ollama(localhost)만 호출'],
          ] as const).map(([k, icon, t, d]) => (
            <div key={k} className={cx('rounded-[8px] border p-3', config.aiMode === k ? 'border-brand bg-brand-soft' : 'border-line')}>
              <div className={cx('flex items-center gap-1.5 text-[13px] font-semibold', config.aiMode === k && 'text-brand')}>{icon}{t}</div>
              <div className="mt-1 text-[12px] leading-snug text-ink-2">{d}</div>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2 border-t border-line-soft px-4 py-2.5 text-[12px] text-ink-3"><Monitor size={13} />어떤 방식이든 이 앱은 서버가 없고, 업로드한 파일·작업 내용은 이 브라우저(IndexedDB)에만 저장돼요.</div>
      </Card>

      <Card title={<span className="flex items-center gap-2"><FileJson size={15} />설정 파일</span>}>
        <div className="grid grid-cols-2 gap-4 p-4">
          <div className="space-y-2 text-[13px] text-ink-2">
            <p>저장소에 넣을 때는 내려받은 파일로 <code className="rounded bg-line-soft px-1">config/firm-config.json</code> 을 바꾸세요. 세무사님 Claude도 이 파일을 고쳐서 설정해요.</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => downloadJson(config, 'firm-config.json')}><Download size={14} />firm-config.json 내려받기</Button>
              <Button onClick={() => { useFileConfig(); toast('저장소 설정 파일로 되돌렸어요') }}><RotateCcw size={14} />파일 설정으로 되돌리기</Button>
            </div>
          </div>
          <Dropzone compact accept=".json" onFiles={importJson}>
            <div className="flex items-center justify-center gap-2 text-[13px] text-ink-2"><Upload size={15} />firm-config.json 불러오기</div>
          </Dropzone>
        </div>
        <details className="border-t border-line-soft px-4 py-2.5">
          <summary className="cursor-pointer text-[12px] font-medium text-ink-2">지금 설정 JSON 보기</summary>
          <pre className="mt-2 max-h-72 overflow-auto rounded-[8px] bg-bg p-3 text-[11px] leading-relaxed">{JSON.stringify(config, null, 2)}</pre>
        </details>
      </Card>

      <Card title="데이터">
        <div className="flex items-center justify-between p-4">
          <span className="text-[13px] text-ink-2">고객사·올린 자료·규칙·학습 사전을 이 브라우저에서 모두 지워요. 되돌릴 수 없어요.</span>
          <Button variant="danger" onClick={() => { if (confirm('이 브라우저의 모든 데이터를 지울까요? 되돌릴 수 없어요.')) { resetAll(); toast('모두 지웠어요') } }}><Trash2 size={14} />모두 지우기</Button>
        </div>
      </Card>
      <div className="text-center"><Link to="/" className="inline-flex items-center gap-1 text-[13px] text-brand hover:underline">고객사로<ArrowRight size={13} /></Link></div>
    </div>
  )
}
