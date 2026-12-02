import { useEffect, useState } from 'react'
import { NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { LayoutGrid, ListChecks, Settings2, Wand2, Lock, Sparkles, Cpu, CircleAlert } from 'lucide-react'
import { useStore } from './store/store'
import { Toaster, cx } from './components/ui'
import Dashboard from './pages/Dashboard'
import Setup from './pages/Setup'
import ClientPage from './pages/ClientPage'
import Workspace from './pages/Workspace'
import Rules from './pages/Rules'
import Settings from './pages/Settings'

const AI_BADGE = {
  rules_only: { icon: <Lock size={13} />, label: '완전 로컬 · 규칙만', cls: 'text-ok' },
  claude_masked: { icon: <Sparkles size={13} />, label: 'Claude 구독 · 사람·번호 가림', cls: 'text-ai' },
  claude_pseudonymized: { icon: <Sparkles size={13} />, label: 'Claude 구독 · 거래처명 전부 가림', cls: 'text-ai' },
  claude_subscription: { icon: <Sparkles size={13} />, label: 'Claude 구독 · 원본', cls: 'text-ai' },
  local_llm: { icon: <Cpu size={13} />, label: '로컬 LLM', cls: 'text-ink-2' },
}

function Sidebar() {
  const cfg = useStore((s) => s.config)
  const ai = AI_BADGE[cfg.aiMode]
  const item = (to: string, icon: React.ReactNode, label: string, end = false) => (
    <NavLink to={to} end={end} className={({ isActive }) => cx('flex items-center gap-2.5 rounded-[6px] px-2.5 h-8 text-[13px] font-medium', isActive ? 'bg-brand-soft text-brand' : 'text-ink-2 hover:bg-line-soft hover:text-ink')}>
      {icon}{label}
    </NavLink>
  )
  return (
    <aside className="flex w-[220px] shrink-0 flex-col border-r border-line bg-surface">
      <div className="flex items-center gap-2 px-4 h-14">
        <div className="grid h-7 w-7 place-items-center rounded-[7px] bg-brand text-[13px] font-bold text-white">기</div>
        <div className="leading-tight">
          <div className="text-[14px] font-bold">기장 자동화</div>
          <div className="text-[11px] text-ink-3">프로토타입 v0.1</div>
        </div>
      </div>
      <nav className="flex flex-col gap-0.5 px-2 pt-2">
        {item('/', <LayoutGrid size={16} />, '고객사', true)}
        {item('/rules', <ListChecks size={16} />, '분류 규칙')}
        {item('/settings', <Settings2 size={16} />, '사무소 설정')}
        {item('/setup', <Wand2 size={16} />, '초기 설정 마법사')}
      </nav>
      <div className="mt-auto space-y-2 p-3">
        {cfg.unknowns.length > 0 && (
          <NavLink to="/settings" className="flex items-start gap-2 rounded-[8px] bg-warn-soft px-3 py-2 text-[12px] text-warn">
            <CircleAlert size={14} className="mt-0.5 shrink-0" />
            <span>설정 {cfg.unknowns.length}개가 <b>기본값</b>이에요. 세무사님 확인이 필요해요.</span>
          </NavLink>
        )}
        <div className="rounded-[8px] border border-line px-3 py-2">
          <div className="text-[11px] text-ink-3">AI 처리 방식</div>
          <div className={cx('mt-0.5 flex items-center gap-1.5 text-[12px] font-semibold', ai.cls)}>{ai.icon}{ai.label}</div>
          <div className="mt-1 text-[11px] leading-snug text-ink-3">자료는 이 브라우저 안에서만 처리돼요.</div>
        </div>
      </div>
    </aside>
  )
}

function useHydrated() {
  const [ok, setOk] = useState(useStore.persist.hasHydrated())
  useEffect(() => (ok ? undefined : useStore.persist.onFinishHydration(() => setOk(true))), [ok])
  return ok
}

export default function App() {
  const loc = useLocation()
  const hydrated = useHydrated()
  if (!hydrated) return <div className="grid h-full place-items-center text-[13px] text-ink-3">불러오는 중…</div>
  const fullscreen = loc.pathname.startsWith('/setup')
  return (
    <div className="flex h-full">
      {!fullscreen && <Sidebar />}
      <main className="min-w-0 flex-1 overflow-auto">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/setup" element={<Setup />} />
          <Route path="/c/:clientId" element={<ClientPage />} />
          <Route path="/w/:clientId/:period/:step?" element={<Workspace />} />
          <Route path="/rules" element={<Rules />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>
      </main>
      <Toaster />
    </div>
  )
}
