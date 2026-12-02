import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type ButtonHTMLAttributes } from 'react'
import { create } from 'zustand'
import { createPortal } from 'react-dom'
import { Bot, BookOpen, Building2, ChevronDown, Hand, Layers, Link2, Search, Sparkles, X, Zap, CircleHelp } from 'lucide-react'
import type { Classification } from '../domain/types'
import { accountName, visibleAccounts, type Account } from '../domain/accounts'
import { useStore } from '../store/store'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// ───────── Button ─────────
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'ai'; size?: 'sm' | 'md' | 'lg' }
export function Button({ variant = 'secondary', size = 'md', className, ...p }: BtnProps) {
  const v = {
    primary: 'bg-brand text-white hover:bg-brand-hover border-brand',
    secondary: 'bg-surface text-ink border-line hover:bg-bg',
    ghost: 'bg-transparent text-ink-2 border-transparent hover:bg-line-soft',
    danger: 'bg-surface text-err border-line hover:bg-err-soft',
    ai: 'bg-ai text-white border-ai hover:opacity-90',
  }[variant]
  const s = { sm: 'h-7 px-2.5 text-[13px] gap-1', md: 'h-8 px-3 text-[13px] gap-1.5', lg: 'h-10 px-4 text-sm gap-2' }[size]
  return <button {...p} className={cx('inline-flex items-center justify-center rounded-[6px] border font-medium transition-colors disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap', v, s, className)} />
}

export function Badge({ tone = 'gray', children, className }: { tone?: 'gray' | 'blue' | 'green' | 'amber' | 'red' | 'violet'; children: ReactNode; className?: string }) {
  const t = {
    gray: 'bg-line-soft text-ink-2', blue: 'bg-brand-soft text-brand', green: 'bg-ok-soft text-ok',
    amber: 'bg-warn-soft text-warn', red: 'bg-err-soft text-err', violet: 'bg-ai-soft text-ai',
  }[tone]
  return <span className={cx('inline-flex items-center gap-1 rounded px-1.5 h-5 text-[11px] font-semibold whitespace-nowrap', t, className)}>{children}</span>
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex min-w-[18px] h-[18px] items-center justify-center rounded border border-line bg-surface px-1 text-[11px] font-semibold text-ink-2 shadow-[0_1px_0_#E5E8EB]">{children}</kbd>
}

export function Card({ children, className, title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cx('rounded-[10px] border border-line bg-surface', className)}>
      {title && <header className="flex items-center justify-between border-b border-line-soft px-4 h-11"><h3 className="text-[13px] font-semibold">{title}</h3>{action}</header>}
      {children}
    </section>
  )
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'brand' | 'warn' | 'ok' | 'ai' }) {
  const c = tone ? { brand: 'text-brand', warn: 'text-warn', ok: 'text-ok', ai: 'text-ai' }[tone] : 'text-ink'
  return (
    <div className="rounded-[10px] border border-line bg-surface px-4 py-3">
      <div className="text-[12px] text-ink-3 font-medium">{label}</div>
      <div className={cx('mt-1 text-[22px] font-semibold num leading-tight', c)}>{value}</div>
      {sub && <div className="mt-0.5 text-[12px] text-ink-3">{sub}</div>}
    </div>
  )
}

export function EmptyState({ icon, title, desc, children }: { icon?: ReactNode; title: string; desc?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      {icon && <div className="mb-3 grid h-11 w-11 place-items-center rounded-full bg-line-soft text-ink-3">{icon}</div>}
      <div className="text-[15px] font-semibold">{title}</div>
      {desc && <div className="mt-1 max-w-md text-[13px] text-ink-2">{desc}</div>}
      {children && <div className="mt-4 flex gap-2">{children}</div>}
    </div>
  )
}

// ───────── 확신도 · 근거 ─────────
export function Confidence({ value, threshold }: { value: number; threshold: number }) {
  const pct = Math.round(value * 100)
  const tone = value >= threshold ? 'bg-ok' : value >= 0.6 ? 'bg-warn-dot' : 'bg-err'
  return (
    <span className="inline-flex items-center gap-1.5 num text-[12px] text-ink-2" title={`확신도 ${pct}% · 자동 확정 기준 ${Math.round(threshold * 100)}%`}>
      <span className={cx('h-2 w-2 rounded-full', tone)} />{value ? `${pct}%` : '—'}
    </span>
  )
}

