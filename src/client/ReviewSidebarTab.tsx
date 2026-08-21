/**
 * ReviewSidebarTab — the dsh-better-sidebar "审阅" tab.
 *
 * Lists every turn that touched files in the current session; clicking a file
 * opens the sidebar's built-in diff tab for that worktree path.
 */
import { useEffect, useState, type CSSProperties, type ReactElement } from 'react'
import type { TabComponentProps } from 'dsh-better-sidebar'
import { fetchSession, shortPath, type TurnChangeSummary } from './types.ts'

export function ReviewSidebarTab({ ctx, scope, visible }: TabComponentProps): ReactElement {
  const sessionId = scope.sessionId
  const [turns, setTurns] = useState<TurnChangeSummary[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!visible) return undefined
    let alive = true
    const load = async (): Promise<void> => {
      const next = await fetchSession(sessionId)
      if (alive) {
        setTurns(next)
        setLoading(false)
      }
    }
    void load()
    const timer = setInterval(() => void load(), 3000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [visible, sessionId])

  const openDiff = (path: string): void => {
    ctx.betterSidebar.openTab({
      type: 'diff',
      title: shortPath(path),
      diff: { kind: 'worktree', path, staged: false },
    }, scope)
  }

  if (loading) {
    return <div style={emptyStyle}>正在读取文件改动…</div>
  }

  if (turns.length === 0) {
    return <div style={emptyStyle}>本轮会话还没有文件改动记录。</div>
  }

  const totalFiles = turns.reduce((sum, turn) => sum + turn.files.length, 0)
  const totalPlus = turns.reduce((sum, turn) => sum + turn.files.reduce((s, f) => s + f.plus, 0), 0)
  const totalMinus = turns.reduce((sum, turn) => sum + turn.files.reduce((s, f) => s + f.minus, 0), 0)

  return (
    <div style={rootStyle}>
      <div style={headStyle}>
        <span style={titleStyle}>文件改动审阅</span>
        <span style={summaryStyle}>{totalFiles} 文件 · +{totalPlus} −{totalMinus}</span>
      </div>
      {turns.map(turn => (
        <section key={turn.turn} style={turnStyle}>
          <header style={turnHeaderStyle}>第 {turn.turn} 轮 · {turn.files.length} 个文件</header>
          {turn.files.map(file => (
            <button key={file.path} type="button" style={fileRowStyle} title={file.path} onClick={() => openDiff(file.path)}>
              <span style={filePathStyle}>{file.path}</span>
              <span style={fileStatStyle}>+{file.plus} −{file.minus}</span>
            </button>
          ))}
        </section>
      ))}
    </div>
  )
}

const rootStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  padding: 12,
  overflowY: 'auto',
  height: '100%',
  boxSizing: 'border-box',
  fontFamily: 'ui-monospace, "Cascadia Mono", "SFMono-Regular", Consolas, monospace',
  fontSize: 12,
  lineHeight: 1.5,
}

const headStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 10,
}

const titleStyle: CSSProperties = {
  color: 'var(--dsw-alias-label-primary, #f2f6fc)',
  fontSize: 14,
  fontWeight: 520,
}

const summaryStyle: CSSProperties = {
  color: 'var(--dsw-alias-label-tertiary, #718096)',
  fontVariantNumeric: 'tabular-nums',
}

const turnStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
}

const turnHeaderStyle: CSSProperties = {
  color: 'var(--dsw-alias-label-secondary, #9daabd)',
  fontSize: 12,
  fontWeight: 480,
}

const fileRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  width: '100%',
  padding: '7px 9px',
  borderRadius: 8,
  border: '1px solid var(--dsw-alias-border-l2, rgba(196, 211, 232, 0.16))',
  background: 'var(--dsw-alias-bg-layer-1, #171f2b)',
  color: 'var(--dsw-alias-label-primary, #f2f6fc)',
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 12,
  textAlign: 'left',
}

const filePathStyle: CSSProperties = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  minWidth: 0,
}

const fileStatStyle: CSSProperties = {
  marginLeft: 'auto',
  flex: 'none',
  color: 'var(--dsw-alias-state-success-primary, #78dda0)',
  fontVariantNumeric: 'tabular-nums',
}

const emptyStyle: CSSProperties = {
  padding: '24px 12px',
  color: 'var(--dsw-alias-label-tertiary, #718096)',
  textAlign: 'center',
}
