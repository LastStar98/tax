import type { Industry, Rule } from '../domain/types'

// 공통 규칙: 어느 사무소·업종이든 거의 같은 판단.
// counterparty / memo 는 "a|b|c" 중 하나라도 포함되면 일치.
const c = (id: string, label: string, match: Rule['match'], account: string, confidence: number, extra: Partial<Rule> = {}): Rule => ({
  id: `common.${id}`, layer: 'common', label, match, account, confidence, builtin: true, ...extra,
})

/** 적요·내용에 적힌 용도 (고객이 경비정리 파일에 적은 '내용' 등) */
export const ENTERTAIN_MEMO = '접대|거래처|개업 축하|개업축하|축하 화환|근조|조화|명절 선물'
export const WELFARE_MEMO = '회식|직원 식대|직원식대|야근|간식|직원 선물|직원 경조'
/** 카드 가맹점 업종 중 식사 */
export const MEAL_CATEGORIES = '음식|식당|주점|한식|중식|일식|양식|분식|일반음식|휴게음식|제과'

export const COMMON_RULES: Rule[] = [
  // 고객이 직접 적은 용도가 가장 확실하다 (식당 결제는 classify 의 식대 처리에서 따로 본다)
  c('memo_entertain', '적요에 접대·거래처 경조 → 기업업무추진비', { memo: ENTERTAIN_MEMO, sources: ['card', 'cash_receipt'], direction: 'out' }, '813', 0.86),
  c('memo_welfare', '적요에 회식·직원 → 복리후생비', { memo: WELFARE_MEMO, sources: ['card', 'cash_receipt'], direction: 'out' }, '811', 0.86),
  c('fuel', '주유소 → 차량유지비', { counterparty: '주유|오일|에너지|칼텍스|S-OIL|에쓰오일|오일뱅크|알뜰' }, '822', 0.86),
  c('parking', '주차·통행료 → 차량유지비', { counterparty: '주차|하이패스|도로공사|톨게이트|파킹' }, '822', 0.9),
  c('transport', '택시·철도·항공 → 여비교통비', { counterparty: '택시|카카오T|카카오모빌리티|코레일|KTX|SRT|에스알|대한항공|아시아나|제주항공|진에어|티웨이|버스|티머니|우티' }, '812', 0.9),
  c('telecom', '통신사 → 통신비', { counterparty: 'SK텔레콤|SKT|에스케이텔레콤|KT|케이티|LG유플러스|엘지유플러스|SK브로드밴드|에스케이브로드밴드' }, '814', 0.93),
  c('utility', '전기·가스·수도 → 수도광열비', { counterparty: '한국전력|한전|도시가스|가스공사|상수도|수도사업|지역난방' }, '815', 0.95),
  c('tax', '세금·공과금 → 세금과공과', { counterparty: '세무서|국세|지방세|위택스|구청|시청|군청|국민연금' }, '817', 0.85),
  c('health', '건강보험 → 복리후생비', { counterparty: '국민건강보험|건강보험공단' , direction: 'out' }, '811', 0.75),
  c('insurance', '보험사·고용산재 → 보험료', { counterparty: '화재|손해보험|생명|보험|근로복지공단|고용보험' , direction: 'out' }, '821', 0.82),
  c('book', '서점 → 도서인쇄비', { counterparty: '교보문고|예스24|YES24|알라딘|영풍문고|인쇄' }, '826', 0.88),
  c('ads', '광고 플랫폼 → 광고선전비', { counterparty: '네이버파이낸셜|네이버광고|구글|Google|메타|Facebook|페이스북|카카오광고|당근' }, '833', 0.8),
  c('delivery', '택배·퀵 → 운반비', { counterparty: '대한통운|한진택배|로젠|우체국|퀵|롯데글로벌' }, '824', 0.88),
  c('saas', '소프트웨어 구독 → 지급수수료', { counterparty: '마이크로소프트|Microsoft|어도비|Adobe|노션|Notion|AWS|아마존웹|구글클라우드|Slack|줌|Zoom|더존|세무사랑' }, '831', 0.8),
  c('supplies', '온라인몰·문구 → 소모품비', { counterparty: '쿠팡|11번가|지마켓|G마켓|옥션|다이소|오피스디포|알파문구|모닝글로리|오피스넥스' }, '830', 0.72),
  c('conv', '편의점 → 복리후생비', { counterparty: 'GS25|지에스25|CU|씨유|세븐일레븐|이마트24|미니스톱' }, '811', 0.6),
  c('cafe', '카페 → 복리후생비', { counterparty: '스타벅스|커피|카페|이디야|투썸|메가엠지씨|빽다방|컴포즈' }, '811', 0.62),
  c('bankfee', '은행 수수료 → 지급수수료', { memo: '수수료', sources: ['bank'], direction: 'out' }, '831', 0.9),
  c('interest_in', '예금이자 → 이자수익', { memo: '이자|결산', sources: ['bank'], direction: 'in', maxAmount: 1000000 }, '901', 0.85),
  c('interest_out', '대출이자 → 이자비용', { memo: '대출이자|이자출금', sources: ['bank'], direction: 'out' }, '951', 0.88),
  c('salary', '급여 이체 → 직원급여', { memo: '급여|월급|상여', sources: ['bank'], direction: 'out' }, '802', 0.8),
  c('rent', '월세·임차료 → 임차료', { memo: '월세|임대료|임차료', sources: ['bank'], direction: 'out' }, '819', 0.85),
  c('rent_cp', '관리사무소 → 임차료', { counterparty: '관리사무소|관리단', direction: 'out' }, '819', 0.75),
  // 카드·현금영수증 파일의 '업종' 열. 가맹점명 규칙에 안 걸렸을 때 쓰는 보조 근거
  c('cat_supplies', '업종: 생활용품·문구·사무용품 → 소모품비', { category: '생활용품|문구|사무용품|사무기기|잡화|철물|공구', direction: 'out' }, '830', 0.78),
  c('cat_fuel', '업종: 주유·충전 → 차량유지비', { category: '주유|충전소|LPG', direction: 'out' }, '822', 0.88),
  c('cat_car', '업종: 정비·세차·주차 → 차량유지비', { category: '정비|세차|주차', direction: 'out' }, '822', 0.85),
  c('cat_transport', '업종: 택시·철도·항공·숙박 → 여비교통비', { category: '택시|철도|항공|여객|교통|숙박|호텔', direction: 'out' }, '812', 0.82),
  c('cat_book', '업종: 서적·인쇄 → 도서인쇄비', { category: '서적|도서|인쇄', direction: 'out' }, '826', 0.85),
  c('cat_telecom', '업종: 통신 → 통신비', { category: '통신', direction: 'out' }, '814', 0.82),
  c('cat_post', '업종: 택배·우편 → 운반비', { category: '택배|우편|운송', direction: 'out' }, '824', 0.82),
  c('cat_conv', '업종: 편의점 → 복리후생비', { category: '편의점', direction: 'out' }, '811', 0.6),
  c('cat_cafe', '업종: 커피·음료 → 복리후생비', { category: '커피|음료|카페', direction: 'out' }, '811', 0.62),
]

