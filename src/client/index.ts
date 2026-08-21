/**
 * @dsh-external/dsh-diff-review — browser half.
 *
 * - `conversation.chat.turnTail`: per-turn file-change card after each
 *   completed turn (files, +/− line counts), with click-to-open diff.
 * - `dsh-better-sidebar` review tab: session-wide review list of every
 *   changed file; clicking a file opens the sidebar's built-in diff tab.
 *   The sidebar service is OPTIONAL — the conversation card still works
 *   when `dsh-better-sidebar` is disabled or absent.
 */
import { createElement, type ReactNode } from 'react'
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
// Type-only side-effect imports: SlotMap augmentations for the slots below.
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
// Pulls in the ctx.betterSidebar Context augmentation.
import type {} from 'dsh-better-sidebar'
import { ReviewSidebarTab } from './ReviewSidebarTab.tsx'
import { TurnDiffCard, type TurnTailFace } from './TurnDiffCard.tsx'

/** Required services for this browser plugin (sidebar is optional). */
export const inject = ['slots']

export function apply(ctx: ClientContext): void {
  // Optional service read via ctx.get: Cordis forbids property access for
  // services that are not declared in `inject` (it throws at runtime).
  const betterSidebar = ctx.get('betterSidebar') as
    | { openTab(seed: unknown, scope?: unknown): void; registerTab(descriptor: unknown): () => void }
    | undefined

  const openDiff = (path: string): void => {
    if (betterSidebar === undefined) return
    betterSidebar.openTab({
      type: 'diff',
      title: path.split(/[\\/]/).pop() ?? path,
      diff: { kind: 'worktree', path, staged: false },
    })
  }

  const openReview = (): void => {
    if (betterSidebar === undefined) return
    betterSidebar.openTab({ type: '@dsh-external/dsh-diff-review:review' })
  }

  const turnTailFace: TurnTailFace = { openDiff, openReview }

  // Diagnostic probe: reports whether the turnTail registration succeeded.
  let registerError = ''
  try {
    ctx.slots.register({
      name: 'conversation.chat.turnTail',
      select: (owner: { turn?: number | { turn: number } }) => {
        // The turnTail owner passes a TurnLocation object for `turn`;
        // the numeric turn number lives on `turn.turn`.
        const turnNumber = typeof owner?.turn === 'number'
          ? owner.turn
          : typeof owner?.turn === 'object' && owner.turn !== null && typeof owner.turn.turn === 'number'
            ? owner.turn.turn
            : undefined
        try {
          void fetch(`/api/dsh-diff-review/client-hello?step=select-called&turn=${encodeURIComponent(String(turnNumber))}`, { keepalive: true })
        } catch {
          // ignore
        }
        return typeof turnNumber === 'number' ? { turn: turnNumber } : null
      },
      priority: 0,
      inject: () => turnTailFace,
    }, TurnDiffCard)
  } catch (error) {
    registerError = String(error)
  }
  try {
    void fetch(`/api/dsh-diff-review/client-hello?step=after-register&error=${encodeURIComponent(registerError)}`, { keepalive: true })
  } catch {
    // Never let the probe break the plugin.
  }

  if (betterSidebar !== undefined) {
    betterSidebar.registerTab({
      id: '@dsh-external/dsh-diff-review:review',
      title: '审阅',
      order: 90,
      single: true,
      icon: (size: number): ReactNode =>
        createElement('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
          createElement('path', { d: 'M5 4h14v16H5V4Z', stroke: 'currentColor', strokeWidth: 1.7, strokeLinejoin: 'round' }),
          createElement('path', { d: 'M9 9h6M9 13h6', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' }),
        ),
      component: ReviewSidebarTab,
    })
  }
}