const LAYER_ICON: Record<Classification['layer'], { icon: ReactNode; cls: string; label: string }> = {
  client: { icon: <Building2 size={12} />, cls: 'text-brand bg-brand-soft', label: '고객별' },
  history: { icon: <BookOpen size={12} />, cls: 'text-ok bg-ok-soft', label: '과거 전표' },
  firm: { icon: <Zap size={12} />, cls: 'text-brand bg-brand-soft', label: '사무소' },
  industry: { icon: <Layers size={12} />, cls: 'text-ink-2 bg-line-soft', label: '업종팩' },
  common: { icon: <Zap size={12} />, cls: 'text-ink-2 bg-line-soft', label: '공통' },
  ai: { icon: <Sparkles size={12} />, cls: 'text-ai bg-ai-soft', label: 'AI' },
  manual: { icon: <Hand size={12} />, cls: 'text-ink bg-line-soft', label: '직접' },
  none: { icon: <CircleHelp size={12} />, cls: 'text-err bg-err-soft', label: '근거 없음' },
}
export function LayerTag({ layer, reason }: { layer: Classification['layer']; reason?: string }) {
  const l = LAYER_ICON[layer]
  const isMatch = reason?.startsWith('대조')
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5" title={reason}>
      <span className={cx('inline-flex h-5 shrink-0 items-center gap-1 rounded px-1.5 text-[11px] font-semibold', isMatch ? 'text-brand bg-brand-soft' : l.cls)}>
        {isMatch ? <Link2 size={12} /> : l.icon}{isMatch ? '대조' : l.label}
      </span>
      {reason && <span className="truncate text-[12px] text-ink-3">{reason.replace(/^(공통 규칙|업종팩|사무소 규칙|고객별 규칙|과거 전표|AI|대조): ?/, '')}</span>}
    </span>
  )
}

export { Bot }

// ───────── 계정 선택 (콤보박스) ─────────
export function AccountPicker({ value, onChange, open: openProp, onOpenChange, compact, placeholder = '계정 선택' }: {
  value: string; onChange: (code: string) => void; open?: boolean; onOpenChange?: (o: boolean) => void; compact?: boolean; placeholder?: string
}) {
  const cfg = useStore((s) => s.config)
  const accounts = useMemo(() => visibleAccounts(cfg), [cfg])
  const [openState, setOpenState] = useState(false)
  const open = openProp ?? openState
  const setOpen = (o: boolean) => { setOpenState(o); onOpenChange?.(o) }
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const btn = useRef<HTMLButtonElement>(null)
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return accounts
    return accounts.filter((a) => a.code.startsWith(s) || a.name.toLowerCase().includes(s) || (a.keywords ?? '').toLowerCase().includes(s))
  }, [q, accounts])
  useLayoutEffect(() => {
    if (!open || !btn.current) return
    const r = btn.current.getBoundingClientRect()
    const h = 320
    setPos({ top: r.bottom + h > window.innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4, left: Math.min(r.left, window.innerWidth - 280) })
    setQ(''); setHi(0)
  }, [open])
  const pick = (a: Account) => { onChange(a.code); setOpen(false) }
  return (
    <>
      <button ref={btn} type="button" onClick={(e) => { e.stopPropagation(); setOpen(!open) }}
        className={cx('inline-flex max-w-full items-center gap-1.5 rounded-[6px] border text-left transition-colors', compact ? 'h-7 px-2' : 'h-8 px-2.5', value ? 'border-line bg-surface hover:border-ink-3' : 'border-dashed border-err/50 bg-err-soft/40 text-err')}>
        {value ? <><span className="num text-[12px] text-ink-3">{value}</span><span className="truncate text-[13px] font-medium">{accountName(value)}</span></> : <span className="text-[13px]">{placeholder}</span>}
        <ChevronDown size={14} className="shrink-0 text-ink-3" />
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-50" onMouseDown={() => setOpen(false)}>
          <div className="fixed w-[272px] overflow-hidden rounded-[10px] border border-line bg-surface shadow-[0_12px_32px_rgba(25,31,40,.14)]" style={pos} onMouseDown={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 border-b border-line-soft px-3 h-10">
              <Search size={14} className="text-ink-3" />
              <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setHi(0) }} placeholder="코드나 이름으로 찾기 (예: 830, 소모)"
                className="w-full bg-transparent text-[13px] outline-none placeholder:text-ink-3"
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, list.length - 1)) }
                  if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)) }
                  if (e.key === 'Enter' && list[hi]) { e.preventDefault(); pick(list[hi]) }
                  if (e.key === 'Escape') setOpen(false)
                  e.stopPropagation()
                }} />
            </div>
            <ul className="max-h-[272px] overflow-auto py-1">
              {list.map((a, i) => (
                <li key={a.code}>
                  <button type="button" onMouseEnter={() => setHi(i)} onClick={() => pick(a)}
                    className={cx('flex w-full items-center gap-2 px-3 h-8 text-left text-[13px]', i === hi && 'bg-brand-soft', a.code === value && 'font-semibold')}>
                    <span className="num w-9 text-[12px] text-ink-3">{a.code}</span>
                    <span className="flex-1 truncate">{a.name}</span>
                    <span className="text-[11px] text-ink-3">{a.group}</span>
                    {a.vatBlocked && <Badge tone="amber">불공제</Badge>}
                  </button>
                </li>
              ))}
              {!list.length && <li className="px-3 py-6 text-center text-[13px] text-ink-3">맞는 계정이 없어요</li>}
            </ul>
          </div>
        </div>, document.body)}
    </>
  )
}

