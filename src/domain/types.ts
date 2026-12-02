// ───────── 사무소 설정 (config/firm-config.json 과 같은 모양) ─────────
export type Program = 'semusarang' | 'smarta' | 'wehago' | 'generic'
export type Scope = 'collect' | 'reconcile' | 'classify' | 'journal' | 'closing'
export type Industry =
  | 'general' | 'clinic' | 'restaurant' | 'franchise_store' | 'franchise_hq' | 'rental' | 'manufacturing'
export type EntityType = 'individual_double' | 'individual_simple' | 'corporation'
export type Intake = 'hometax_invoice' | 'hometax_card' | 'bank' | 'card_company' | 'client_excel' | 'receipt_photo'
export type AiMode = 'rules_only' | 'claude_masked' | 'claude_pseudonymized' | 'claude_subscription' | 'local_llm'

export interface FirmConfig {
  version: number
  configuredBy: 'default' | 'wizard' | 'claude'
  unknowns: string[]
  program: Program
  automationScope: Scope[]
  industries: Industry[]
  entityTypes: EntityType[]
  intake: Intake[]
  history: 'upload' | 'later' | 'none'
  aiMode: AiMode
  localLlm: { endpoint: string; model: string }
  style: {
    accountGranularity: 'standard' | 'detailed' | 'simple'
    mealDefault: 'ask' | 'welfare' | 'entertainment'
    capitalizeThreshold: number
    cardSettlement: 'payable_by_card' | 'single_payable'
    reviewThreshold: number
  }
  period: 'monthly' | 'quarterly' | 'semiannual'
}

// ───────── 고객사 ─────────
export type VatType = 'general' | 'simplified' | 'exempt' // 일반과세 / 간이과세 / 면세
export interface Client {
  id: string
  name: string
  bizNo: string
  industry: Industry
  entityType: EntityType
  vatType: VatType
  createdAt: string
}

// ───────── 업로드 파일 ─────────
export type SourceKind =
  | 'invoice_sales'      // 전자세금계산서 매출
  | 'invoice_purchase'   // 전자세금계산서 매입
  | 'card'               // 카드 매입 (홈택스 사업용카드 or 카드사)
  | 'cash_receipt'       // 현금영수증 매입
  | 'bank'               // 통장
  | 'history'            // 과거 전표 (학습용)
  | 'unknown'

/** 공통 필드 이름 — 열 맞추기(매핑)의 목표 */
export type Field =
  | 'date' | 'counterparty' | 'bizNo' | 'supply' | 'vat' | 'total'
  | 'deposit' | 'withdraw' | 'memo' | 'item' | 'cardCompany' | 'approvalNo'
  | 'account' | 'accountCode' | 'debit' | 'credit' | 'merchantType' | 'category'

export interface UploadedFile {
  id: string
  name: string
  kind: SourceKind
  detectedBy: string        // 어떤 근거로 판별했는지
  headerRow: number
  headers: string[]
  mapping: Partial<Record<Field, number>> // field → 열 index
  rows: (string | number | null)[][]
  rowCount: number
  needsMapping: boolean
}

// ───────── 정규화된 거래 ─────────
export type Direction = 'in' | 'out'
export interface Txn {
  id: string
  fileId: string
  source: Exclude<SourceKind, 'history' | 'unknown'>
  date: string          // YYYY-MM-DD
  counterparty: string
  bizNo?: string
  direction: Direction  // 돈이 들어옴 / 나감 (매출=in, 매입=out)
  total: number
  supply: number
  vat: number
  memo: string
  cardCompany?: string
  merchantType?: string  // 가맹점 유형: 일반 / 간이 / 면세
  category?: string      // 가맹점 업종 (생활용품, 편의점, 한식 …)
  // 대조 결과
  match?: { kind: MatchKind; withIds: string[]; note: string }
  excluded?: boolean     // 대조 결과 전표에서 빠짐 (예: 카드대금 결제 → 별도 상계 전표)
  userExcluded?: boolean // 사람이 직접 제외(true)/포함(false)한 경우
  // AI 의견 (규칙을 다시 돌려도 남기고 다시 합친다)
  ai?: { account: string; confidence: number; reason: string }
  // 분류 결과
  cls?: Classification
}

export type MatchKind =
  | 'card_payment'      // 통장 출금 = 카드대금 결제
  | 'invoice_payment'   // 통장 입출금 = 세금계산서 대금
  | 'duplicate'         // 홈택스 카드 ↔ 카드사 내역 중복

export type RuleLayer = 'client' | 'history' | 'industry' | 'firm' | 'common' | 'ai' | 'manual' | 'none'
export interface Classification {
  account: string           // 계정코드
  confidence: number        // 0~1
  layer: RuleLayer
  reason: string
  vatDeductible: boolean
  status: 'auto' | 'review' | 'confirmed'
  alternatives?: { account: string; confidence: number; reason: string }[]
}

// ───────── 규칙 ─────────
export interface Rule {
  id: string
  layer: Exclude<RuleLayer, 'ai' | 'manual' | 'none' | 'history'>
  clientId?: string
  industry?: Industry
  label: string
  match: {
    counterparty?: string     // 포함 문자열 (| 로 여러 개)
    bizNo?: string
    memo?: string
    category?: string         // 가맹점 업종 포함 문자열
    sources?: Txn['source'][]
    direction?: Direction
    minAmount?: number
    maxAmount?: number
  }
  account: string
  confidence: number
  vatDeductible?: boolean
  hits?: number
  builtin?: boolean
}

// ───────── 전표 ─────────
export interface JournalLine {
  side: 'debit' | 'credit'
  account: string
  amount: number
  counterparty?: string
  bizNo?: string
}
export interface JournalEntry {
  id: string
  date: string
  txnIds: string[]
  kind: 'general' | 'purchase' | 'sales' // 일반전표 / 매입매출전표
  evidence?: '세금계산서' | '계산서' | '카드' | '현금영수증' | '없음'
  memo: string
  lines: JournalLine[]
}

export interface Workspace {
  id: string           // `${clientId}:${period}`
  clientId: string
  period: string       // 2026-11 / 2026-Q4 / 2026-H2
  files: UploadedFile[]
  txns: Txn[]
  exportedAt?: string
  updatedAt: string
  touchedAt?: string   // 사람이 마지막으로 손댄 때 (파일 넣기·확정·내보내기). 규칙 재실행은 안 바꾼다
}
