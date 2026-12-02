import { useMemo, useState } from 'react'
import { Download, Upload, Terminal, ShieldCheck, Cpu, Copy, CircleAlert } from 'lucide-react'
import type { Client, Txn, Workspace } from '../../domain/types'
import { useStore } from '../../store/store'
import { buildBatch, classifyWithLocalLlm, downloadJson, parseResult, restoreAliases, type AiResultItem } from '../../engine/ai'
import { Badge, Button, Dropzone, Modal, toast } from '../../components/ui'

export default function AiModal({ open, onClose, ws, client, targets }: { open: boolean; onClose: () => void; ws: Workspace; client: Client; targets: Txn[] }) {
  const cfg = useStore((s) => s.config)
  const { applyAi, setAliasMap } = useStore()
  const aliasMap = useStore((s) => s.aliasMaps[ws.id])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const { batch, aliasMap: freshMap } = useMemo(() => buildBatch(targets, client, cfg, ws.files), [targets, client, cfg, ws.files])
  const fileName = `ai-batch_${ws.period}_${client.id}.json`

  const apply = (items: AiResultItem[]) => {
    const map = aliasMap ?? freshMap
    const restored = restoreAliases(items, map)
    const { applied, asAlternative, agreed } = applyAi(ws.id, restored)
    const parts = [`AI 제안 ${applied}건 반영`]
    if (agreed) parts.push(`${agreed}건은 기존 추천과 같은 답`)
    if (asAlternative) parts.push(`${asAlternative}건은 기존 추천이 더 확실해서 다른 후보로만 붙였어요`)
    toast(`${parts.join(' · ')}. 확정 전까지는 검토 목록에 남아요`)
    onClose()
  }

  const onResult = async (fs: File[]) => {
    setErr('')
    try { apply(parseResult(JSON.parse(await fs[0].text()))) } catch (e) { setErr((e as Error).message) }
  }

  const runLocal = async () => {
    setBusy(true); setErr('')
    try { apply(await classifyWithLocalLlm(batch, cfg.localLlm.endpoint, cfg.localLlm.model)) }
    catch (e) { setErr(`${(e as Error).message} — Ollama가 켜져 있는지, 모델(${cfg.localLlm.model})을 받아 두었는지 확인해 주세요.`) }
    finally { setBusy(false) }
  }

  const claude = cfg.aiMode === 'claude_subscription' || cfg.aiMode === 'claude_pseudonymized' || cfg.aiMode === 'claude_masked'
  const cmd = '/classify'

  return (
    <Modal open={open} onClose={onClose} width={720} title={<span className="flex items-center gap-2">AI에게 분류 맡기기 <Badge tone="violet">{targets.length}건</Badge></span>}>
      <div className="space-y-5 p-5">
        {claude ? (
          <>
            <div className="flex items-start gap-2 rounded-[8px] bg-ai-soft px-3 py-2.5 text-[12px] text-ink-2">
              <ShieldCheck size={15} className="mt-0.5 shrink-0 text-ai" />
              <div>이 앱은 어떤 서버에도 직접 보내지 않아요. 묶음 파일을 <b>세무사님 컴퓨터의 Claude Code(구독)</b>가 읽고 결과 파일을 써요.
                {cfg.aiMode === 'claude_pseudonymized' ? <> 모든 거래처명과 긴 번호를 <b>거래처-001</b>처럼 가려서 내보내요. 근거가 적어 AI 정확도가 낮아요.</>
                  : cfg.aiMode === 'claude_masked' ? <> 가게·회사 이름은 보내고, <b>개인으로 보이는 이름·통장 거래 상대·계좌/사업자번호</b>만 가려서 내보내요.</>
                    : <> <b className="text-warn">원본 모드</b>라 거래처명·사업자번호와 <b>올린 엑셀의 그 행 전체</b>가 그대로 들어가요.</>}
                <div className="mt-1 text-ink-3">Claude 구독도 Anthropic 서버에서 처리돼요. 허용 범위는 사무소 설정에서 바꿀 수 있어요.</div>
              </div>
            </div>
            <Step n={1} title="묶음 파일 내려받기">
              <div className="rounded-[8px] border border-line bg-bg p-3 font-mono text-[11px] leading-relaxed text-ink-2">
                {batch.items.slice(0, 3).map((i) => <div key={i.id} className="truncate">{i.date} · {i.counterparty} · {i.memo || '-'} · {i.amount.toLocaleString()}원</div>)}
                {batch.items.length > 3 && <div className="text-ink-3">… 외 {batch.items.length - 3}건</div>}
              </div>
              <Button className="mt-2" variant="ai" onClick={() => { downloadJson(batch, fileName); setAliasMap(ws.id, freshMap) }}><Download size={14} />{fileName}</Button>
            </Step>
            <Step n={2} title="Claude Code에서 분류 실행">
              <p className="text-[13px] text-ink-2">내려받은 파일을 프로젝트의 <code className="rounded bg-line-soft px-1">ai-inbox/</code> 폴더에 넣고, 프로젝트 폴더에서 Claude Code를 열어 실행하세요.</p>
              <div className="mt-2 flex items-center gap-2 rounded-[8px] bg-ink px-3 py-2 font-mono text-[13px] text-white">
                <Terminal size={14} className="text-white/60" /><span className="flex-1">{cmd}</span>
                <button onClick={() => { navigator.clipboard.writeText(cmd); toast('복사했어요') }} className="text-white/60 hover:text-white"><Copy size={14} /></button>
              </div>
              <p className="mt-1 text-[12px] text-ink-3">결과는 <code>ai-outbox/</code>에 <code>ai-result_….json</code> 으로 저장돼요.</p>
            </Step>
            <Step n={3} title="결과 파일 올리기">
              <Dropzone compact accept=".json" onFiles={onResult}>
                <div className="flex items-center justify-center gap-2 text-[13px] text-ink-2"><Upload size={15} />ai-result JSON 파일을 끌어다 놓거나 클릭</div>
              </Dropzone>
            </Step>
          </>
        ) : (
          <>
            <div className="flex items-start gap-2 rounded-[8px] bg-bg px-3 py-2.5 text-[12px] text-ink-2">
              <Cpu size={15} className="mt-0.5 shrink-0" />
              <div>이 컴퓨터의 Ollama(<code>{cfg.localLlm.endpoint}</code>)에만 요청해요. localhost 외의 주소는 막혀 있어요. 모델: <b>{cfg.localLlm.model}</b>
                <div className="mt-1 text-warn">실험 기능이에요. 프로토타입에서 실제 모델로 검증하지 않았어요.</div></div>
            </div>
            <Button variant="ai" disabled={busy} onClick={runLocal}><Cpu size={14} />{busy ? '분류 중…' : `로컬 LLM으로 ${targets.length}건 분류`}</Button>
          </>
        )}
        {err && <div className="flex items-start gap-2 rounded-[8px] bg-err-soft px-3 py-2 text-[12px] text-err"><CircleAlert size={14} className="mt-0.5 shrink-0" />{err}</div>}
      </div>
    </Modal>
  )
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[24px_1fr] gap-3">
      <span className="grid h-6 w-6 place-items-center rounded-full bg-ai text-[12px] font-bold text-white">{n}</span>
      <div><div className="mb-2 text-[14px] font-semibold">{title}</div>{children}</div>
    </div>
  )
}