// ───────── Modal ─────────
export function Modal({ open, onClose, title, children, width = 560, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; width?: number; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-40 grid place-items-center bg-[rgba(25,31,40,.32)] p-6" onMouseDown={onClose}>
      <div className="flex max-h-full w-full flex-col overflow-hidden rounded-[12px] bg-surface shadow-[0_24px_64px_rgba(25,31,40,.24)]" style={{ maxWidth: width }} onMouseDown={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-line-soft px-5 h-13 py-3">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded p-1 text-ink-3 hover:bg-line-soft"><X size={16} /></button>
        </header>
        <div className="overflow-auto">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-line-soft px-5 py-3">{footer}</footer>}
      </div>
    </div>, document.body)
}

// ───────── Toast ─────────
interface ToastItem { id: number; text: ReactNode; actions?: { label: string; onClick: () => void; primary?: boolean }[]; ttl?: number }
const useToasts = create<{ items: ToastItem[]; push: (t: Omit<ToastItem, 'id'>) => void; drop: (id: number) => void }>((set) => ({
  items: [],
  push: (t) => {
    const id = Date.now() + Math.random()
    set((s) => ({ items: [...s.items.slice(-2), { ...t, id }] }))
    setTimeout(() => set((s) => ({ items: s.items.filter((x) => x.id !== id) })), t.ttl ?? 4500)
  },
  drop: (id) => set((s) => ({ items: s.items.filter((x) => x.id !== id) })),
}))
export const toast = (text: ReactNode, opts: Omit<ToastItem, 'id' | 'text'> = {}) => useToasts.getState().push({ text, ...opts })
export function Toaster() {
  const { items, drop } = useToasts()
  return createPortal(
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
      {items.map((t) => (
        <div key={t.id} className="toast-in pointer-events-auto flex items-center gap-3 rounded-[10px] bg-ink px-4 py-2.5 text-[13px] text-white shadow-lg">
          <span>{t.text}</span>
          {t.actions?.map((a) => (
            <button key={a.label} onClick={() => { a.onClick(); drop(t.id) }}
              className={cx('rounded-[6px] px-2.5 h-7 text-[12px] font-semibold', a.primary ? 'bg-brand text-white' : 'bg-white/10 text-white hover:bg-white/20')}>{a.label}</button>
          ))}
          <button onClick={() => drop(t.id)} className="text-white/50 hover:text-white"><X size={14} /></button>
        </div>
      ))}
    </div>, document.body)
}

// ───────── Dropzone ─────────
export function Dropzone({ onFiles, accept = '.xlsx,.xls,.csv', children, className, compact }: { onFiles: (f: File[]) => void; accept?: string; children?: ReactNode; className?: string; compact?: boolean }) {
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const fs = [...e.dataTransfer.files]; if (fs.length) onFiles(fs) }}
      onClick={() => input.current?.click()}
      className={cx('cursor-pointer rounded-[10px] border-2 border-dashed transition-colors', over ? 'border-brand bg-brand-soft' : 'border-line bg-surface hover:border-ink-3', compact ? 'p-4' : 'p-8', className)}>
      <input ref={input} type="file" multiple accept={accept} hidden onChange={(e) => { const fs = [...(e.target.files ?? [])]; if (fs.length) onFiles(fs); e.target.value = '' }} />
      {children}
    </div>
  )
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; count?: number }[] }) {
  return (
    <div className="inline-flex rounded-[8px] bg-line-soft p-0.5">
      {options.map((o) => (
        <button key={o.value} onClick={() => onChange(o.value)}
          className={cx('inline-flex items-center gap-1.5 rounded-[6px] px-3 h-7 text-[13px] font-medium transition-colors', value === o.value ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,.08)]' : 'text-ink-2 hover:text-ink')}>
          {o.label}{o.count !== undefined && <span className={cx('num rounded px-1 text-[11px]', value === o.value ? 'bg-line-soft text-ink-2' : 'text-ink-3')}>{o.count}</span>}
        </button>
      ))}
    </div>
  )
}
