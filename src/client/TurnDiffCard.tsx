/**
 * TurnDiffCard — per-turn file-change summary rendered in
 * `conversation.chat.turnTail` (the completed turn's extension chain).
 */
import { useEffect, useState, type CSSProperties, type ReactElement } from 'react'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { fetchTurn, shortPath, type FileChangeSummary } from './types.ts'

export interface TurnTailFace {
  openDiff: (path: string) => void
}

type Props = PropsRuntime<'conversation.chat.turnTail'> & InjectFace<TurnTailFace> & {
  matched: { turn: number }
}

export function TurnDiffCard({ sessionId, matched, openDiff }: Props): ReactElement | null {
  const turn = matched.turn
  const [files, setFiles] = useState<FileChangeSummary[] | null>(null)

  useEffect(() => {
    let alive = true
    const load = async (): Promise<void> => {
      const next = await fetchTurn(sessionId, turn)
      if (alive) setFiles(next)
    }
    void load()
    // Poll briefly: the host may still be processing the last tool calls.
    const timer = setInterval(() => void load(), 1500)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [sessionId, turn])

  if (files === null || files.length === 0) return null

  const plus = files.reduce((sum, file) => sum + file.plus, 0)
  const minus = files.reduce((sum, file) => sum + file.minus, 0)

  return (
    <div style={rootStyle}>
      <div style={headStyle}>
        <span style={titleStyle}>文件改动</span>
        <span style={badgeStyle}>+{plus} −{minus}</span>
        <span style={countStyle}>{files.length} 个文件</span>
      </div>
      {files.map(file => (
        <button
          key={file.path}
          type="button"
          style={fileRowStyle}
          title={file.path}
          onClick={() => openDiff(file.path)}
        >
          <span style={fileNameStyle}>{shortPath(file.path)}</span>
          <span style={fileStatStyle}>+{file.plus} −{file.minus}</span>
        </button>
      ))}
    </div>
  )
}

const rootStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  marginTop: 8,
  padding: '8px 10px',
  borderRadius: 10,
  border: '1px solid var(--dsw-alias-border-l2, rgba(196, 211, 232, 0.16))',
  background: 'var(--dsw-alias-bg-layer-1, #171f2b)',
  fontFamily: 'ui-monospace, "Cascadia Mono", "SFMono-Regular", Consolas, monospace',
  fontSize: 12,
  lineHeight: 1.5,
}

const headStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
}

const titleStyle: CSSProperties = {
  color: 'var(--dsw-alias-label-primary, #f2f6fc)',
  fontWeight: 500,
}

const badgeStyle: CSSProperties = {
  color: 'var(--dsw-alias-state-success-primary, #78dda0)',
  fontVariantNumeric: 'tabular-nums',
}

const countStyle: CSSProperties = {
  marginLeft: 'auto',
  color: 'var(--dsw-alias-label-tertiary, #718096)',
}

const fileRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  width: '100%',
  padding: '5px 8px',
  borderRadius: 7,
  border: '1px solid var(--dsw-alias-border-l2, rgba(196, 211, 232, 0.16))',
  background: 'var(--dsw-alias-bg-layer-2, #101722)',
  color: 'var(--dsw-alias-label-secondary, #9daabd)',
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 12,
  textAlign: 'left',
}

const fileNameStyle: CSSProperties = {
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
