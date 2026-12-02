import type { AiBatch, AiResultItem } from './ai'
import { parseResult } from './ai'

// 이 PC의 Claude Code(구독)를 부르는 로컬 연결 (vite.claude-bridge.ts).
// npm run dev 로 띄웠을 때만 있다. 없으면 수동 방식(묶음 파일 내려받기)을 쓴다.
const H = { 'x-gijang': '1' }

export interface BridgeStatus { available: boolean; version?: string; error?: string }

let cached: Promise<BridgeStatus> | null = null
export function bridgeStatus(force = false): Promise<BridgeStatus> {
  if (!cached || force) {
    cached = fetch('/__local/claude/status', { headers: H })
      .then(async (r) => (r.ok ? ((await r.json()) as BridgeStatus) : { available: false, error: '로컬 연결 없음 (npm run dev 로 실행해야 해요)' }))
      .catch(() => ({ available: false, error: '로컬 연결 없음 (npm run dev 로 실행해야 해요)' }))
  }
  return cached
}

export async function classifyViaBridge(batch: AiBatch): Promise<AiResultItem[]> {
  const r = await fetch('/__local/claude/classify', { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify(batch) })
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(body?.error ?? `로컬 연결 오류 ${r.status}`)
  return parseResult(body)
}
