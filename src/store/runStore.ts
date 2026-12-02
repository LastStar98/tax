import { create } from 'zustand'

/** AI 자동 실행 상태 (화면 표시용, 저장하지 않음) */
export interface AiRun { state: 'running' | 'done' | 'error' | 'skipped'; message: string; at: number }

/** 첫 화면 "정리 시작" 결과. 다른 화면에 갔다 와도 남아 있게 여기 둔다 (새로고침하면 사라짐). */
export interface IntakeJob {
  wsId: string; clientId: string; period: string; name: string; isNew: boolean
  files: number; skipped: number; rows: number; histRows: number
  first: { total: number; done: number; review: number; excluded: number; history: number; rules: number }
  matched: number; aiOn: boolean; aiCount?: number
}

export const useRunStore = create<{
  runs: Record<string, AiRun>; setRun: (wsId: string, r: Omit<AiRun, 'at'>) => void
  intake: IntakeJob | null; setIntake: (j: IntakeJob | null) => void
}>((set) => ({
  runs: {},
  intake: null,
  setIntake: (intake) => set({ intake }),
  setRun: (wsId, r) => set((s) => ({ runs: { ...s.runs, [wsId]: { ...r, at: Date.now() } } })),
}))
