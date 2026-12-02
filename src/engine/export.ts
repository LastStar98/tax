import * as XLSX from 'xlsx'
import type { Client, JournalEntry, Program } from '../domain/types'
import { accountName } from '../domain/accounts'

// ⚠ 각 프로그램의 "엑셀 올리기" 서식은 버전마다 다를 수 있다.
//    아래 열 구성은 프로토타입용 추정치이며, 실제 프로그램의 엑셀 서식 파일로 맞춰야 한다 (verified: false).
export interface ExportFormat {
  program: Program
  label: string
  verified: boolean
  note: string
  columns: string[]
  row: (e: JournalEntry, lineIdx: number, no: number) => (string | number)[]
}

const side = (s: 'debit' | 'credit') => (s === 'debit' ? 3 : 4) // 세무사랑/더존 일반전표 구분: 3차변 4대변

export const FORMATS: Record<Program, ExportFormat> = {
  semusarang: {
    program: 'semusarang', label: '세무사랑 Pro · 일반전표 엑셀', verified: false,
    note: '세무사랑 [회계관리 > 기타전표입력 > F11 엑셀작업 > 엑셀서식올리기]용 추정 서식. 실제 서식 파일과 열 순서를 대조해 주세요.',
    columns: ['월', '일', '구분', '계정코드', '계정과목', '거래처코드', '거래처명', '적요', '차변', '대변'],
    row: (e, i) => {
      const l = e.lines[i]
      return [Number(e.date.slice(5, 7)), Number(e.date.slice(8, 10)), side(l.side), l.account, accountName(l.account), '', l.counterparty ?? '', e.memo, l.side === 'debit' ? l.amount : 0, l.side === 'credit' ? l.amount : 0]
    },
  },
  smarta: {
    program: 'smarta', label: '더존 Smart A · 전표 엑셀', verified: false,
    note: '더존 Smart A 엑셀 전표 올리기용 추정 서식. 실제 서식과 대조가 필요합니다.',
    columns: ['일자', '번호', '구분', '계정코드', '계정과목', '거래처', '적요', '차변', '대변'],
    row: (e, i, no) => {
      const l = e.lines[i]
      return [e.date.replace(/-/g, ''), no, side(l.side), l.account, accountName(l.account), l.counterparty ?? '', e.memo, l.side === 'debit' ? l.amount : 0, l.side === 'credit' ? l.amount : 0]
    },
  },
  wehago: {
    program: 'wehago', label: '더존 WEHAGO T · 전표 엑셀', verified: false,
    note: 'WEHAGO T 전표 업로드용 추정 서식. 실제 서식과 대조가 필요합니다.',
    columns: ['전표일자', '전표번호', '차대구분', '계정코드', '계정명', '거래처명', '사업자번호', '적요', '금액'],
    row: (e, i, no) => {
      const l = e.lines[i]
      return [e.date, no, l.side === 'debit' ? '차변' : '대변', l.account, accountName(l.account), l.counterparty ?? '', l.bizNo ?? '', e.memo, l.amount]
    },
  },
  generic: {
    program: 'generic', label: '범용 엑셀 (표준 분개장)', verified: true,
    note: '어느 프로그램에도 맞추지 않은 표준 분개장 형식입니다.',
    columns: ['전표번호', '일자', '증빙', '계정코드', '계정과목', '거래처', '사업자번호', '적요', '차변', '대변'],
    row: (e, i, no) => {
      const l = e.lines[i]
      return [no, e.date, e.evidence ?? '', l.account, accountName(l.account), l.counterparty ?? '', l.bizNo ?? '', e.memo, l.side === 'debit' ? l.amount : 0, l.side === 'credit' ? l.amount : 0]
    },
  },
}

export function exportJournal(entries: JournalEntry[], program: Program, client: Client, period: string) {
  const fmt = FORMATS[program]
  const aoa: (string | number)[][] = [fmt.columns]
  entries.forEach((e, idx) => e.lines.forEach((_, i) => aoa.push(fmt.row(e, i, idx + 1))))
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  ws['!cols'] = fmt.columns.map((c) => ({ wch: Math.max(6, c.length * 2 + 4) }))
  const info = XLSX.utils.aoa_to_sheet([
    ['고객사', client.name], ['사업자번호', client.bizNo], ['기간', period], ['서식', fmt.label],
    ['서식 검증 여부', fmt.verified ? '검증됨' : '미검증 — 실제 프로그램 서식과 대조 필요'], ['안내', fmt.note], ['전표 수', entries.length],
  ])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, '전표')
  XLSX.utils.book_append_sheet(wb, info, '정보')
  XLSX.writeFile(wb, `${client.name}_${period}_전표_${fmt.program}.xlsx`)
}
