/**
 * @dsh-external/dsh-diff-review — host half.
 *
 * Tracks file-editing tool calls (`edit` / `write` / `str_replace_editor`) per
 * session turn from the `session/event` feed, computes a unified diff and
 * +/− line counts for each touched file, and serves that data to the browser
 * half through two JSON endpoints:
 *
 *   GET /api/dsh-diff-review/turn?session=<id>&turn=<n>
 *   GET /api/dsh-diff-review/session?session=<id>
 *
 * Deliberately git-free: a workspace without a repository still gets a review
 * trail for every agent edit.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { createTwoFilesPatch } from 'diff'
import { readFile } from 'node:fs/promises'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'

export const name = '@dsh-external/dsh-diff-review'
export const inject: readonly string[] = []

const TRACKED_TOOLS = new Set(['edit', 'write', 'str_replace_editor'])

export interface FileChangeSummary {
  path: string
  plus: number
  minus: number
  diff: string
}

export interface TurnChangeSummary {
  turn: number
  files: FileChangeSummary[]
}

interface SessionLike {
  id?: string
  key?: string
  header?: { cwd?: string }
}

/** sessionId -> turn -> filePath -> change */
const changesBySession = new Map<string, Map<number, Map<string, FileChangeSummary>>>()
const latestTurnBySession = new Map<string, number>()

/** Debug mirror of the most recent session events (capped). */
const seenEvents: Array<{ type: string; session: string; name?: string }> = []

/** Debug mirror of the most recent /turn API requests (capped). */
const turnRequests: Array<{ session: string; turn: number; time: number }> = []

/** Debug mirror of client apply probes (capped). */
const clientHellos: Array<{ time: number; step: string; error: string; turn?: string }> = []

/** Persisted change log, keyed by session id. Survives plugin reloads. */
const STORAGE_DIR = join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'diff-review', 'sessions')

function storagePath(sessionId: string): string {
  return join(STORAGE_DIR, `${sessionId}.json`)
}

function persistSession(sessionId: string): void {
  const turns = changesBySession.get(sessionId)
  if (turns === undefined) return
  const payload: TurnChangeSummary[] = [...turns.entries()]
    .map(([turn, files]) => ({ turn, files: [...files.values()] }))
    .sort((a, b) => b.turn - a.turn)
  try {
    mkdirSync(STORAGE_DIR, { recursive: true })
    writeFileSync(storagePath(sessionId), JSON.stringify(payload))
  } catch {
    // Persistence is best-effort: the live in-memory trail still works.
  }
}

function loadSessionFromDisk(sessionId: string): void {
  if (changesBySession.has(sessionId)) return
  try {
    const raw = readFileSync(storagePath(sessionId), 'utf8')
    const turns = JSON.parse(raw) as TurnChangeSummary[]
    const map = new Map<number, Map<string, FileChangeSummary>>()
    for (const turn of turns) {
      const files = new Map<string, FileChangeSummary>()
      for (const file of turn.files) files.set(file.path, file)
      map.set(turn.turn, files)
    }
    changesBySession.set(sessionId, map)
    const maxTurn = [...map.keys()].sort((a, b) => b - a)[0]
    if (maxTurn !== undefined) latestTurnBySession.set(sessionId, maxTurn)
  } catch {
    // No persisted trail yet; keep the in-memory map absent.
  }
}

function sessionIdOf(session: SessionLike | undefined | null): string {
  return session?.id ?? session?.key ?? 'unknown'
}

function cwdOf(session: SessionLike | undefined | null): string {
  return session?.header?.cwd ?? process.cwd()
}

function resolveFilePath(session: SessionLike | undefined | null, rawPath: string): string {
  return isAbsolute(rawPath) ? rawPath : resolve(cwdOf(session), rawPath)
}

function turnOf(data: Record<string, unknown> | undefined, sessionId: string): number {
  const raw = data?.turn ?? data?.stepTurn ?? data?.step_turn
  const turn = typeof raw === 'number' && Number.isFinite(raw) ? raw : latestTurnBySession.get(sessionId) ?? 0
  if (turn > (latestTurnBySession.get(sessionId) ?? 0)) latestTurnBySession.set(sessionId, turn)
  return turn
}

function trackLatestTurn(sessionId: string, data: Record<string, unknown> | undefined): void {
  const raw = data?.turn
  const turn = typeof raw === 'number' && Number.isFinite(raw) ? raw : undefined
  if (turn !== undefined && turn > (latestTurnBySession.get(sessionId) ?? 0)) {
    latestTurnBySession.set(sessionId, turn)
  }
}

function diffLines(before: string, after: string): FileChangeSummary['diff'] {
  return createTwoFilesPatch('a', 'b', before, after, '', '', { context: 3 })
}

function countDiff(patch: string): { plus: number; minus: number } {
  let plus = 0
  let minus = 0
  for (const line of patch.split('\n')) {
    if (line.startsWith('+') && !line.startsWith('+++')) plus += 1
    else if (line.startsWith('-') && !line.startsWith('---')) minus += 1
  }
  return { plus, minus }
}

