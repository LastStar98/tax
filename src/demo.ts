import { useStore } from './store/store'
import { ingestFile } from './engine/detect'
import { periodOf } from './engine/util'

// 데모: public/demo 의 가짜 자료(실제 고객 자료 아님)를 불러와 고객사 2곳을 만든다.
async function fetchFile(name: string): Promise<File> {
  const res = await fetch(`${import.meta.env.BASE_URL}demo/${encodeURIComponent(name)}`)
  if (!res.ok) throw new Error(`${name} 을(를) 불러오지 못했어요`)
  return new File([await res.blob()], name)
}

export async function loadDemo() {
  const s = useStore.getState()
  const period = periodOf('2026-11-15', s.config.period)
  const hanbit = s.addClient({ name: '(주)한빛상사', bizNo: '123-81-45678', industry: 'general', entityType: 'corporation', vatType: 'general' })
  const clinic = s.addClient({ name: '맑은숲치과의원', bizNo: '214-90-12345', industry: 'clinic', entityType: 'individual_double', vatType: 'exempt' })
  s.addClient({ name: '온누리빌딩', bizNo: '105-21-98765', industry: 'rental', entityType: 'individual_double', vatType: 'general' })

  // 과거 전표 먼저 학습
  const hist = await ingestFile(await fetchFile('과거전표_한빛상사_2026_1-10월.xlsx'))
  useStore.getState().addHistory(hanbit.id, hist)

  const names = [
    '홈택스_전자세금계산서_매입_202611.xlsx', '홈택스_전자세금계산서_매출_202611.xlsx', '홈택스_사업용카드_매입_202611.xlsx',
    '신한카드_이용내역_202611.xlsx', '홈택스_현금영수증_매입_202611.xlsx', '국민은행_거래내역_202611.xlsx', '한빛상사_대표님_경비정리_11월.xlsx',
  ]
  const files = await Promise.all(names.map(async (n) => ingestFile(await fetchFile(n))))
  const ws1 = useStore.getState().ensureWorkspace(hanbit.id, period)
  useStore.getState().addFiles(ws1, files)

  const ws2 = useStore.getState().ensureWorkspace(clinic.id, period)
  useStore.getState().addFiles(ws2, [await ingestFile(await fetchFile('맑은숲치과_신한은행_거래내역_202611.xlsx'))])
  return { hanbit, period }
}

export async function demoFileList(): Promise<string[]> {
  const res = await fetch(`${import.meta.env.BASE_URL}demo/index.json`)
  return res.ok ? res.json() : []
}
export { fetchFile as fetchDemoFile }
