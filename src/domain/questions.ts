import raw from '../../config/questions.json'
import type { FirmConfig } from './types'

export type OptValue = string | number
export interface QOption { value: OptValue; label: string; desc?: string; recommended?: boolean }
export interface Question {
  id: string; step: string; path: string; type: 'single' | 'multi'
  title: string; help: string; askWhy: string; options: QOption[]; default: OptValue | OptValue[]
}
export interface PipelineStep { id: string; label: string; desc: string }

export const QUESTIONS = raw.questions as Question[]
export const STEPS = raw.steps as PipelineStep[]

export function getPath(cfg: FirmConfig, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], cfg)
}
export function setPath(cfg: FirmConfig, path: string, value: unknown): FirmConfig {
  const next = structuredClone(cfg) as unknown as Record<string, unknown>
  const keys = path.split('.')
  let o = next
  keys.slice(0, -1).forEach((k) => { o = o[k] as Record<string, unknown> })
  o[keys[keys.length - 1]] = value
  return next as unknown as FirmConfig
}

export function optionLabel(qid: string, value: unknown): string {
  const q = QUESTIONS.find((x) => x.id === qid)
  if (!q) return String(value)
  const one = (v: unknown) => q.options.find((o) => o.value === v)?.label ?? String(v)
  return Array.isArray(value) ? value.map(one).join(', ') || '없음' : one(value)
}

export const INDUSTRY_LABEL: Record<string, string> = Object.fromEntries(
  QUESTIONS.find((q) => q.id === 'industries')!.options.map((o) => [o.value, o.label]),
)
export const ENTITY_LABEL: Record<string, string> = Object.fromEntries(
  QUESTIONS.find((q) => q.id === 'entityTypes')!.options.map((o) => [o.value, o.label]),
)
export const VAT_LABEL: Record<string, string> = { general: '일반과세', simplified: '간이과세', exempt: '면세' }
