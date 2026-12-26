import { describe, expect, it } from 'vitest'
import { collectPendingItems, pendingInboxSource } from './pending-inbox'

const session = (id: string, archived = false, title = `会话 ${id}`) =>
  ({ id, title, archived }) as never

const toolReq = (id: string, workspaceScope = false) =>
  ({
    requestId: id,
    toolName: 'Write',
    detail: `src/${id}.ts`,
    inputPreview: '{}',
    workspaceScope
  }) as never

describe('collectPendingItems / pendingInboxSource', () => {
  it('空状态返回 0 项，死字段 permission 不参与计数', () => {
    const items = collectPendingItems({
      sessions: [session('s1')],
      permission: { id: 'legacy', sessionId: 's1' }
    } as never)
    expect(items).toEqual([])
  })

  it('聚合工具卡（含队列）、MCP 卡与问答卡，按会话顺序排列', () => {
    const items = collectPendingItems({
      sessions: [session('s1'), session('s2')],
      toolPermissions: { s2: toolReq('t2', true), s1: toolReq('t1') },
      toolPermissionQueues: { s1: [toolReq('tq1')] },
      mcpPermissions: {
        s1: { requestId: 'm1', sessionId: 's1', domain: 'task', tool: 'tasks_create', detail: 'x' }
      },
      agentQuestions: {
        s2: { requestId: 'q1', questions: [{ question: '选哪个方案？' }] }
      }
    } as never)
    expect(items.map((item) => item.kind)).toEqual(['tool', 'tool', 'mcp', 'tool', 'question'])
    expect(items[0]).toMatchObject({
      sessionId: 's1',
      title: 'Write',
      canQuickResolve: true,
      canAllowWorkspace: false,
      queued: false
    })
    expect(items[1]).toMatchObject({ queued: true, canQuickResolve: false })
    expect(items[2]).toMatchObject({
      sessionId: 's1',
      kind: 'mcp',
      canQuickResolve: true,
      canAllowWorkspace: true
    })
    expect(items[3]).toMatchObject({ sessionId: 's2', canAllowWorkspace: true })
    expect(items[4]).toMatchObject({ sessionId: 's2', kind: 'question', canQuickResolve: false })
    expect(items[4].summary).toContain('选哪个方案')
  })

  it('归档会话未处理完的审批与孤儿卡都保留以防主进程挂起', () => {
    const items = collectPendingItems({
      sessions: [session('archived', true)],
      toolPermissions: { archived: toolReq('a'), ghost: toolReq('g') }
    } as never)
    expect(items.map((item) => item.sessionId).sort()).toEqual(['archived', 'ghost'])
  })

  it('计数覆盖当前工具卡与排队队列总数', () => {
    const source = pendingInboxSource({
      sessions: [session('s1')],
      toolPermissions: { s1: toolReq('a') },
      toolPermissionQueues: { s1: [toolReq('b'), toolReq('c')] }
    } as never)
    expect(source.items).toHaveLength(3)
  })
})
