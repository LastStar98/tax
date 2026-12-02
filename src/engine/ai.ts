import type { Client, FirmConfig, Txn, UploadedFile } from '../domain/types'
import { visibleAccounts } from '../domain/accounts'

// AI 분류는 "외부 API 금지" 원칙 아래 세 가지 경로만 둔다.
//  1) claude_subscription / claude_pseudonymized
//     앱이 묶음 파일(JSON)을 내려준다 → 사용자가 저장소의 ai-inbox/ 에 넣고
//     Claude Code(구독)에서 /classify 실행 → ai-outbox/ 에 결과 JSON → 앱에 올린다.
//     앱은 어떤 서버에도 직접 요청하지 않는다.
//  2) local_llm: 이 컴퓨터의 Ollama(localhost)에만 요청한다.

export interface AiBatchItem {
  id: string
  date: string
  source: Txn['source']
  direction: Txn['direction']
  counterparty: string
  memo: string
  amount: number
  vat: number
  merchantType?: string
  category?: string
  currentSuggestion?: string
  /** 원본 모드에서만: 가공하지 않은 값들 */
  bizNo?: string
  supply?: number
  cardCompany?: string
  sourceFile?: string
  /** 원본 모드에서만: 올린 엑셀의 그 행 전체 (머리글 → 값) */
  raw?: Record<string, string | number | null>
}
export interface AiBatch {
  kind: 'gijang-ai-batch'
  version: 1
  createdAt: string
  pseudonymized: boolean
  client: { industry: Client['industry']; entityType: Client['entityType']; vatType: Client['vatType'] }
  firmStyle: FirmConfig['style']
  accounts: { code: string; name: string; group: string }[]
  items: AiBatchItem[]
}
export interface AiResultItem { id: string; account: string; confidence: number; reason: string }
export interface AiResult { kind: 'gijang-ai-result'; version: 1; items: AiResultItem[] }

/** 가게·회사·기관으로 보이는 이름 (이런 건 claude_masked 모드에서 그대로 보낸다) */
const BUSINESS_HINT = /\(주\)|㈜|\(유\)|주식회사|유한|법인|상사|산업|기획|테크|시스템|솔루션|식당|마트|편의점|점$|공단|공사|은행|카드|보험|세무서|청$|센터|병원|의원|약국|학원|협회|조합|재단|스토어|몰|쇼핑|문구|커피|카페|주유|통신|텔레콤|전력|가스|수도|급여|이자|수수료|가든|플라워|[A-Za-z]{3,}|\d+월/

/** 개인으로 보이는가: 통장 거래 상대는 가게 표시가 없으면 개인으로 본다. 그 밖에는 2~4글자 한글 이름만 */
export function looksPersonal(name: string, source: AiBatchItem['source']): boolean {
  const n = name.trim()
  if (!n || BUSINESS_HINT.test(n)) return false
  if (source === 'bank') return true
  return /^[가-힣]{2,4}$/.test(n)
}

/**
 * 거래처명 → 거래처-001 처럼 가리고, 적요 속 거래처명과 긴 숫자(계좌·사업자번호)도 가린다. 원래 이름은 브라우저에만 남는다.
 * level 'all': 모든 거래처명을 가림. 'people': 개인으로 보이는 이름만 가림 (가게·회사 이름은 AI 판단 근거로 보냄).
 */
export function pseudonymize(items: AiBatchItem[], level: 'all' | 'people' = 'all'): { items: AiBatchItem[]; map: Record<string, string> } {
  const map: Record<string, string> = {}
  let n = 0
  const alias = (name: string) => {
    if (!name) return name
    for (const [k, v] of Object.entries(map)) if (v === name) return k
    const k = `거래처-${String(++n).padStart(3, '0')}`
    map[k] = name
    return k
  }
  const out = items.map((it) => {
    const a = level === 'all' || looksPersonal(it.counterparty, it.source) ? alias(it.counterparty) : it.counterparty
    let memo = it.memo.split(it.counterparty).join(a)
    memo = memo.replace(/\d[\d-]{5,}\d/g, '[번호]')
    return { ...it, counterparty: a, memo }
  })
  return { items: out, map }
}

