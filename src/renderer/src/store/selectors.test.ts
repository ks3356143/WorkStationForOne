import { beforeEach, describe, expect, it } from 'vitest'
import {
  selectActiveSession,
  selectPendingElsewhereCount,
  selectPendingElsewhereId,
  useWorkstation
} from './useWorkstation'

const session = (id: string) => ({ id, status: 'idle' }) as never
const req = (requestId: string) =>
  ({ requestId, sessionId: 's2', toolName: 'Write', detail: '', inputPreview: '' }) as never

beforeEach(() => {
  useWorkstation.setState({
    sessions: [session('s1'), session('s2'), session('s3')],
    activeSessionId: 's1',
    permission: null,
    toolPermissions: {},
    toolPermissionQueues: {},
    mcpPermissions: {},
    agentQuestions: {}
  } as never)
})

describe('其它会话的待处理入口', () => {
  it('没有待处理时 id 为空串、计数为 0', () => {
    const state = useWorkstation.getState()
    expect(selectPendingElsewhereId(state)).toBe('')
    expect(selectPendingElsewhereCount(state)).toBe(0)
  })

  it('当前会话自己的待处理不算在内', () => {
    useWorkstation.setState({ toolPermissions: { s1: req('a') } } as never)
    const state = useWorkstation.getState()
    expect(selectPendingElsewhereId(state)).toBe('')
    expect(selectPendingElsewhereCount(state)).toBe(0)
  })

  it('工具审批 / MCP 审批 / 问题卡三类都算，原型遗留的 permission 死字段不计入', () => {
    useWorkstation.setState({ toolPermissions: { s2: req('a') } } as never)
    expect(selectPendingElsewhereId(useWorkstation.getState())).toBe('s2')
    useWorkstation.setState({ toolPermissions: {}, mcpPermissions: { s3: req('b') } } as never)
    expect(selectPendingElsewhereId(useWorkstation.getState())).toBe('s3')
    useWorkstation.setState({ mcpPermissions: {}, agentQuestions: { s2: req('c') } } as never)
    expect(selectPendingElsewhereId(useWorkstation.getState())).toBe('s2')
    useWorkstation.setState({
      agentQuestions: {},
      permission: { id: 'p', sessionId: 's3' }
    } as never)
    expect(selectPendingElsewhereId(useWorkstation.getState())).toBe('')
  })

  it('id 取会话列表里第一个命中的，计数是命中总数', () => {
    useWorkstation.setState({
      toolPermissions: { s3: req('a') },
      agentQuestions: { s2: req('b') }
    } as never)
    const state = useWorkstation.getState()
    expect(selectPendingElsewhereId(state)).toBe('s2')
    expect(selectPendingElsewhereCount(state)).toBe(2)
  })
})

describe('selectActiveSession', () => {
  it('activeSessionId 失效时不再回退到第一条会话', () => {
    useWorkstation.setState({ activeSessionId: '' } as never)
    expect(selectActiveSession(useWorkstation.getState())).toBeUndefined()
    useWorkstation.setState({ activeSessionId: 's2' } as never)
    expect(selectActiveSession(useWorkstation.getState())?.id).toBe('s2')
  })
})