// 업종팩: 해당 업종이 사무소 설정에서 켜져 있고, 고객 업종이 같을 때만 적용.
const p = (industry: Industry, id: string, label: string, match: Rule['match'], account: string, confidence: number, extra: Partial<Rule> = {}): Rule => ({
  id: `pack.${industry}.${id}`, layer: 'industry', industry, label, match, account, confidence, builtin: true, ...extra,
})

export const INDUSTRY_RULES: Rule[] = [
  // 병의원
  p('clinic', 'nhis', '공단·심평원 입금 → 의료수입(급여)', { counterparty: '건강보험|심사평가원|심평원', memo: '', direction: 'in' }, '406', 0.95),
  p('clinic', 'cardsales', '카드 매출대금 입금 → 의료수입(비급여)', { counterparty: '매출대금|가맹점대금|카드매출', sources: ['bank'], direction: 'in' }, '407', 0.92),
  p('clinic', 'cardsettle', '카드사 입금 → 의료수입(비급여)', { counterparty: '카드', sources: ['bank'], direction: 'in' }, '407', 0.7),
  p('clinic', 'medsupply', '의료기기·의약품 업체 → 의료소모품비', { counterparty: '메디칼|메디컬|의료기|덴탈|약품|팜|제약' , direction: 'out' }, '839', 0.85),
  // 음식점
  p('restaurant', 'food', '식자재 → 원재료 (의제매입 확인)', { counterparty: '농산|수산|축산|정육|청과|식자재|푸드|유통|마트|농협하나로', direction: 'out' }, '153', 0.85),
  p('restaurant', 'delivery_fee', '배달앱 → 지급수수료', { counterparty: '우아한형제들|배달의민족|쿠팡이츠|요기요|위대한상상', direction: 'out' }, '831', 0.9),
  p('restaurant', 'delivery_in', '배달앱 정산 입금 → 외상매출금', { counterparty: '우아한형제들|배달의민족|쿠팡이츠|요기요|위대한상상', direction: 'in' }, '108', 0.88),
  // 프랜차이즈 가맹점
  p('franchise_store', 'royalty', '로열티 → 지급수수료', { memo: '로열티|가맹|브랜드사용료' }, '831', 0.88),
  p('franchise_store', 'logistics', '본사 물류 → 상품', { counterparty: '물류|유통|F&B|에프앤비', direction: 'out' }, '146', 0.8),
  // 프랜차이즈 본부
  p('franchise_hq', 'fee', '가맹비 입금 → 가맹금수입', { memo: '가맹비|가맹금|교육비', direction: 'in' }, '408', 0.85),
  // 부동산 임대
  p('rental', 'rent_in', '임대료 입금 → 임대료수입', { memo: '임대료|월세|월차임', direction: 'in' }, '411', 0.92),
  p('rental', 'mgmt_in', '관리비 입금 → 관리비수입', { memo: '관리비', direction: 'in' }, '412', 0.9),
  p('rental', 'deposit_in', '보증금 입금 → 임대보증금', { memo: '보증금', direction: 'in' }, '294', 0.9),
  // 제조
  p('manufacturing', 'outsource', '외주가공 → 외주가공비', { counterparty: '가공|정밀|금형|도금|도장', direction: 'out' }, '533', 0.82),
  p('manufacturing', 'material', '원자재 → 원재료', { counterparty: '철강|스틸|소재|화학|플라스틱|원자재', direction: 'out' }, '153', 0.82),
]

/** 식당 판단 키워드 (사무소 스타일 '식대 처리'에서 사용). 짧은 단어는 오탐이 많다 (예: '고기' ⊂ '광고기획') */
export const MEAL_KEYWORDS = '식당|한식|중식|일식|양식|분식|치킨|고깃집|고기집|갈비|횟집|김밥|국밥|해장|면옥|반점|초밥|돈까스|족발|보쌈|찌개|감자탕|설렁탕|칼국수|맛집|정육식당|bhc|BBQ|버거|피자'
