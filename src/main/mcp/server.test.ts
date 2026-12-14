import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HabitRecord, LearningItemRecord, NoteSearchHit, TaskRecord } from '@shared/ipc'
import { McpBridge } from './server'
import type { McpData } from './tools'

const tasks: TaskRecord[] = [
  { id: 't1', title: '今天到期', time: '—', done: false, dueDate: '2026-10-29' }
]
const cards: LearningItemRecord[] = []

function data(): McpData {
  return {
    transaction: (run) => run(),
    tasks: {
      list: () => tasks,
      find: (id) => tasks.find((task) => task.id === id),
      create: (draft) => ({ id: 't-new', time: '—', done: false, ...draft }) as TaskRecord,
      update: () => {},
      completeTask: () => null
    },
    notes: {
      count: () => 0,
      search: () => [] as NoteSearchHit[],
      create: (text, tag) => ({
        id: 'n-new',
        text,
        time: '刚刚',
        ...(tag ? { tag } : {})
      })
    },
    learning: {
      list: () => cards,
      review: () => {
        throw new Error('not implemented')
      }
    },
    habits: {
      list: () => [] as HabitRecord[],
      setCheckin: () => {}
    },
    audit: { record: vi.fn(), recordStrict: vi.fn() }
  }
}

let bridge: McpBridge | null = null

afterEach(() => {
  bridge?.close()
  bridge = null
})

async function start() {
  const source = data()
  bridge = new McpBridge(source, '0.0.0-test')
  const port = await bridge.start()
  const endpoint = bridge.issue('s-1')
  if (!endpoint) throw new Error('没有 issue token')
  return { source, port, endpoint }
}

function rpc(url: string, token: string, body: unknown) {
  return fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(body)
  })
}

