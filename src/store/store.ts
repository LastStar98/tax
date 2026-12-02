import { create } from 'zustand'
import { persist, createJSONStorage, type StateStorage } from 'zustand/middleware'
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval'
import defaultConfig from '../../config/firm-config.json'
import type { Client, FirmConfig, Rule, Txn, UploadedFile, Workspace } from '../domain/types'
import { runPipeline } from '../engine/pipeline'
import { classifyTxn, confirm, mergeAi, type ClassifyContext } from '../engine/classify'
import { learnHistory } from '../engine/history'
import type { HistoryDict } from '../engine/normalize'
import type { ReconcileStats } from '../engine/reconcile'
import type { AiResultItem } from '../engine/ai'
import { uid } from '../engine/util'

// 모든 데이터는 이 브라우저의 IndexedDB 에만 저장된다 (서버 없음).
const idbStorage: StateStorage = {
  getItem: async (k) => (await idbGet(k)) ?? null,
  setItem: (k, v) => idbSet(k, v),
  removeItem: (k) => idbDel(k),
}

export const DEFAULT_CONFIG = defaultConfig as unknown as FirmConfig

interface State {
  config: FirmConfig
  /** 'file' = config/firm-config.json 을 그대로 씀 (Claude 가 파일을 고치면 바로 반영) · 'app' = 앱에서 마법사로 바꿈 */
  configSource: 'file' | 'app'
  useFileConfig: () => void
  clients: Client[]
  rules: Rule[]
  history: Record<string, HistoryDict>
  historyMeta: Record<string, { files: string[]; lines: number }>
  workspaces: Record<string, Workspace>
  stats: Record<string, ReconcileStats>
  aliasMaps: Record<string, Record<string, string>>

  setConfig: (c: FirmConfig) => void
  addClient: (c: Omit<Client, 'id' | 'createdAt'>) => Client
  updateClient: (c: Client) => void
  removeClient: (id: string) => void
  clearWorkspace: (wsId: string) => void
  addRule: (r: Omit<Rule, 'id'>) => void
  updateRule: (r: Rule) => void
  removeRule: (id: string) => void
  addHistory: (clientId: string, f: UploadedFile) => number
  clearHistory: (clientId: string) => void
  ensureWorkspace: (clientId: string, period: string) => string
  addFiles: (wsId: string, files: UploadedFile[]) => void
  updateFile: (wsId: string, f: UploadedFile) => void
  removeFile: (wsId: string, fileId: string) => void
  rerun: (wsId?: string) => void
  setAccount: (wsId: string, txnIds: string[], account: string) => void
  acceptSuggestion: (wsId: string, txnIds: string[]) => void
  setExcluded: (wsId: string, txnIds: string[], excluded: boolean) => void
  syncIndustries: () => void
  applyAi: (wsId: string, items: AiResultItem[]) => { applied: number; asAlternative: number; agreed: number }
  setAliasMap: (wsId: string, m: Record<string, string>) => void
  markExported: (wsId: string) => void
  resetAll: () => void
}

export const wsKey = (clientId: string, period: string) => `${clientId}:${period}`

