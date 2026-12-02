import type { Client } from '../domain/types'
import { useStore } from '../store/store'
import { useRunStore } from '../store/runStore'
import { periodLabel } from '../engine/util'
import { toast } from '../components/ui'

/** 달 상태 이름·색 (고객사 표와 고객사 월별 현황이 같이 쓴다) */
export const STAGE = {
  empty: { label: '자료 대기', cls: 'bg-line-soft text-ink-3', dot: 'bg-line' },
  mapping: { label: '종류 확인', cls: 'bg-warn-soft text-warn', dot: 'bg-warn-dot' },
  review: { label: '검토 중', cls: 'bg-warn-soft text-warn', dot: 'bg-warn-dot' },
  ready: { label: '전표 준비', cls: 'bg-brand-soft text-brand', dot: 'bg-brand' },
  done: { label: '내보냄', cls: 'bg-ok-soft text-ok', dot: 'bg-ok' },
}

/** 확인 창을 띄우고 고객사를 지운다. 지웠으면 true */
export function removeClientWithConfirm(c: Client): boolean {
  const s = useStore.getState()
  const months = Object.values(s.workspaces)
    .filter((w) => w.clientId === c.id && w.files.length)
    .map((w) => w.period).sort()
    .map((p) => periodLabel(p).replace(/^\d{4}년 /, ''))
  const what = months.length ? `${months.join('·')} 작업, ` : ''
  if (!confirm(`${c.name}을(를) 지울까요?\n\n${what}과거 전표 학습, 이 고객 전용 규칙까지 이 브라우저에서 같이 지워져요. 되돌릴 수 없어요.`)) return false
  s.removeClient(c.id)
  const rs = useRunStore.getState()
  if (rs.intake?.clientId === c.id) rs.setIntake(null)
  toast(`${c.name}을(를) 지웠어요`)
  return true
}

/** 한 해의 기간 목록 (월 12개 / 분기 4개 / 반기 2개) */
export function periodsOfYear(year: number, period: 'monthly' | 'quarterly' | 'semiannual'): string[] {
  if (period === 'quarterly') return [1, 2, 3, 4].map((q) => `${year}-Q${q}`)
  if (period === 'semiannual') return [`${year}-H1`, `${year}-H2`]
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
}
