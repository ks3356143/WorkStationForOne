import { beforeEach, describe, expect, it } from 'vitest'
import {
  selectApprovalCount,
  selectFirstRunningSessionId,
  selectPendingSessionId,
  useWorkstation
} from './useWorkstation'

const req = (requestId: string) =>
  ({ requestId, sessionId: 's1', toolName: 'Write', detail: '', inputPreview: '' }) as never

const session = (id: string, status = 'idle') => ({ id, status }) as never

beforeEach(() => {
  useWorkstation.setState({
    sessions: [],
    permission: null,
    toolPermissions: {},
    toolPermissionQueues: {},
    mcpPermissions: {},
    agentQuestions: {}
  } as never)
})

describe('同会话审批排队', () => {
  it('第二张卡进入队列而不覆盖第一张', () => {
    useWorkstation.getState().setToolPermission('s1', req('a'))
    useWorkstation.getState().setToolPermission('s1', req('b'))
    const state = useWorkstation.getState()
    expect(state.toolPermissions.s1.requestId).toBe('a')
    expect(state.toolPermissionQueues.s1.map((item) => item.requestId)).toEqual(['b'])
  })

  it('应答当前卡后提升队首', () => {
    useWorkstation.getState().setToolPermission('s1', req('a'))
    useWorkstation.getState().setToolPermission('s1', req('b'))
    useWorkstation.getState().clearToolPermission('s1')
    const state = useWorkstation.getState()
    expect(state.toolPermissions.s1.requestId).toBe('b')
    expect(state.toolPermissionQueues.s1 ?? []).toEqual([])
  })

  it('无队列时清空当前卡', () => {
    useWorkstation.getState().setToolPermission('s1', req('a'))
    useWorkstation.getState().clearToolPermission('s1')
    expect(useWorkstation.getState().toolPermissions.s1).toBeUndefined()
  })
})

describe('顶栏状态选择器', () => {
  it('汇总真实审批来源（工具/MCP/问题卡）并返回会话顺序中的第一个待处理会话；旧 permission 死字段不计入', () => {
    useWorkstation.setState({
      sessions: [session('s1'), session('s2'), session('s3')],
      permission: { sessionId: 's1' },
      toolPermissions: { s2: req('tool') },
      mcpPermissions: { s3: { sessionId: 's3' } },
      agentQuestions: { s1: { sessionId: 's1' } }
    } as never)

    const state = useWorkstation.getState()
    expect(selectApprovalCount(state)).toBe(3)
    expect(selectPendingSessionId(state)).toBe('s1')
  })

  it('当前工具审批卡与两张排队卡合计为三项审批', () => {
    useWorkstation.setState({
      sessions: [session('s1')],
      toolPermissions: { s1: req('current') },
      toolPermissionQueues: { s1: [req('queued-1'), req('queued-2')] }
    } as never)

    expect(selectApprovalCount(useWorkstation.getState())).toBe(3)
  })

  it('没有审批时返回零计数与空会话', () => {
    useWorkstation.setState({ sessions: [session('s1')] })
    const state = useWorkstation.getState()
    expect(selectApprovalCount(state)).toBe(0)
    expect(selectPendingSessionId(state)).toBe('')
  })

  it('运行会话取第一个 run 状态而非等待或空闲会话', () => {
    useWorkstation.setState({
      sessions: [session('s1', 'wait'), session('s2', 'run'), session('s3', 'run')]
    } as never)
    expect(selectFirstRunningSessionId(useWorkstation.getState())).toBe('s2')
  })
})