/** 원본 모드(가림 없음)에서 엑셀 원래 행을 그대로 붙인다 */
function originalRow(t: Txn, files: UploadedFile[]): Pick<AiBatchItem, 'raw' | 'sourceFile'> {
  const f = files.find((x) => x.id === t.fileId)
  const ri = Number(t.id.slice(t.id.lastIndexOf(':') + 1))
  const row = f?.rows[ri]
  if (!f || !row) return {}
  const raw: Record<string, string | number | null> = {}
  const seen: Record<string, number> = {}
  f.headers.forEach((h, i) => {
    // 홈택스 세금계산서처럼 같은 머리글(상호·대표자명)이 두 번 나오면 '상호(2)' 로 구분한다
    const base = h || `열${i + 1}`
    seen[base] = (seen[base] ?? 0) + 1
    const key = seen[base] > 1 ? `${base}(${seen[base]})` : base
    if (row[i] !== null && row[i] !== undefined && row[i] !== '') raw[key] = row[i]
  })
  return { raw, sourceFile: f.name }
}

export function buildBatch(txns: Txn[], client: Client, cfg: FirmConfig, files: UploadedFile[] = []): { batch: AiBatch; aliasMap: Record<string, string> } {
  const original = cfg.aiMode === 'claude_subscription' || cfg.aiMode === 'local_llm'
  const raw: AiBatchItem[] = txns.map((t) => ({
    id: t.id, date: t.date, source: t.source, direction: t.direction, counterparty: t.counterparty, memo: t.memo,
    amount: t.total, vat: t.vat, merchantType: t.merchantType, category: t.category,
    // 규칙 엔진의 답(currentSuggestion)은 일부러 안 보낸다: AI가 따라가지 않고 따로 판단해야 둘이 같을 때 믿을 수 있다
    ...(original ? { bizNo: t.bizNo, supply: t.supply, cardCompany: t.cardCompany, ...originalRow(t, files) } : {}),
  }))
  const pseudo = cfg.aiMode === 'claude_pseudonymized' || cfg.aiMode === 'claude_masked'
  const { items, map } = pseudo ? pseudonymize(raw, cfg.aiMode === 'claude_masked' ? 'people' : 'all') : { items: raw, map: {} }
  return {
    aliasMap: map,
    batch: {
      kind: 'gijang-ai-batch', version: 1, createdAt: new Date().toISOString(), pseudonymized: pseudo,
      client: { industry: client.industry, entityType: client.entityType, vatType: client.vatType },
      firmStyle: cfg.style,
      accounts: visibleAccounts(cfg).map((a) => ({ code: a.code, name: a.name, group: a.group })),
      items,
    },
  }
}

/** 가명(거래처-001)으로 쓴 AI 이유를 원래 이름으로 되돌린다 (매핑표는 브라우저에만 있음) */
export function restoreAliases(items: AiResultItem[], map: Record<string, string>): AiResultItem[] {
  // 거래처-010 이 거래처-01… 보다 먼저 바뀌도록 긴 것부터
  const pairs = Object.entries(map).sort((a, b) => b[0].length - a[0].length)
  return items.map((i) => ({ ...i, reason: pairs.reduce((r, [k, v]) => r.split(k).join(v), i.reason) }))
}

export function parseResult(json: unknown): AiResultItem[] {
  const r = json as Partial<AiResult>
  if (!r || r.kind !== 'gijang-ai-result' || !Array.isArray(r.items)) throw new Error('결과 파일 형식이 아닙니다 (kind: gijang-ai-result 필요)')
  return r.items.filter((i) => i && typeof i.id === 'string' && typeof i.account === 'string')
    .map((i) => ({ ...i, confidence: Math.max(0, Math.min(0.9, Number(i.confidence) || 0.5)), reason: String(i.reason ?? '') }))
}

/** 로컬 Ollama 호출. localhost 외 주소는 거부한다. */
export async function classifyWithLocalLlm(batch: AiBatch, endpoint: string, model: string): Promise<AiResultItem[]> {
  const url = new URL(endpoint)
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('로컬 LLM 주소는 localhost 만 허용됩니다')
  const sys = `너는 한국 세무사무소의 기장 보조다. 각 거래에 가장 알맞은 계정코드를 accounts 목록에서만 골라라. 확신이 없으면 confidence를 낮게. JSON만 출력: {"items":[{"id":"","account":"","confidence":0.0,"reason":""}]}`
  const res = await fetch(new URL('/api/chat', url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: false, format: 'json', messages: [{ role: 'system', content: sys }, { role: 'user', content: JSON.stringify(batch) }] }),
  })
  if (!res.ok) throw new Error(`Ollama 응답 오류 ${res.status}`)
  const data = await res.json()
  const parsed = JSON.parse(data?.message?.content ?? '{}')
  return parseResult({ kind: 'gijang-ai-result', version: 1, items: parsed.items ?? [] })
}

export function downloadJson(obj: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