function computeAfter(toolName: string, args: Record<string, any>, before: string): string | null {
  if (toolName === 'write') {
    return typeof args.content === 'string' ? args.content : null
  }
  if (toolName === 'edit') {
    const oldString = typeof args.old_string === 'string' ? args.old_string : ''
    const newString = typeof args.new_string === 'string' ? args.new_string : ''
    if (oldString === '') return before // degenerate: no-op
    const index = before.indexOf(oldString)
    return index < 0 ? before : before.slice(0, index) + newString + before.slice(index + oldString.length)
  }
  if (toolName === 'str_replace_editor') {
    const command = String(args.command ?? '')
    if (command === 'create') return typeof args.file_text === 'string' ? args.file_text : null
    if (command === 'str_replace') {
      const oldStr = typeof args.old_str === 'string' ? args.old_str : ''
      const newStr = typeof args.new_str === 'string' ? args.new_str : ''
      if (oldStr === '') return before
      const index = before.indexOf(oldStr)
      return index < 0 ? before : before.slice(0, index) + newStr + before.slice(index + oldStr.length)
    }
    if (command === 'insert') {
      const newStr = typeof args.new_str === 'string' ? args.new_str : ''
      const insertLine = typeof args.insert_line === 'number' ? args.insert_line : 0
      const lines = before.split('\n')
      const at = Math.max(0, Math.min(insertLine, lines.length))
      lines.splice(at, 0, newStr)
      return lines.join('\n')
    }
    return null // view / undo_edit: no content change
  }
  return null
}

function upsert(sessionId: string, turn: number, filePath: string, change: FileChangeSummary): void {
  loadSessionFromDisk(sessionId)
  let turns = changesBySession.get(sessionId)
  if (turns === undefined) {
    turns = new Map()
    changesBySession.set(sessionId, turns)
  }
  let files = turns.get(turn)
  if (files === undefined) {
    files = new Map()
    turns.set(turn, files)
  }
  files.set(filePath, change)
  persistSession(sessionId)
}

async function handleToolCall(session: SessionLike | undefined | null, eventType: string, data: Record<string, any>): Promise<void> {
  const toolName = String(data?.name ?? data?.tool ?? '')
  if (!TRACKED_TOOLS.has(toolName)) return
  const rawArgs = data?.arguments ?? data?.args ?? data?.input ?? {}
  let args: Record<string, any>
  if (typeof rawArgs === 'string') {
    try {
      args = JSON.parse(rawArgs) as Record<string, any>
    } catch {
      return
    }
  } else {
    args = rawArgs as Record<string, any>
  }
  const rawPath = args?.file_path ?? args?.path ?? args?.file ?? ''
  if (typeof rawPath !== 'string' || rawPath === '') return

  const sessionId = sessionIdOf(session)
  const turn = turnOf(data, sessionId)
  const filePath = resolveFilePath(session, rawPath)

  let before = ''
  try {
    before = await readFile(filePath, 'utf8')
  } catch {
    before = '' // new file / not readable
  }

  const after = computeAfter(toolName, args, before)
  if (after === null || after === before) return

  const patch = diffLines(before, after)
  const { plus, minus } = countDiff(patch)
  upsert(sessionId, turn, filePath, { path: filePath, plus, minus, diff: patch })
}

function listForTurn(sessionId: string, turn: number): FileChangeSummary[] {
  loadSessionFromDisk(sessionId)
  return [...(changesBySession.get(sessionId)?.get(turn)?.values() ?? [])]
}

function listForSession(sessionId: string): TurnChangeSummary[] {
  loadSessionFromDisk(sessionId)
  const turns = changesBySession.get(sessionId)
  if (turns === undefined) return []
  return [...turns.entries()]
    .map(([turn, files]) => ({ turn, files: [...files.values()] }))
    .sort((a, b) => b.turn - a.turn)
}

function json(res: any, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

export function apply(ctx: Context): void {
  ctx.on('session/event' as any, (session: any, event: any) => {
    const data = event?.data ?? {}
    const sessionId = sessionIdOf(session as SessionLike)
    seenEvents.push({ type: String(event?.type ?? ''), session: sessionId, name: data?.name !== undefined ? String(data.name) : undefined })
    if (seenEvents.length > 30) seenEvents.shift()
    trackLatestTurn(sessionId, data)
    if (event?.type === 'tool/call') {
      void handleToolCall(session as SessionLike, String(event?.type ?? ''), data)
    }
  })

  // The webServer capability is optional (headless runs keep the plugin harmless).
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'prefix',
      path: '/api/dsh-diff-review',
      handler: (req: any, res: any) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        if (req.method !== 'GET') {
          json(res, 405, { ok: false, error: 'method-not-allowed' })
          return
        }
        if (url.pathname === '/api/dsh-diff-review/client-hello') {
          clientHellos.push({
            time: Date.now(),
            step: url.searchParams.get('step') ?? 'unknown',
            error: url.searchParams.get('error') ?? '',
            ...(url.searchParams.has('turn') ? { turn: url.searchParams.get('turn') ?? '' } : {}),
          })
          if (clientHellos.length > 20) clientHellos.shift()
          json(res, 200, { ok: true })
          return
        }
        if (url.pathname === '/api/dsh-diff-review/turn') {
          const sessionId = url.searchParams.get('session') ?? ''
          const turn = Number(url.searchParams.get('turn') ?? '0')
          turnRequests.push({ session: sessionId, turn, time: Date.now() })
          if (turnRequests.length > 50) turnRequests.shift()
          json(res, 200, { ok: true, files: listForTurn(sessionId, turn) })
          return
        }
        if (url.pathname === '/api/dsh-diff-review/session') {
          const sessionId = url.searchParams.get('session') ?? ''
          json(res, 200, {
            ok: true,
            turns: listForSession(sessionId),
            seen: seenEvents,
            latestTurns: Object.fromEntries(latestTurnBySession),
            turnRequests,
            clientHellos,
          })
          return
        }
        json(res, 404, { ok: false, error: 'not-found' })
      },
    }), '@dsh-external/dsh-diff-review: api routes')
  })
}