describe('MCP HTTP 桥', () => {
  it('只接受带 Bearer Token 的本地请求', async () => {
    const { endpoint } = await start()
    const noAuth = await fetch(endpoint.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' })
    })
    expect(noAuth.status).toBe(401)

    const wrong = await rpc(endpoint.url, 'wrong-token', { jsonrpc: '2.0', id: 1, method: 'ping' })
    expect(wrong.status).toBe(401)
  })

  it('initialize、tools/list 与 tools/call 走 JSON-RPC', async () => {
    const { endpoint, source } = await start()

    const init = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', clientInfo: { name: 'test' } }
    })
    const initBody = (await init.json()) as {
      result: {
        protocolVersion: string
        capabilities: { tools: unknown }
        serverInfo: { name: string }
      }
    }
    expect(initBody.result.protocolVersion).toBe('2025-06-18')
    expect(initBody.result.capabilities.tools).toBeTruthy()
    expect(initBody.result.serverInfo.name).toBe('workstation-for-one')

    const list = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list'
    })
    const listBody = (await list.json()) as { result: { tools: { name: string }[] } }
    expect(listBody.result.tools.map((tool) => tool.name)).toEqual([
      'tasks_list',
      'notes_search',
      'learning_due',
      'habits_summary',
      'today_overview',
      'tasks_create',
      'tasks_update',
      'tasks_complete',
      'habits_check',
      'learning_review',
      'notes_create'
    ])

    const call = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'tasks_list', arguments: { scope: 'today' } }
    })
    const callBody = (await call.json()) as {
      result: { isError?: boolean; content: { text: string }[] }
    }
    expect(callBody.result.isError).toBeUndefined()
    const text = callBody.result.content[0].text as string
    expect(text).toContain('今天到期')
    expect(source.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ domain: 'mcp', targetId: 's-1', title: 'tasks_list' })
    )
  })

  it('审计 detail 只留参数摘要，不落任务标题与搜索词', async () => {
    const source = data()
    bridge = new McpBridge(source, 'test', {
      mode: (domain) => (domain === 'task' ? 'write' : 'read')
    })
    await bridge.start()
    const endpoint = bridge.issue('s-audit')
    if (!endpoint) throw new Error('没有 issue token')
    const call = (id: number, name: string, args: Record<string, unknown>) =>
      rpc(endpoint.url, endpoint.token, {
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name, arguments: args }
      })

    await call(1, 'tasks_create', { title: '机密任务标题', idempotency_key: 'k-audit' })
    await call(2, 'notes_search', { query: '私密搜索词' })

    const writeDetail = String(
      vi.mocked(source.audit.recordStrict).mock.calls.at(-1)?.[0]?.detail ?? ''
    )
    const readDetail = String(vi.mocked(source.audit.record).mock.calls.at(-1)?.[0]?.detail ?? '')
    expect(writeDetail).not.toContain('机密任务标题')
    expect(writeDetail).toContain('title')
    expect(readDetail).not.toContain('私密搜索词')
    expect(readDetail).toContain('query')
  })

  it('请求体过大返回 413，而不是当成 JSON 解析失败', async () => {
    const { endpoint } = await start()
    const res = await fetch(endpoint.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${endpoint.token}` },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'ping',
        params: { pad: 'x'.repeat(300 * 1024) }
      })
    })
    expect(res.status).toBe(413)
    const body = (await res.json()) as { error: { message: string } }
    expect(body.error.message).toContain('请求体过大')
  })

  it('initialize 不盲目回显客户端的 protocolVersion', async () => {
    const { endpoint } = await start()
    const res = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '1999-01-01', clientInfo: { name: 'test' } }
    })
    const body = (await res.json()) as { result: { protocolVersion: string } }
    expect(body.result.protocolVersion).toBe('2025-06-18')
  })

  it('Accept 明确不兼容时返回 406，缺省与通配仍放行', async () => {
    const { endpoint } = await start()
    const send = (accept?: string) =>
      fetch(endpoint.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${endpoint.token}`,
          ...(accept ? { Accept: accept } : {})
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' })
      })
    expect((await send('text/plain')).status).toBe(406)
    expect((await send('application/json, text/event-stream')).status).toBe(200)
  })

  it('撤销 token 后该会话的限流计数清零', async () => {
    const { endpoint } = await start()
    const ping = () => rpc(endpoint.url, endpoint.token, { jsonrpc: '2.0', id: 1, method: 'ping' })
    for (let i = 0; i < 120; i++) await ping()
    expect((await ping()).status).toBe(429)

    bridge?.revoke(endpoint.token)
    const next = bridge?.issue('s-1')
    if (!next) throw new Error('没有 issue token')
    expect(
      (await rpc(next.url, next.token, { jsonrpc: '2.0', id: 1, method: 'ping' })).status
    ).toBe(200)
  })

  it('AskUserQuestion 的批准与拒绝都写审计', async () => {
    const source = data()
    const requestQuestion = vi
      .fn()
      .mockResolvedValueOnce({ behavior: 'allow' as const, answers: { '继续吗？': '继续' } })
      .mockResolvedValueOnce({ behavior: 'deny' as const, message: '用户拒绝回答' })
    bridge = new McpBridge(source, 'test', { hasApprovalRelay: () => true, requestQuestion })
    await bridge.start()
    const endpoint = bridge.issue('s-q-audit')
    if (!endpoint) throw new Error('没有 issue token')
    const call = (id: number) =>
      rpc(endpoint.url, endpoint.token, {
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: {
          name: 'approval_request',
          arguments: {
            tool_name: 'AskUserQuestion',
            tool_use_id: 'tool-1',
            input: { questions: [{ question: '继续吗？', header: '确认', options: [] }] }
          }
        }
      })

    await call(1)
    await call(2)

    expect(source.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        domain: 'mcp',
        action: 'approve',
        title: 'AskUserQuestion',
        detail: 'question'
      })
    )
    expect(source.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        domain: 'mcp',
        action: 'deny',
        title: 'AskUserQuestion',
        detail: 'question'
      })
    )
  })

  it('通知返回 202，工具参数错误返回 isError', async () => {
    const { endpoint } = await start()

    const notification = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      method: 'notifications/initialized'
    })
    expect(notification.status).toBe(202)

    const bad = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'tasks_list', arguments: { scope: 'nope' } }
    })
    const body = (await bad.json()) as { result: { isError: boolean } }
    expect(body.result.isError).toBe(true)
  })

  it('未知方法返回 JSON-RPC 错误，撤销 token 后失效', async () => {
    const { endpoint } = await start()
    const unknown = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 5,
      method: 'resources/list'
    })
    const body = (await unknown.json()) as { error: { code: number } }
    expect(body.error.code).toBe(-32601)

    bridge?.revoke(endpoint.token)
    const revoked = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 6,
      method: 'ping'
    })
    expect(revoked.status).toBe(401)
  })

  it('写入按域权限、幂等键与变更广播生效', async () => {
    const source = data()
    const create = vi.fn(source.tasks.create)
    source.tasks.create = create
    const notifyChanged = vi.fn()
    bridge = new McpBridge(source, 'test', {
      mode: (domain) => (domain === 'task' ? 'write' : 'read'),
      notifyChanged
    })
    await bridge.start()
    const endpoint = bridge.issue('s-write')
    if (!endpoint) throw new Error('没有 issue token')

    const call = (id: number, name: string, args: Record<string, unknown>) =>
      rpc(endpoint.url, endpoint.token, {
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name, arguments: args }
      })

    const first = await call(10, 'tasks_create', {
      title: 'MCP 任务',
      idempotency_key: 'k1'
    })
    const firstBody = (await first.json()) as {
      result: { isError?: boolean; content: { text: string }[] }
    }
    expect(firstBody.result.isError).toBeUndefined()
    expect(create).toHaveBeenCalledTimes(1)
    expect(notifyChanged).toHaveBeenCalledWith(['task'])

    const repeat = await call(11, 'tasks_create', {
      title: 'MCP 任务',
      idempotency_key: 'k1'
    })
    const repeatBody = (await repeat.json()) as { result: { content: { text: string }[] } }
    expect(create).toHaveBeenCalledTimes(1)
    expect(repeatBody.result.content[0].text).toBe(firstBody.result.content[0].text)

    const denied = await call(12, 'notes_create', {
      title: '不该写入',
      idempotency_key: 'k2'
    })
    const deniedBody = (await denied.json()) as {
      result: { isError?: boolean; content: { text: string }[] }
    }
    expect(deniedBody.result.isError).toBe(true)
    expect(deniedBody.result.content[0].text).toBe('denied_by_policy')
    expect(source.notes.create).toBeDefined()
    expect(source.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        domain: 'mcp',
        action: 'deny',
        detail: expect.stringContaining('denied_by_policy')
      })
    )

    const missingKey = await call(13, 'tasks_create', { title: '缺键' })
    const missingBody = (await missingKey.json()) as { result: { isError?: boolean } }
    expect(missingBody.result.isError).toBe(true)
  })

  it('通知渲染层抛错不影响已提交的写入', async () => {
    const source = data()
    const create = vi.fn(source.tasks.create)
    source.tasks.create = create
    bridge = new McpBridge(source, 'test', {
      mode: (domain) => (domain === 'task' ? 'write' : 'read'),
      notifyChanged: () => {
        throw new Error('renderer gone')
      }
    })
    await bridge.start()
    const endpoint = bridge.issue('s-notify')
    if (!endpoint) throw new Error('没有 issue token')

    const call = (id: number, key: string) =>
      rpc(endpoint.url, endpoint.token, {
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name: 'tasks_create', arguments: { title: '已提交', idempotency_key: key } }
      })

    const first = await call(40, 'n1')
    const firstBody = (await first.json()) as {
      result: { isError?: boolean; content: { text: string }[] }
    }
    expect(firstBody.result.isError).toBeUndefined()
    expect(create).toHaveBeenCalledTimes(1)
    expect(source.audit.recordStrict).toHaveBeenCalledWith(
      expect.objectContaining({ domain: 'mcp', action: 'write', title: 'tasks_create' })
    )
    expect(source.audit.record).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: 'fail' })
    )

    // 幂等缓存必须照常写入，否则模型重试会真的再写一次。
    const repeat = await call(41, 'n1')
    const repeatBody = (await repeat.json()) as { result: { content: { text: string }[] } }
    expect(create).toHaveBeenCalledTimes(1)
    expect(repeatBody.result.content[0].text).toBe(firstBody.result.content[0].text)
  })

  it('写入工具返回工具错误时审计记 fail 而不是 write', async () => {
    const source = data()
    bridge = new McpBridge(source, 'test', { mode: () => 'write' })
    await bridge.start()
    const endpoint = bridge.issue('s-tool-error')
    if (!endpoint) throw new Error('没有 issue token')

    const response = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 42,
      method: 'tools/call',
      params: {
        name: 'tasks_complete',
        arguments: { id: 'missing', idempotency_key: 'e1' }
      }
    })
    const body = (await response.json()) as {
      result: { isError?: boolean; content: { text: string }[] }
    }
    expect(body.result.isError).toBe(true)
    expect(source.audit.recordStrict).toHaveBeenCalledWith(
      expect.objectContaining({ domain: 'mcp', action: 'fail', title: 'tasks_complete' })
    )
    expect(source.audit.recordStrict).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: 'write' })
    )
  })

  it('幂等缓存有上限，最旧的键被淘汰', async () => {
    const source = data()
    const create = vi.fn(source.tasks.create)
    source.tasks.create = create
    bridge = new McpBridge(source, 'test', { mode: () => 'write' }, { idempotencyLimit: 2 })
    await bridge.start()
    const endpoint = bridge.issue('s-idem')
    if (!endpoint) throw new Error('没有 issue token')

    const call = (id: number, key: string) =>
      rpc(endpoint.url, endpoint.token, {
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name: 'tasks_create', arguments: { title: key, idempotency_key: key } }
      })

    await call(50, 'k1')
    await call(51, 'k2')
    await call(52, 'k3')
    expect(create).toHaveBeenCalledTimes(3)

    // k3 仍在缓存里；k1 已被淘汰，重放会重新执行。
    await call(53, 'k3')
    expect(create).toHaveBeenCalledTimes(3)
    await call(54, 'k1')
    expect(create).toHaveBeenCalledTimes(4)
  })

  it('写入事务失败时审计记 fail 而不是 write', async () => {
    const source = data()
    source.audit.recordStrict = vi.fn(() => {
      throw new Error('audit down')
    })
    bridge = new McpBridge(source, 'test', {
      mode: (domain) => (domain === 'task' ? 'write' : 'read')
    })
    await bridge.start()
    const endpoint = bridge.issue('s-fail')
    if (!endpoint) throw new Error('没有 issue token')

    const call = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 20,
      method: 'tools/call',
      params: {
        name: 'tasks_create',
        arguments: { title: '失败写入', idempotency_key: 'kf' }
      }
    })
    const body = (await call.json()) as {
      result: { isError?: boolean; content: { text: string }[] }
    }
    expect(body.result.isError).toBe(true)
    expect(body.result.content[0].text).toBe('写入失败，事务已回滚')
    expect(source.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ domain: 'mcp', action: 'fail', detail: 'transaction_failed' })
    )
    expect(source.audit.record).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: 'write' })
    )
  })

  it('询问模式先等用户决定，拒绝时不执行写入', async () => {
    const source = data()
    const create = vi.fn(source.tasks.create)
    source.tasks.create = create
    const requestPermission = vi.fn(async () => 'deny' as const)
    bridge = new McpBridge(source, 'test', {
      mode: () => 'ask',
      requestPermission,
      isPreApproved: () => false
    })
    await bridge.start()
    const endpoint = bridge.issue('s-ask')
    if (!endpoint) throw new Error('没有 issue token')

    const response = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 20,
      method: 'tools/call',
      params: {
        name: 'tasks_create',
        arguments: { title: '需要审批', idempotency_key: 'ask-1' }
      }
    })
    const body = (await response.json()) as {
      result: { isError?: boolean; content: { text: string }[] }
    }
    expect(body.result.isError).toBe(true)
    expect(body.result.content[0].text).toBe('denied_by_policy')
    expect(create).not.toHaveBeenCalled()
    expect(requestPermission).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 's-ask',
        domain: 'task',
        tool: 'tasks_create'
      })
    )
  })

  it('预检命中时跳过审批并照常写入', async () => {
    const source = data()
    const create = vi.fn(source.tasks.create)
    source.tasks.create = create
    const requestPermission = vi.fn(async () => 'deny' as const)
    bridge = new McpBridge(source, 'test', {
      mode: () => 'ask',
      requestPermission,
      isPreApproved: () => true
    })
    await bridge.start()
    const endpoint = bridge.issue('s-pre')
    if (!endpoint) throw new Error('没有 issue token')

    const response = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 21,
      method: 'tools/call',
      params: {
        name: 'tasks_create',
        arguments: { title: '预检通过', idempotency_key: 'pre-1' }
      }
    })
    const body = (await response.json()) as {
      result: { isError?: boolean; content: { text: string }[] }
    }
    expect(body.result.isError).toBeUndefined()
    expect(create).toHaveBeenCalledTimes(1)
    expect(requestPermission).not.toHaveBeenCalled()
    expect(source.audit.recordStrict).toHaveBeenCalledWith(
      expect.objectContaining({ domain: 'mcp', action: 'write', title: 'tasks_create' })
    )
  })

  it('只读域不因预检命中而变成可写', async () => {
    const source = data()
    const createNote = vi.fn(source.notes.create)
    source.notes.create = createNote
    const requestPermission = vi.fn(async () => 'once' as const)
    bridge = new McpBridge(source, 'test', {
      mode: () => 'read',
      requestPermission,
      isPreApproved: () => true
    })
    await bridge.start()
    const endpoint = bridge.issue('s-read')
    if (!endpoint) throw new Error('没有 issue token')

    const response = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 22,
      method: 'tools/call',
      params: {
        name: 'notes_create',
        arguments: { title: '只读域不该写入', idempotency_key: 'read-1' }
      }
    })
    const body = (await response.json()) as {
      result: { isError?: boolean; content: { text: string }[] }
    }
    expect(body.result.isError).toBe(true)
    expect(body.result.content[0].text).toBe('denied_by_policy')
    expect(createNote).not.toHaveBeenCalled()
    expect(requestPermission).not.toHaveBeenCalled()
  })

  it('有外部 MCP 的会话暴露 approval_request，allow 决策回给 CLI', async () => {
    const source = data()
    const approvals: Array<{
      sessionId: string
      toolName: string
      input: Record<string, unknown>
      toolUseId: string
    }> = []
    bridge = new McpBridge(source, 'test', {
      hasApprovalRelay: (sessionId) => sessionId === 's-ext',
      requestExternalApproval: async (input) => {
        approvals.push(input)
        return { behavior: 'allow', updatedInput: input.input }
      }
    })
    await bridge.start()
    const endpoint = bridge.issue('s-ext')
    if (!endpoint) throw new Error('没有 issue token')

    const list = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 31,
      method: 'tools/list'
    })
    const listBody = (await list.json()) as { result: { tools: { name: string }[] } }
    expect(listBody.result.tools.map((tool) => tool.name)).toContain('approval_request')
    expect(listBody.result.tools).toHaveLength(12)

    const response = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 32,
      method: 'tools/call',
      params: {
        name: 'approval_request',
        arguments: {
          tool_name: 'mcp__demo__write_probe',
          input: { text: 'ok' },
          tool_use_id: 'tu-1'
        }
      }
    })
    const body = (await response.json()) as {
      result: { content: { text: string }[]; isError?: boolean }
    }
    expect(body.result.isError).toBeUndefined()
    expect(JSON.parse(body.result.content[0].text)).toEqual({
      behavior: 'allow',
      updatedInput: { text: 'ok' }
    })
    expect(approvals[0]).toEqual({
      sessionId: 's-ext',
      toolName: 'mcp__demo__write_probe',
      input: { text: 'ok' },
      toolUseId: 'tu-1'
    })
    expect(source.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        domain: 'mcp',
        action: 'approve',
        targetId: 's-ext',
        title: 'mcp__demo__write_probe',
        detail: 'external'
      })
    )
  })

  it('AskUserQuestion 交给问答服务并按答案回写', async () => {
    const source = data()
    const requestExternalApproval = vi.fn(async () => ({
      behavior: 'allow' as const,
      updatedInput: {}
    }))
    const requestQuestion = vi.fn(async () => ({
      behavior: 'allow' as const,
      answers: { '继续吗？': '继续' }
    }))
    bridge = new McpBridge(source, 'test', {
      hasApprovalRelay: () => true,
      requestExternalApproval,
      requestQuestion
    })
    await bridge.start()
    const endpoint = bridge.issue('s-question')
    if (!endpoint) throw new Error('没有 issue token')

    const questions = [
      {
        question: '继续吗？',
        header: '确认',
        options: [{ label: '继续' }, { label: '停止' }]
      }
    ]
    const response = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 36,
      method: 'tools/call',
      params: {
        name: 'approval_request',
        arguments: {
          tool_name: 'AskUserQuestion',
          input: { questions },
          tool_use_id: 'tu-4'
        }
      }
    })
    const body = (await response.json()) as {
      result: { content: { text: string }[]; isError?: boolean }
    }
    expect(body.result.isError).toBeUndefined()
    expect(JSON.parse(body.result.content[0].text)).toEqual({
      behavior: 'allow',
      updatedInput: { questions, answers: { '继续吗？': '继续' } },
      toolUseID: 'tu-4'
    })
    expect(requestExternalApproval).not.toHaveBeenCalled()
    expect(requestQuestion).toHaveBeenCalledWith({
      sessionId: 's-question',
      input: { questions },
      toolUseId: 'tu-4'
    })
  })

  it('没有问答服务时明确拒绝 AskUserQuestion', async () => {
    const source = data()
    bridge = new McpBridge(source, 'test', {
      hasApprovalRelay: () => true
    })
    await bridge.start()
    const endpoint = bridge.issue('s-question-missing')
    if (!endpoint) throw new Error('没有 issue token')

    const response = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 37,
      method: 'tools/call',
      params: {
        name: 'approval_request',
        arguments: {
          tool_name: 'AskUserQuestion',
          input: { questions: [] },
          tool_use_id: 'tu-5'
        }
      }
    })
    const body = (await response.json()) as {
      result: { content: { text: string }[]; isError?: boolean }
    }
    expect(JSON.parse(body.result.content[0].text)).toMatchObject({
      behavior: 'deny',
      message: expect.stringContaining('问答服务不可用')
    })
  })

  it('没有外部 MCP 的会话不暴露也不接受 approval_request', async () => {
    const { endpoint } = await start()
    const list = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 33,
      method: 'tools/list'
    })
    const listBody = (await list.json()) as { result: { tools: { name: string }[] } }
    expect(listBody.result.tools).toHaveLength(11)
    expect(listBody.result.tools.map((tool) => tool.name)).not.toContain('approval_request')

    const response = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 34,
      method: 'tools/call',
      params: {
        name: 'approval_request',
        arguments: { tool_name: 'mcp__demo__write_probe', input: {}, tool_use_id: 'tu-2' }
      }
    })
    const body = (await response.json()) as { result: { isError?: boolean } }
    expect(body.result.isError).toBe(true)
  })

  it('中继拒绝时回给 CLI deny 决策', async () => {
    const source = data()
    bridge = new McpBridge(source, 'test', {
      hasApprovalRelay: () => true,
      requestExternalApproval: async () => ({ behavior: 'deny', message: '用户拒绝' })
    })
    await bridge.start()
    const endpoint = bridge.issue('s-deny')
    if (!endpoint) throw new Error('没有 issue token')

    const response = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 35,
      method: 'tools/call',
      params: {
        name: 'approval_request',
        arguments: {
          tool_name: 'mcp__demo__write_probe',
          input: { text: 'no' },
          tool_use_id: 'tu-3'
        }
      }
    })
    const body = (await response.json()) as {
      result: { content: { text: string }[]; isError?: boolean }
    }
    expect(body.result.isError).toBeUndefined()
    expect(JSON.parse(body.result.content[0].text)).toEqual({
      behavior: 'deny',
      message: '用户拒绝'
    })
    expect(source.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ domain: 'mcp', action: 'deny', detail: 'external' })
    )
  })

  it('服务关闭后在同一端口自动重启，旧 token 仍可用', async () => {
    const source = data()
    bridge = new McpBridge(source, 'test', {}, { restartDelayMs: 10 })
    const port = await bridge.start()
    const endpoint = bridge.issue('s-restart')
    if (!endpoint) throw new Error('没有 issue token')

    const raw = bridge as unknown as { server: import('node:http').Server | null }
    raw.server?.close()
    raw.server?.closeAllConnections?.()

    await new Promise((resolve) => setTimeout(resolve, 80))
    const again = bridge.issue('s-restart')
    expect(again?.url).toBe(`http://127.0.0.1:${port}/mcp`)

    const response = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 30,
      method: 'tools/list'
    })
    expect(response.status).toBe(200)
    const body = (await response.json()) as { result: { tools: { name: string }[] } }
    expect(body.result.tools).toHaveLength(11)
  })

  it('关闭的内置工具不出现在 tools/list，调用时返回已关闭', async () => {
    const source = data()
    bridge = new McpBridge(source, 'test', {
      isToolEnabled: (name) => name !== 'tasks_create'
    })
    await bridge.start()
    const endpoint = bridge.issue('s-tool-off')
    if (!endpoint) throw new Error('没有 issue token')

    const list = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 61,
      method: 'tools/list'
    })
    const listBody = (await list.json()) as { result: { tools: { name: string }[] } }
    const names = listBody.result.tools.map((tool) => tool.name)
    expect(names).not.toContain('tasks_create')
    expect(names).toContain('tasks_list')
    expect(names).toHaveLength(10)

    const call = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 62,
      method: 'tools/call',
      params: {
        name: 'tasks_create',
        arguments: { title: '不该创建', idempotency_key: 'off-1' }
      }
    })
    const callBody = (await call.json()) as {
      result: { content: { text: string }[]; isError?: boolean }
    }
    expect(callBody.result.isError).toBe(true)
    expect(callBody.result.content[0].text).toContain('工具已关闭')
    expect(source.tasks.list().some((task) => task.title === '不该创建')).toBe(false)
  })

  it('开关查询抛错时按启用处理，工具表不消失', async () => {
    const source = data()
    bridge = new McpBridge(source, 'test', {
      isToolEnabled: () => {
        throw new Error('db closed')
      }
    })
    await bridge.start()
    const endpoint = bridge.issue('s-tool-error')
    if (!endpoint) throw new Error('没有 issue token')
    const list = await rpc(endpoint.url, endpoint.token, {
      jsonrpc: '2.0',
      id: 63,
      method: 'tools/list'
    })
    const body = (await list.json()) as { result: { tools: { name: string }[] } }
    expect(body.result.tools).toHaveLength(11)
  })
})
