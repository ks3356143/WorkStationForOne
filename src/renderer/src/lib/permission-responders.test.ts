import { beforeEach, describe, expect, it } from 'vitest'
import { useWorkstation } from '../store/useWorkstation'
import { respondMcpApproval, respondToolApproval } from './permission-responders'

const toolReq = (id: string) => ({
  requestId: id,
  sessionId: 's1',
  toolName: 'Write',
  detail: 'a.ts',
  inputPreview: '{}'
})

beforeEach(() => {
  useWorkstation.setState({
    toolPermissions: {},
    toolPermissionQueues: {},
    mcpPermissions: {}
  } as never)
})

describe('respondToolApproval', () => {
  it('先摘卡并调用桥；成功不恢复卡片', async () => {
    useWorkstation.getState().setToolPermission('s1', toolReq('r1') as never)
    const calls: unknown[] = []
    const bridge = async (payload: unknown) => {
      calls.push(payload)
      expect(useWorkstation.getState().toolPermissions.s1).toBeUndefined()
      return true
    }
    await respondToolApproval(toolReq('r1') as never, 'once', bridge)
    expect(calls).toEqual([{ requestId: 'r1', allow: true, scope: 'once' }])
    expect(useWorkstation.getState().toolPermissions.s1).toBeUndefined()
  })

  it('拒绝时回写 deny message；桥返回 false（已超时/失效）时不恢复僵尸卡片', async () => {
    useWorkstation.getState().setToolPermission('s1', toolReq('r2') as never)
    const denyCalls: unknown[] = []
    await respondToolApproval(toolReq('r2') as never, 'deny', async (p) => {
      denyCalls.push(p)
      return false
    })
    expect(denyCalls[0]).toEqual({ requestId: 'r2', allow: false, message: '用户拒绝' })
    // false 表示主进程已无此审批（如已超时）：恢复会变成永远关不掉的死卡
    expect(useWorkstation.getState().toolPermissions.s1).toBeUndefined()
  })

  it('MCP 审批桥返回 false 时同样不恢复失效卡片', async () => {
    const mcpReq = {
      requestId: 'm-dead',
      sessionId: 's1',
      domain: 'task',
      tool: 'tasks_create',
      detail: '',
      preview: ''
    }
    useWorkstation.getState().setMcpPermission(mcpReq as never)
    await respondMcpApproval(mcpReq as never, 'deny', async () => false)
    expect(useWorkstation.getState().mcpPermissions.s1).toBeUndefined()
  })

  it('桥抛异常（IPC 故障）时恢复卡片且换新对象引用以复位 busy', async () => {
    useWorkstation.getState().setToolPermission('s1', toolReq('r3') as never)
    await respondToolApproval(toolReq('r3') as never, 'once', async () => {
      throw new Error('ipc broken')
    })
    const restored = useWorkstation.getState().toolPermissions.s1
    expect(restored?.requestId).toBe('r3')
    expect(restored).not.toBe(toolReq('r3'))
  })

  it('回写失败抛错时不覆盖同会话期间新到的卡', async () => {
    useWorkstation.getState().setToolPermission('s1', toolReq('old') as never)
    await respondToolApproval(toolReq('old') as never, 'once', async () => {
      // 摘卡后、bridge 回包前，同会话新到了一张 newer 卡
      useWorkstation.getState().setToolPermission('s1', toolReq('newer') as never)
      throw new Error('bridge down')
    })
    expect(useWorkstation.getState().toolPermissions.s1?.requestId).toBe('newer')
  })
})

describe('respondMcpApproval', () => {
  it('MCP 审批回写失败恢复卡片', async () => {
    const mcpReq = {
      requestId: 'm1',
      sessionId: 's1',
      domain: 'task',
      tool: 'tasks_create',
      detail: '',
      preview: ''
    }
    useWorkstation.getState().setMcpPermission(mcpReq as never)
    await respondMcpApproval(mcpReq as never, 'deny', async () => {
      throw new Error('mcp bridge error')
    })
    expect(useWorkstation.getState().mcpPermissions.s1?.requestId).toBe('m1')
  })
})
