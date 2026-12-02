import type { FirmConfig, Industry } from './types'

export type AccountGroup = '자산' | '부채' | '자본' | '수익' | '비용'
export interface Account {
  code: string
  name: string
  group: AccountGroup
  /** 간략 모드에서도 보이는 핵심 계정 */
  core?: boolean
  /** 세분 모드에서만 보이는 계정 */
  detailed?: boolean
  /** 특정 업종팩이 켜졌을 때만 */
  industry?: Industry
  /** 이 계정이면 매입세액 불공제 */
  vatBlocked?: boolean
  keywords?: string
}

// 세무사랑 계열 표준 계정 코드를 기준으로 한 기본 계정표.
// ※ 업종 계정(4xx 일부)과 세분 계정 코드는 사무소마다 다르다 → 세무사님 확인 필요.
export const ACCOUNTS: Account[] = [
  { code: '101', name: '현금', group: '자산', core: true },
  { code: '103', name: '보통예금', group: '자산', core: true },
  { code: '108', name: '외상매출금', group: '자산', core: true },
  { code: '120', name: '미수금', group: '자산' },
  { code: '131', name: '선급금', group: '자산' },
  { code: '134', name: '가지급금', group: '자산' },
  { code: '135', name: '부가세대급금', group: '자산', core: true },
  { code: '146', name: '상품', group: '자산', core: true },
  { code: '153', name: '원재료', group: '자산', core: true },
  { code: '206', name: '기계장치', group: '자산' },
  { code: '208', name: '차량운반구', group: '자산' },
  { code: '212', name: '비품', group: '자산', core: true },
  { code: '251', name: '외상매입금', group: '부채', core: true },
  { code: '253', name: '미지급금', group: '부채', core: true },
  { code: '254', name: '예수금', group: '부채', core: true },
  { code: '255', name: '부가세예수금', group: '부채', core: true },
  { code: '259', name: '선수금', group: '부채' },
  { code: '260', name: '단기차입금', group: '부채' },
  { code: '294', name: '임대보증금', group: '부채', industry: 'rental' },
  { code: '331', name: '자본금', group: '자본' },
  { code: '338', name: '인출금', group: '자본' },
  { code: '401', name: '상품매출', group: '수익', core: true },
  { code: '404', name: '제품매출', group: '수익', industry: 'manufacturing' },
  { code: '406', name: '의료수입(급여)', group: '수익', industry: 'clinic', keywords: '건강보험 공단 요양급여' },
  { code: '407', name: '의료수입(비급여)', group: '수익', industry: 'clinic' },
  { code: '408', name: '가맹금수입', group: '수익', industry: 'franchise_hq' },
  { code: '411', name: '임대료수입', group: '수익', industry: 'rental' },
  { code: '412', name: '관리비수입', group: '수익', industry: 'rental' },
  { code: '501', name: '원재료비', group: '비용', industry: 'manufacturing' },
  { code: '533', name: '외주가공비', group: '비용', industry: 'manufacturing' },
  { code: '801', name: '임원급여', group: '비용' },
  { code: '802', name: '직원급여', group: '비용', core: true },
  { code: '811', name: '복리후생비', group: '비용', core: true },
  { code: '812', name: '여비교통비', group: '비용', core: true },
  { code: '813', name: '기업업무추진비', group: '비용', core: true, vatBlocked: true, keywords: '접대비' },
  { code: '814', name: '통신비', group: '비용', core: true },
  { code: '815', name: '수도광열비', group: '비용', core: true },
  { code: '817', name: '세금과공과', group: '비용', core: true },
  { code: '818', name: '감가상각비', group: '비용' },
  { code: '819', name: '임차료', group: '비용', core: true },
  { code: '820', name: '수선비', group: '비용' },
  { code: '821', name: '보험료', group: '비용', core: true },
  { code: '822', name: '차량유지비', group: '비용', core: true },
  { code: '824', name: '운반비', group: '비용' },
  { code: '825', name: '교육훈련비', group: '비용', keywords: '보수교육 연수 세미나 학회' },
  { code: '826', name: '도서인쇄비', group: '비용' },
  { code: '829', name: '사무용품비', group: '비용', detailed: true },
  { code: '830', name: '소모품비', group: '비용', core: true },
  { code: '831', name: '지급수수료', group: '비용', core: true, keywords: '수수료비용 로열티' },
  { code: '833', name: '광고선전비', group: '비용', core: true },
  { code: '837', name: '교육훈련비', group: '비용', detailed: true },
  { code: '839', name: '의료소모품비', group: '비용', detailed: true, industry: 'clinic' },
  { code: '848', name: '잡비', group: '비용' },
  { code: '901', name: '이자수익', group: '수익' },
  { code: '930', name: '잡이익', group: '수익' },
  { code: '951', name: '이자비용', group: '비용' },
  { code: '980', name: '잡손실', group: '비용' },
]

const byCode = new Map(ACCOUNTS.map((a) => [a.code, a]))
export const accountName = (code: string) => byCode.get(code)?.name ?? `(${code})`
export const getAccount = (code: string) => byCode.get(code)

/** 사무소 설정에 따라 보이는 계정만 */
export function visibleAccounts(cfg: FirmConfig): Account[] {
  const g = cfg.style.accountGranularity
  return ACCOUNTS.filter((a) => {
    if (a.industry && !cfg.industries.includes(a.industry)) return false
    if (a.detailed && g !== 'detailed' && !a.industry) return false // 업종 전용 계정은 세분화 설정과 관계없이 보인다
    if (g === 'simple' && !a.core && !a.industry) return false
    return true
  })
}

export const CARD_COMPANIES = [
  '신한카드', '삼성카드', 'KB국민카드', '국민카드', '현대카드', '롯데카드', '우리카드', '하나카드', 'BC카드', '비씨카드', 'NH농협카드', '농협카드',
]
