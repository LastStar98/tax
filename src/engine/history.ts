import type { UploadedFile } from '../domain/types'
import { ACCOUNTS } from '../domain/accounts'
import type { HistoryDict } from './normalize'
import { normBizNo, normName, parseAmount } from './util'

// 상대계정(돈·채권채무)은 학습하지 않는다. "어디에 썼나"를 나타내는 계정만 배운다.
const CONTROL = new Set(['101', '103', '108', '120', '135', '251', '253', '254', '255'])
const ALIAS: Record<string, string> = { 접대비: '813', 수수료비용: '831', 지급수수료: '831', 사무용품비: '829' }

export function accountCodeFromName(name: string): string | undefined {
  const n = name.replace(/\s/g, '')
  if (ALIAS[n]) return ALIAS[n]
  return ACCOUNTS.find((a) => a.name === n)?.code
}

export function learnHistory(f: UploadedFile, into: HistoryDict = {}): { dict: HistoryDict; lines: number } {
  const m = f.mapping
  let lines = 0
  for (const row of f.rows) {
    const cp = String(row[m.counterparty ?? -1] ?? '').trim()
    if (!cp) continue
    const codeRaw = m.accountCode !== undefined ? String(row[m.accountCode] ?? '').replace(/\D/g, '') : ''
    const nameRaw = m.account !== undefined ? String(row[m.account] ?? '').trim() : ''
    const code = codeRaw || (nameRaw ? accountCodeFromName(nameRaw) : undefined)
    if (!code || CONTROL.has(code)) continue
    const amt = parseAmount(row[m.debit ?? -1]) || parseAmount(row[m.credit ?? -1])
    if (!amt) continue
    const keys = [`n:${normName(cp)}`]
    const biz = m.bizNo !== undefined ? normBizNo(row[m.bizNo]) : ''
    if (biz.length === 10) keys.push(`b:${biz}`)
    for (const k of keys) {
      into[k] ??= {}
      into[k][code] = (into[k][code] ?? 0) + 1
    }
    lines++
  }
  return { dict: into, lines }
}

/**
 * accept: 이 거래에 맞는 계정만 남기는 거르개. 같은 거래처가 들어오기도 나가기도 하면
 * (예: 병원의 국민건강보험공단 = 진료비 입금 / 보험료 출금) 방향에 안 맞는 계정은 빼야 한다.
 */
export function lookupHistory(dict: HistoryDict | undefined, counterparty: string, bizNo?: string, accept: (account: string) => boolean = () => true) {
  if (!dict) return undefined
  const hit = (bizNo && dict[`b:${bizNo}`]) || dict[`n:${normName(counterparty)}`]
  if (!hit) return undefined
  const entries = Object.entries(hit).filter(([a]) => accept(a)).sort((a, b) => b[1] - a[1])
  if (!entries.length) return undefined
  const total = entries.reduce((s, [, n]) => s + n, 0)
  return { entries, total, top: entries[0][0], share: entries[0][1] / total, count: entries[0][1] }
}

export const historySize = (d: HistoryDict | undefined) => Object.keys(d ?? {}).filter((k) => k.startsWith('n:')).length