export const useStore = create<State>()(
  persist(
    (set, get) => {
      const ctxFor = (clientId: string): ClassifyContext | undefined => {
        const s = get()
        const client = s.clients.find((c) => c.id === clientId)
        if (!client) return undefined
        return { cfg: s.config, client, userRules: s.rules, history: s.history[clientId] }
      }
      const pipe = (ws: Workspace): Workspace => {
        const ctx = ctxFor(ws.clientId)
        if (!ctx) return ws
        const { txns, stats } = runPipeline(ws.files, ws.txns, ctx)
        set((s) => ({ stats: { ...s.stats, [ws.id]: stats } }))
        return { ...ws, txns, updatedAt: new Date().toISOString() }
      }
      const patchWs = (wsId: string, fn: (ws: Workspace) => Workspace) =>
        set((s) => (s.workspaces[wsId] ? { workspaces: { ...s.workspaces, [wsId]: fn(s.workspaces[wsId]) } } : {}))
      const patchTxns = (wsId: string, ids: string[], fn: (t: Txn, ctx: ClassifyContext) => Txn) => {
        const ws = get().workspaces[wsId]
        const ctx = ws && ctxFor(ws.clientId)
        if (!ws || !ctx) return
        const idset = new Set(ids)
        patchWs(wsId, (w) => ({ ...w, exportedAt: undefined, txns: w.txns.map((t) => (idset.has(t.id) ? fn(t, ctx) : t)), updatedAt: new Date().toISOString(), touchedAt: new Date().toISOString() }))
      }

      return {
        config: DEFAULT_CONFIG,
        configSource: 'file',
        useFileConfig: () => { set({ config: DEFAULT_CONFIG, configSource: 'file' }); get().rerun() },
        clients: [],
        rules: [],
        history: {},
        historyMeta: {},
        workspaces: {},
        stats: {},
        aliasMaps: {},

        setConfig: (config) => { set({ config, configSource: 'app' }); get().rerun() },
        addClient: (c) => {
          const client: Client = { ...c, id: uid('c_'), createdAt: new Date().toISOString() }
          set((s) => ({ clients: [...s.clients, client] }))
          get().syncIndustries()
          return client
        },
        updateClient: (c) => { set((s) => ({ clients: s.clients.map((x) => (x.id === c.id ? c : x)) })); get().syncIndustries(); get().rerun() },
        // 고객사를 받았으면 그 업종은 취급하는 것 → 업종팩(규칙·계정)을 자동으로 켠다
        syncIndustries: () => {
          const s = get()
          const need = [...new Set(s.clients.map((c) => c.industry))].filter((i) => i !== 'general' && !s.config.industries.includes(i))
          if (need.length) set({ config: { ...s.config, industries: [...s.config.industries, ...need] }, configSource: 'app' })
        },
        removeClient: (id) => set((s) => {
          const gone = (wsId: string) => s.workspaces[wsId]?.clientId === id
          const { [id]: _h, ...history } = s.history
          const { [id]: _m, ...historyMeta } = s.historyMeta
          return {
            clients: s.clients.filter((c) => c.id !== id),
            workspaces: Object.fromEntries(Object.entries(s.workspaces).filter(([, w]) => w.clientId !== id)),
            rules: s.rules.filter((r) => r.clientId !== id),
            history, historyMeta, // 이 고객의 과거 전표 학습도 같이 지운다
            stats: Object.fromEntries(Object.entries(s.stats).filter(([k]) => !gone(k))),
            aliasMaps: Object.fromEntries(Object.entries(s.aliasMaps).filter(([k]) => !gone(k))),
          }
        }),
        clearWorkspace: (wsId) => set((s) => {
          // 한 달 자료만 비운다. 고객사·과거 전표 학습·규칙은 남긴다.
          const { [wsId]: _w, ...workspaces } = s.workspaces
          const { [wsId]: _s, ...stats } = s.stats
          const { [wsId]: _a, ...aliasMaps } = s.aliasMaps
          return { workspaces, stats, aliasMaps }
        }),
        addRule: (r) => { set((s) => ({ rules: [{ ...r, id: uid('r_') }, ...s.rules] })); get().rerun() },
        updateRule: (r) => { set((s) => ({ rules: s.rules.map((x) => (x.id === r.id ? r : x)) })); get().rerun() },
        removeRule: (id) => { set((s) => ({ rules: s.rules.filter((r) => r.id !== id) })); get().rerun() },
        addHistory: (clientId, f) => {
          const s = get()
          if (s.historyMeta[clientId]?.files.includes(f.name)) return 0 // 같은 과거 전표를 두 번 배우면 건수가 두 배로 부풀어진다
          const { dict, lines } = learnHistory(f, structuredClone(s.history[clientId] ?? {}))
          const meta = s.historyMeta[clientId] ?? { files: [], lines: 0 }
          set({ history: { ...s.history, [clientId]: dict }, historyMeta: { ...s.historyMeta, [clientId]: { files: [...meta.files, f.name], lines: meta.lines + lines } } })
          get().rerun()
          return lines
        },
        clearHistory: (clientId) => {
          set((s) => {
            const { [clientId]: _h, ...history } = s.history
            const { [clientId]: _m, ...historyMeta } = s.historyMeta
            return { history, historyMeta }
          })
          get().rerun()
        },
        ensureWorkspace: (clientId, period) => {
          const id = wsKey(clientId, period)
          if (!get().workspaces[id]) set((s) => ({ workspaces: { ...s.workspaces, [id]: { id, clientId, period, files: [], txns: [], updatedAt: new Date().toISOString() } } }))
          return id
        },
        addFiles: (wsId, files) => {
          // 과거 전표 파일은 작업 공간이 아니라 고객 학습 사전으로 보낸다
          const ws = get().workspaces[wsId]
          if (!ws) return
          const hist = files.filter((f) => f.kind === 'history' && !f.needsMapping)
          hist.forEach((f) => get().addHistory(ws.clientId, f))
          const rest = files.filter((f) => !hist.includes(f))
          patchWs(wsId, (w) => pipe({ ...w, exportedAt: undefined, touchedAt: new Date().toISOString(), files: [...w.files, ...rest] }))
        },
        updateFile: (wsId, f) => {
          const ws = get().workspaces[wsId]
          if (ws && f.kind === 'history' && !f.needsMapping) {
            get().addHistory(ws.clientId, f)
            patchWs(wsId, (w) => pipe({ ...w, files: w.files.filter((x) => x.id !== f.id) }))
            return
          }
          patchWs(wsId, (w) => pipe({ ...w, exportedAt: undefined, files: w.files.map((x) => (x.id === f.id ? f : x)) }))
        },
        removeFile: (wsId, fileId) => patchWs(wsId, (w) => pipe({ ...w, exportedAt: undefined, files: w.files.filter((x) => x.id !== fileId), txns: w.txns.filter((t) => t.fileId !== fileId) })),
        rerun: (wsId) => {
          const ids = wsId ? [wsId] : Object.keys(get().workspaces)
          ids.forEach((id) => patchWs(id, pipe))
        },
        setAccount: (wsId, ids, account) => patchTxns(wsId, ids, (t, ctx) => confirm(t, account, ctx)),
        acceptSuggestion: (wsId, ids) => patchTxns(wsId, ids, (t, ctx) => (t.cls?.account ? confirm(t, t.cls.account, ctx) : t)),
        setExcluded: (wsId, ids, excluded) => patchTxns(wsId, ids, (t) => ({ ...t, excluded, userExcluded: excluded })),
        applyAi: (wsId, items) => {
          const byId = new Map(items.map((i) => [i.id, i]))
          const out = { applied: 0, asAlternative: 0, agreed: 0 }
          patchTxns(wsId, items.map((i) => i.id), (t, ctx) => {
            const r = byId.get(t.id)
            if (!r || t.cls?.status === 'confirmed') return t
            // 규칙 결과를 새로 계산한 뒤(이전 AI 반영분 제거) AI 의견과 합친다
            const base: Txn = { ...t, ai: { account: r.account, confidence: r.confidence, reason: r.reason }, cls: classifyTxn({ ...t, cls: undefined }, ctx) }
            const m = mergeAi(base, ctx)
            if (!m) return base
            out[m.kind === 'alt' ? 'asAlternative' : m.kind]++
            return { ...base, cls: m.cls }
          })
          return out
        },
        setAliasMap: (wsId, m) => set((s) => ({ aliasMaps: { ...s.aliasMaps, [wsId]: m } })),
        markExported: (wsId) => patchWs(wsId, (w) => ({ ...w, exportedAt: new Date().toISOString(), touchedAt: new Date().toISOString() })),
        resetAll: () => set({ config: DEFAULT_CONFIG, configSource: 'file', clients: [], rules: [], history: {}, historyMeta: {}, workspaces: {}, stats: {}, aliasMaps: {} }),
      }
    },
    {
      name: 'gijang-proto', storage: createJSONStorage(() => idbStorage), version: 1,
      // 앱에서 설정을 바꾼 적이 없으면 항상 파일 설정을 쓴다
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>
        const merged = { ...current, ...p }
        if (p.configSource !== 'app') merged.config = DEFAULT_CONFIG
        return merged
      },
    },
  ),
)
