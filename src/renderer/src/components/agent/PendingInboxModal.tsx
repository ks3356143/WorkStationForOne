import { useEffect, useRef } from 'react'
import { m } from 'motion/react'
import { DURATION, EASE_OUT, motionDisabled } from '../../lib/motion'
import { collectPendingItems, type PendingInboxItem } from '../../lib/pending-inbox'
import { respondMcpApproval, respondToolApproval } from '../../lib/permission-responders'
import { useWorkstation } from '../../store/useWorkstation'
import { shouldRestoreDialogFocus } from '../../lib/dialog-guards'

const KIND_LABEL: Record<PendingInboxItem['kind'], string> = {
  tool: '工具审批',
  mcp: 'MCP 审批',
  question: '待回答问题'
}

interface PendingInboxModalProps {
  onClose: () => void
  onOpenCard: (sessionId: string) => void
  notify: (text: string) => void
}

export function PendingInboxModal({ onClose, onOpenCard, notify }: PendingInboxModalProps) {
  const sessions = useWorkstation((state) => state.sessions)
  const toolPermissions = useWorkstation((state) => state.toolPermissions)
  const toolPermissionQueues = useWorkstation((state) => state.toolPermissionQueues)
  const mcpPermissions = useWorkstation((state) => state.mcpPermissions)
  const agentQuestions = useWorkstation((state) => state.agentQuestions)

  const items = collectPendingItems({
    sessions,
    toolPermissions,
    toolPermissionQueues,
    mcpPermissions,
    agentQuestions
  })

  const boxRef = useRef<HTMLDivElement>(null)
  const restoreRef = useRef<HTMLElement | null>(null)
  const reduceMotion = motionDisabled()

  useEffect(() => {
    restoreRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    boxRef.current?.focus()
    return () => {
      if (shouldRestoreDialogFocus(document.activeElement, boxRef.current, document.body)) {
        restoreRef.current?.focus()
      }
    }
  }, [])

  const resolveTool = (
    item: PendingInboxItem,
    decision: 'once' | 'session' | 'workspace' | 'deny'
  ) => {
    const request = useWorkstation.getState().toolPermissions[item.sessionId]
    if (!request || request.requestId.toString() !== item.key.slice(5)) return
    void respondToolApproval(request, decision).then((ok) => {
      if (ok) notify(decision === 'deny' ? '已拒绝该审批' : '已允许该操作')
    })
  }

  const resolveMcp = (
    item: PendingInboxItem,
    decision: 'once' | 'session' | 'workspace' | 'deny'
  ) => {
    const request = useWorkstation.getState().mcpPermissions[item.sessionId]
    if (!request || item.key.slice(4) !== request.requestId) return
    void respondMcpApproval(request, decision).then((ok) => {
      if (ok) notify(decision === 'deny' ? '已拒绝 MCP 写入' : '已允许 MCP 写入')
    })
  }

  return (
    <m.div
      className="w1-modalbackdrop w1-inboxbackdrop"
      role="presentation"
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: DURATION.modalBackdrop }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <m.div
        ref={boxRef}
        className="w1-inboxsheet"
        role="dialog"
        aria-modal="true"
        aria-label="待确认收件箱"
        tabIndex={-1}
        initial={reduceMotion ? false : { opacity: 0, transform: 'translateY(12px)' }}
        animate={{ opacity: 1, transform: 'translateY(0px)' }}
        exit={{ opacity: 0, transform: 'translateY(8px)' }}
        transition={{ duration: DURATION.modal, ease: EASE_OUT }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            onClose()
            return
          }
          if (event.key === 'Tab') {
            const focusables = Array.from(
              boxRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? []
            )
            if (focusables.length === 0) return
            const first = focusables[0]
            const last = focusables[focusables.length - 1]
            if (
              event.shiftKey &&
              (document.activeElement === first || document.activeElement === boxRef.current)
            ) {
              event.preventDefault()
              last.focus()
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault()
              first.focus()
            }
          }
        }}
      >
        <header className="w1-inboxhead">
          <div>
            <b>
              <em>//</em>待确认收件箱
            </b>
            <span>
              {items.length > 0
                ? `共 ${items.length} 项 · 跨会话集中处理，敏感操作仍可查看完整卡片`
                : '所有审批与提问都已处理完'}
            </span>
          </div>
          <button
            type="button"
            className="w1-modalx"
            aria-label="关闭待确认收件箱"
            onClick={onClose}
          >
            ×
          </button>
        </header>

        <ul className="w1-inboxlist" aria-label="待处理列表">
          {items.length === 0 ? (
            <li className="w1-inboxempty">当前没有待确认的审批或提问。</li>
          ) : (
            items.map((item) => (
              <li
                key={item.key}
                className="w1-inboxrow"
                data-inbox-kind={item.kind}
                data-session-id={item.sessionId}
              >
                <div className="w1-inboxrowtop">
                  <span className={`w1-inboxbadge ${item.kind}`}>{KIND_LABEL[item.kind]}</span>
                  {item.queued ? <span className="w1-inboxqueued">排队中</span> : null}
                  <span className="w1-inboxsession" title={item.sessionTitle}>
                    {item.sessionTitle}
                  </span>
                </div>
                <div className="w1-inboxtitle">{item.title}</div>
                {item.summary ? <div className="w1-inboxsummary">{item.summary}</div> : null}
                <div className="w1-inboxacts">
                  {item.canQuickResolve && item.kind === 'tool' ? (
                    <>
                      <button
                        type="button"
                        className="w1-pb"
                        onClick={() => resolveTool(item, 'deny')}
                      >
                        拒绝
                      </button>
                      <button
                        type="button"
                        className="w1-pb"
                        onClick={() => resolveTool(item, 'session')}
                      >
                        本会话允许
                      </button>
                      {item.canAllowWorkspace ? (
                        <button
                          type="button"
                          className="w1-pb"
                          onClick={() => resolveTool(item, 'workspace')}
                        >
                          此工作区允许
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="w1-pb pri"
                        onClick={() => resolveTool(item, 'once')}
                      >
                        允许一次
                      </button>
                    </>
                  ) : null}
                  {item.canQuickResolve && item.kind === 'mcp' ? (
                    <>
                      <button
                        type="button"
                        className="w1-pb"
                        onClick={() => resolveMcp(item, 'deny')}
                      >
                        拒绝
                      </button>
                      <button
                        type="button"
                        className="w1-pb"
                        onClick={() => resolveMcp(item, 'session')}
                      >
                        本会话允许
                      </button>
                      <button
                        type="button"
                        className="w1-pb"
                        onClick={() => resolveMcp(item, 'workspace')}
                      >
                        此工作区允许
                      </button>
                      <button
                        type="button"
                        className="w1-pb pri"
                        onClick={() => resolveMcp(item, 'once')}
                      >
                        允许一次
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    className={`w1-pb w1-inboxjump${item.canQuickResolve ? '' : ' pri'}`}
                    onClick={() => onOpenCard(item.sessionId)}
                  >
                    {item.canQuickResolve ? '查看完整卡片' : item.actionLabel}
                  </button>
                </div>
              </li>
            ))
          )}
        </ul>
      </m.div>
    </m.div>
  )
}
