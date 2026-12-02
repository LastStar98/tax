import type { Plugin } from 'vite'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { exec } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

/**
 * 이 PC의 Claude Code(구독)를 앱이 직접 부르는 로컬 연결.
 *
 * - `npm run dev` 로 앱을 띄웠을 때만 있다. 정적 빌드(dist)에는 없다 → 그때는 수동 방식(묶음 파일 내려받기)으로.
 * - 앱(브라우저) → 이 PC의 개발 서버(127.0.0.1) → `claude -p "/classify ..."` → 결과 JSON → 앱.
 *   앱이 외부 API를 부르지 않는 건 그대로다. Claude Code가 구독 계정으로 처리한다.
 * - 다른 웹사이트가 이 주소를 몰래 부르지 못하게 Host·Origin 을 확인하고, 사용자 정의 머리글(x-gijang)을 요구한다.
 */

type Status = { available: boolean; version?: string; error?: string }

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/
const TIMEOUT_MS = 10 * 60 * 1000

function sh(cmd: string, cwd: string, timeout: number): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve) => {
    exec(cmd, { cwd, timeout, windowsHide: true, maxBuffer: 10 * 1024 * 1024, encoding: 'utf8' }, (e, out, err) => {
      resolve({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: String(out), err: String(err || e?.message || '') })
    })
  })
}

function json(res: ServerResponse, code: number, body: unknown) {
  res.statusCode = code
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

function readBody(req: IncomingMessage, limit = 5 * 1024 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => { size += c.length; if (size > limit) { reject(new Error('묶음이 너무 커요')); req.destroy() } else chunks.push(c) })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

export function claudeBridge(): Plugin {
  let root = process.cwd()
  let status: Status | null = null
  let queue: Promise<unknown> = Promise.resolve()

  const allowed = (req: IncomingMessage) => {
    if (!LOCAL.test(req.headers.host ?? '')) return false
    const origin = req.headers.origin
    if (origin && !LOCAL_ORIGIN.test(origin)) return false
    return req.headers['x-gijang'] === '1'
  }

  const getStatus = async (): Promise<Status> => {
    if (status?.available) return status
    const r = await sh('claude --version', root, 20_000)
    status = r.code === 0 ? { available: true, version: r.out.trim() } : { available: false, error: 'Claude Code(claude 명령)를 찾지 못했어요' }
    return status
  }

  const classify = async (batch: unknown) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}` // 영숫자·밑줄만 → 명령줄에 그대로 넣어도 안전
    const inFile = path.join(root, 'ai-inbox', `ai-batch_${id}.json`)
    const outFile = path.join(root, 'ai-outbox', `ai-result_${id}.json`)
    try {
      await mkdir(path.dirname(inFile), { recursive: true })
      await mkdir(path.dirname(outFile), { recursive: true })
      await writeFile(inFile, JSON.stringify(batch, null, 2), 'utf8')
      const r = await sh(`claude -p "/classify ai-batch_${id}.json" --allowedTools "Read,Write,Glob,LS"`, root, TIMEOUT_MS)
      let text: string
      try { text = await readFile(outFile, 'utf8') }
      catch { throw new Error(`Claude Code가 결과 파일을 만들지 못했어요${r.err ? `: ${r.err.slice(0, 300)}` : ''}${r.out ? ` / ${r.out.slice(0, 300)}` : ''}`) }
      return JSON.parse(text)
    } finally {
      // 고객 자료가 디스크에 남지 않게 지운다
      await rm(inFile, { force: true }).catch(() => {})
      await rm(outFile, { force: true }).catch(() => {})
    }
  }

  const handler = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = req.url?.split('?')[0] ?? ''
    if (!url.startsWith('/__local/claude/')) return next()
    if (!allowed(req)) return json(res, 403, { error: '이 PC에서 연 앱에서만 쓸 수 있어요' })
    try {
      if (url === '/__local/claude/status' && req.method === 'GET') return json(res, 200, await getStatus())
      if (url === '/__local/claude/classify' && req.method === 'POST') {
        const batch = JSON.parse(await readBody(req))
        if (batch?.kind !== 'gijang-ai-batch' || !Array.isArray(batch.items)) return json(res, 400, { error: '묶음 형식이 아니에요' })
        if (!(await getStatus()).available) return json(res, 503, { error: status?.error })
        // Claude Code 는 한 번에 하나씩 (같은 폴더를 쓰므로)
        const job = queue.then(() => classify(batch))
        queue = job.catch(() => {})
        return json(res, 200, await job)
      }
      return json(res, 404, { error: '없는 주소' })
    } catch (e) {
      return json(res, 500, { error: (e as Error).message })
    }
  }

  return {
    name: 'gijang-claude-bridge',
    configResolved(c) { root = c.root },
    configureServer(s) { s.middlewares.use(handler) },
    configurePreviewServer(s) { s.middlewares.use(handler) },
  }
}
