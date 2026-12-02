import type { UploadedFile } from '../domain/types'
import { useStore } from '../store/store'
import { useRunStore } from '../store/runStore'
import { buildBatch, classifyWithLocalLlm, restoreAliases, type AiResultItem } from './ai'
import { bridgeStatus, classifyViaBridge } from './bridge'
import { ingestFile } from './detect'

/**
 * 파일을 넣으면 끝까지 한 번에: 읽기·종류 판별 → 정리 → 대조 → 규칙 분류 → (AI 켜져 있으면) 남은 건 AI.
 * 사람에게는 끝까지 못 정한 것만 남긴다.
 */
export async function processUpload(wsId: string, files: File[]): Promise<{ added: UploadedFile[]; failed: string[] }> {
  const added: UploadedFile[] = []
  const failed: string[] = []
  for (const f of files) {
    try { added.push(await ingestFile(f)) } catch (e) { failed.push(`${f.name}: ${(e as Error).message}`) }
  }
  // addFiles 안에서 정리·대조·규칙 분류까지 바로 돈다
  if (added.length) useStore.getState().addFiles(wsId, added)
  void runAi(wsId) // 기다리지 않음: 화면은 바로 결과로 넘어가고, AI 진행 상황은 결과 화면 위에 보인다
  return { added, failed }
}

export const AI_LABEL = { claude_masked: 'Claude (사람·번호 가림)', claude_pseudonymized: 'Claude (거래처명 가림)', claude_subscription: 'Claude (원본)', local_llm: '로컬 LLM' } as const

/** 규칙으로 못 정한 거래를 AI에게. AI 꺼짐이면 아무것도 안 한다. */
export async function runAi(wsId: string): Promise<void> {
  const setRun = useRunStore.getState().setRun
  const s = useStore.getState()
  const cfg = s.config
  const ws = s.workspaces[wsId]
  const client = s.clients.find((c) => c.id === ws?.clientId)
  if (!ws || !client) return
  if (cfg.aiMode === 'rules_only' || !cfg.automationScope.includes('classify')) {
    setRun(wsId, { state: 'skipped', message: 'AI 처리 방식이 "규칙만"이라 AI는 쓰지 않았어요' })
    return
  }
  const targets = ws.txns.filter((t) => !t.excluded && t.cls?.status === 'review')
  if (!targets.length) { setRun(wsId, { state: 'done', message: '규칙만으로 다 정해져서 AI를 부르지 않았어요' }); return }
  if (useRunStore.getState().runs[wsId]?.state === 'running') return

  const { batch, aliasMap } = buildBatch(targets, client, cfg, ws.files)
  s.setAliasMap(wsId, aliasMap)
  setRun(wsId, { state: 'running', message: `${AI_LABEL[cfg.aiMode]}가 남은 ${targets.length}건을 보고 있어요 · 보통 1~2분` })
  try {
    let items: AiResultItem[]
    if (cfg.aiMode === 'local_llm') items = await classifyWithLocalLlm(batch, cfg.localLlm.endpoint, cfg.localLlm.model)
    else {
      const st = await bridgeStatus()
      if (!st.available) {
        setRun(wsId, { state: 'error', message: `이 PC의 Claude Code에 연결하지 못했어요 (${st.error ?? '알 수 없음'}). "AI 수동으로" 버튼으로 파일을 주고받을 수 있어요` })
        return
      }
      items = await classifyViaBridge(batch)
    }
    const r = useStore.getState().applyAi(wsId, restoreAliases(items, aliasMap))
    const left = useStore.getState().workspaces[wsId]?.txns.filter((t) => !t.excluded && t.cls?.status === 'review').length ?? 0
    setRun(wsId, { state: 'done', message: `AI가 ${targets.length}건을 봤어요 · 새 답 ${r.applied}건, 규칙과 같은 답 ${r.agreed}건${r.asAlternative ? `, 후보로만 ${r.asAlternative}건` : ''} · 사람 확인 남은 것 ${left}건` })
  } catch (e) {
    setRun(wsId, { state: 'error', message: `AI 처리 실패: ${(e as Error).message}` })
  }
}

/**
 * 사람이 "AI에게 맡기기"를 눌렀을 때. AI가 꺼져 있으면 Claude(이름·번호 가림)로 켜고,
 * 이 PC의 Claude 연결이 있으면 바로 돌린다. 연결이 없으면 'manual' — 파일을 주고받는 수동 창을 열어야 한다.
 */
export async function askAi(wsId: string): Promise<'started' | 'manual'> {
  const s = useStore.getState()
  if (s.config.aiMode === 'rules_only') s.setConfig({ ...s.config, aiMode: 'claude_masked' })
  const mode = useStore.getState().config.aiMode
  if (mode === 'local_llm' || (await bridgeStatus(true)).available) { void runAi(wsId); return 'started' }
  return 'manual'
}
