import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { ipcMain } from 'electron'
import { migrate, openDatabase } from '../db/database'
import { AgentRepository } from '../db/agent'
import type { AgentRunEvent } from '@shared/agent-stream'
import { IPC_CHANNELS, type AgentSessionRecord } from '@shared/ipc'
import { TaskRepository } from '../db/tasks'
import { LocalModelRepository } from '../db/local-model'
import type { AgentCli } from '../agent/cli'

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() } }))

const { registerAgentHandlers, registerAgentHandlersIPC } = await import('./agent')

describe('智能体会话参数', () => {
  it('创建会话去掉标题首尾空白', () => {
    expect(
      registerAgentHandlersIPC.assertAgentCreateInput({
        id: 's-1',
        agent: 'claude',
        title: '  新会话  '
      })
    ).toEqual({ id: 's-1', agent: 'claude', title: '新会话' })
  })

  it('关联会话创建接受 taskId 并拒绝非法值', () => {
    expect(
      registerAgentHandlersIPC.assertAgentCreateInput({
        id: 's-task',
        agent: 'claude',
        title: '任务推进',
        taskId: 't1'
      })
    ).toEqual({ id: 's-task', agent: 'claude', title: '任务推进', taskId: 't1' })
    expect(() =>
      registerAgentHandlersIPC.assertAgentCreateInput({
        id: 's-task',
        agent: 'claude',
        title: '任务推进',
        taskId: ''
      })
    ).toThrow(TypeError)
  })

  it('拒绝非法 agent、空标题与超长 id', () => {
    expect(() =>
      registerAgentHandlersIPC.assertAgentCreateInput({ id: 's-1', agent: 'gemini', title: 'x' })
    ).toThrow(TypeError)
    expect(() =>
      registerAgentHandlersIPC.assertAgentCreateInput({ id: 's-1', agent: 'claude', title: ' ' })
    ).toThrow(TypeError)
    expect(() =>
      registerAgentHandlersIPC.assertAgentCreateInput({
        id: 'x'.repeat(121),
        agent: 'claude',
        title: 'x'
      })
    ).toThrow(TypeError)
  })

  it('会话补丁至少含一个字段，状态只允许三档', () => {
    expect(registerAgentHandlersIPC.assertAgentSessionPatch({ status: 'idle' })).toEqual({
      status: 'idle'
    })
    expect(() => registerAgentHandlersIPC.assertAgentSessionPatch({})).toThrow(TypeError)
    expect(() => registerAgentHandlersIPC.assertAgentSessionPatch({ status: 'paused' })).toThrow(
      TypeError
    )
    expect(registerAgentHandlersIPC.assertAgentSessionPatch({ pendingFork: true })).toEqual({
      pendingFork: true
    })
    expect(() => registerAgentHandlersIPC.assertAgentSessionPatch({ pendingFork: 'yes' })).toThrow(
      TypeError
    )
    expect(registerAgentHandlersIPC.assertAgentSessionPatch({ forkTurnId: 'turn-1' })).toEqual({
      forkTurnId: 'turn-1'
    })
    expect(registerAgentHandlersIPC.assertAgentSessionPatch({ forkTurnId: null })).toEqual({
      forkTurnId: null
    })
    expect(() => registerAgentHandlersIPC.assertAgentSessionPatch({ forkTurnId: '' })).toThrow(
      TypeError
    )
  })

  it('工作区必须是存在的绝对目录', () => {
    const root = mkdtempSync(join(tmpdir(), 'wsfo-agent-work-'))
    try {
      expect(registerAgentHandlersIPC.assertAgentSessionPatch({ workspace: root })).toEqual({
        workspace: root
      })
      expect(() =>
        registerAgentHandlersIPC.assertAgentSessionPatch({ workspace: 'relative/dir' })
      ).toThrow(TypeError)
      expect(() =>
        registerAgentHandlersIPC.assertAgentSessionPatch({
          workspace: join(dirname(root), 'missing-workspace')
        })
      ).toThrow(TypeError)
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })
})

describe('导入本机会话参数', () => {
  it('保留 agent / resumeId / workspace，标题为空时回退', () => {
    const root = mkdtempSync(join(tmpdir(), 'wsfo-agent-import-'))
    try {
      expect(
        registerAgentHandlersIPC.assertImportInput({
          agent: 'codex',
          resumeId: 'codex-1',
          title: '   ',
          workspace: root
        })
      ).toEqual({
        agent: 'codex',
        resumeId: 'codex-1',
        title: '导入的会话',
        workspace: root
      })
      expect(
        registerAgentHandlersIPC.assertImportInput({
          agent: 'claude',
          resumeId: 'claude-1',
          title: '  修导入  ',
          workspace: root
        }).title
      ).toBe('修导入')
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })

  it('拒绝非法 agent、空 id 与不存在的工作区', () => {
    const root = mkdtempSync(join(tmpdir(), 'wsfo-agent-import-'))
    try {
      expect(() =>
        registerAgentHandlersIPC.assertImportInput({
          agent: 'gemini',
          resumeId: 'x',
          title: 'x',
          workspace: root
        })
      ).toThrow(TypeError)
      expect(() =>
        registerAgentHandlersIPC.assertImportInput({
          agent: 'claude',
          resumeId: '',
          title: 'x',
          workspace: root
        })
      ).toThrow(TypeError)
      expect(() =>
        registerAgentHandlersIPC.assertImportInput({
          agent: 'claude',
          resumeId: 'x',
          title: 'x',
          workspace: join(dirname(root), 'missing-import-workspace')
        })
      ).toThrow(TypeError)
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })
})

describe('工具审批响应', () => {
  it('接受允许与拒绝', () => {
    expect(
      registerAgentHandlersIPC.assertPermissionResponse({ requestId: 'p1', allow: true })
    ).toEqual({
      requestId: 'p1',
      allow: true
    })
    expect(
      registerAgentHandlersIPC.assertPermissionResponse({
        requestId: 'p1',
        allow: false,
        message: '  用户拒绝  '
      })
    ).toEqual({ requestId: 'p1', allow: false, message: '用户拒绝' })
  })

  it('拒绝非法 requestId、allow 与超长原因', () => {
    expect(() =>
      registerAgentHandlersIPC.assertPermissionResponse({ requestId: '', allow: true })
    ).toThrow(TypeError)
    expect(() =>
      registerAgentHandlersIPC.assertPermissionResponse({ requestId: 'p1', allow: 'yes' })
    ).toThrow(TypeError)
    expect(() =>
      registerAgentHandlersIPC.assertPermissionResponse({
        requestId: 'p1',
        allow: false,
        message: 'x'.repeat(501)
      })
    ).toThrow(TypeError)
  })

  it('允许时可带作用域，拒绝时忽略作用域', () => {
    expect(
      registerAgentHandlersIPC.assertPermissionResponse({
        requestId: 'p1',
        allow: true,
        scope: 'workspace'
      })
    ).toEqual({ requestId: 'p1', allow: true, scope: 'workspace' })

    expect(
      registerAgentHandlersIPC.assertPermissionResponse({
        requestId: 'p1',
        allow: false,
        scope: 'workspace',
        message: '用户拒绝'
      })
    ).toEqual({ requestId: 'p1', allow: false, message: '用户拒绝' })
  })

  it('拒绝未知作用域', () => {
    expect(() =>
      registerAgentHandlersIPC.assertPermissionResponse({
        requestId: 'p1',
        allow: true,
        scope: 'always'
      })
    ).toThrow(TypeError)
  })
})

describe('发送请求', () => {
  it('保留 agent 类型并校验提示词', () => {
    expect(
      registerAgentHandlersIPC.assertAgentSendInput({
        sessionId: 's-1',
        agent: 'codex',
        prompt: '  读一下入口  '
      })
    ).toEqual({ sessionId: 's-1', agent: 'codex', prompt: '读一下入口' })
    expect(() =>
      registerAgentHandlersIPC.assertAgentSendInput({ sessionId: 's-1', prompt: 'x' })
    ).toThrow(TypeError)
    expect(() =>
      registerAgentHandlersIPC.assertAgentSendInput({
        sessionId: 's-1',
        agent: 'gemini',
        prompt: 'x'
      })
    ).toThrow(TypeError)
    expect(() =>
      registerAgentHandlersIPC.assertAgentSendInput({
        sessionId: 's-1',
        agent: 'claude',
        prompt: '   '
      })
    ).toThrow(TypeError)
  })

  it('续接 id 只接受安全字符，拒绝 flag 注入', () => {
    expect(
      registerAgentHandlersIPC.assertAgentSendInput({
        sessionId: 's-1',
        agent: 'codex',
        prompt: 'x',
        resumeId: '0192ab34-5678-7abc-8def-0123456789ab'
      }).resumeId
    ).toBe('0192ab34-5678-7abc-8def-0123456789ab')
    expect(() =>
      registerAgentHandlersIPC.assertAgentSendInput({
        sessionId: 's-1',
        agent: 'codex',
        prompt: 'x',
        resumeId: '--dangerously-bypass-approvals-and-sandbox'
      })
    ).toThrow(TypeError)
    expect(() =>
      registerAgentHandlersIPC.assertAgentSendInput({
        sessionId: 's-1',
        agent: 'codex',
        prompt: 'x',
        resumeId: 'a b'
      })
    ).toThrow(TypeError)
  })

  it('接受去重后的附件路径，并限制数量与形状', () => {
    expect(
      registerAgentHandlersIPC.assertAgentSendInput({
        sessionId: 's-1',
        agent: 'claude',
        prompt: '看看这两个文件',
        contextFiles: [' src/a.ts ', 'src/a.ts', 'docs/b.md']
      })
    ).toEqual({
      sessionId: 's-1',
      agent: 'claude',
      prompt: '看看这两个文件',
      contextFiles: ['src/a.ts', 'docs/b.md']
    })
    expect(() =>
      registerAgentHandlersIPC.assertAgentSendInput({
        sessionId: 's-1',
        agent: 'claude',
        prompt: 'x',
        contextFiles: Array.from({ length: 9 }, (_, index) => `f${index}.ts`)
      })
    ).toThrow(TypeError)
    expect(() =>
      registerAgentHandlersIPC.assertAgentSendInput({
        sessionId: 's-1',
        agent: 'claude',
        prompt: 'x',
        contextFiles: 'src/a.ts'
      })
    ).toThrow(TypeError)
    expect(() =>
      registerAgentHandlersIPC.assertAgentSendInput({
        sessionId: 's-1',
        agent: 'claude',
        prompt: 'x',
        contextFiles: ['']
      })
    ).toThrow(TypeError)
  })
})

describe('智能体消息参数', () => {
  const message = {
    id: 'm-1',
    sessionId: 's-1',
    role: 'assistant',
    text: '回复',
    timeLabel: '刚刚',
    tools: [{ id: 't-1', name: 'Read', meta: '1 个文件', status: '完成' }],
    createdAt: 1
  }

  it('接受带工具卡的助手消息', () => {
    expect(registerAgentHandlersIPC.assertAgentMessage(message)).toEqual(message)
  })

  it('保留用户消息的附件路径并限制形状', () => {
    const withContext = { ...message, contextFiles: ['src/a.ts', 'docs/b.md'] }
    expect(registerAgentHandlersIPC.assertAgentMessage(withContext)).toEqual(withContext)
    expect(() =>
      registerAgentHandlersIPC.assertAgentMessage({ ...message, contextFiles: [''] })
    ).toThrow(TypeError)
    expect(() =>
      registerAgentHandlersIPC.assertAgentMessage({
        ...message,
        contextFiles: Array.from({ length: 9 }, (_, index) => `f${index}.ts`)
      })
    ).toThrow(TypeError)
  })

  it('保留消息所属运行 id，非法 id 直接拒绝', () => {
    const withRun = { ...message, runId: 'run-1' }
    expect(registerAgentHandlersIPC.assertAgentMessage(withRun)).toEqual(withRun)
    expect(() => registerAgentHandlersIPC.assertAgentMessage({ ...message, runId: '' })).toThrow(
      TypeError
    )
  })

  it('保留工具卡的文件改动，非法形状直接拒绝', () => {
    const withDiff = {
      ...message,
      tools: [
        {
          ...message.tools[0],
          diffs: [{ path: 'src/a.ts', oldText: 'a', newText: 'b', kind: 'update', partial: true }]
        }
      ]
    }
    expect(registerAgentHandlersIPC.assertAgentMessage(withDiff)).toEqual(withDiff)
    expect(() =>
      registerAgentHandlersIPC.assertAgentMessage({
        ...withDiff,
        tools: [{ ...withDiff.tools[0], diffs: [{ path: 'src/a.ts', oldText: 1, newText: '' }] }]
      })
    ).toThrow(TypeError)
  })

  it('拒绝非法角色、工具结构与超长文本', () => {
    expect(() =>
      registerAgentHandlersIPC.assertAgentMessage({ ...message, role: 'system' })
    ).toThrow(TypeError)
    expect(() =>
      registerAgentHandlersIPC.assertAgentMessage({
        ...message,
        tools: [{ name: 'Read' }]
      })
    ).toThrow(TypeError)
    expect(() =>
      registerAgentHandlersIPC.assertAgentMessage({ ...message, text: 'x'.repeat(20_001) })
    ).toThrow(TypeError)
  })
})

type IpcHandler = (event: unknown, ...args: unknown[]) => unknown

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function agentHarness(options: { cli?: AgentCli; localModel?: boolean } = {}) {
  vi.mocked(ipcMain.handle).mockClear()
  const dir = mkdtempSync(join(tmpdir(), 'wsfo-agent-start-gate-'))
  const db = openDatabase(join(dir, 'workstation.db'))
  migrate(db)
  const repository = new AgentRepository(db)
  const tasks = new TaskRepository(db)
  repository.createSession({ id: 's1', agent: 'claude', title: '启动竞态' })
  repository.updateSession('s1', { workspace: dir })
  repository.saveMessage({
    id: 'm1',
    sessionId: 's1',
    role: 'user',
    text: '分叉源消息',
    timeLabel: '刚刚',
    createdAt: 1
  })

  const mcpServers = deferred<unknown[]>()
  const capabilities = {
    toolSurface: {
      nativePolicy: () => ({
        disabledClaudeTools: [],
        codexFlags: [],
        codexDeniedTools: []
      }),
      priorityPrompt: () => ''
    },
    pluginDirs: () => [],
    runtimePathPrefix: () => '',
    mcpServers: vi.fn(() => mcpServers.promise),
    toolPolicy: () => ({ allowed: [], denied: [] })
  }
  const texts: string[] = []
  const events: AgentRunEvent[] = []
  let finish!: () => void
  const done = new Promise<void>((resolve) => {
    finish = resolve
  })
  let settle!: () => void
  const settled = new Promise<void>((resolve) => {
    settle = resolve
  })
  const window = {
    isDestroyed: () => false,
    webContents: {
      send: (channel: string, payload: { runId: string; event: AgentRunEvent }) => {
        if (channel !== IPC_CHANNELS.agentEvent) return
        events.push(payload.event)
        if (payload.event.kind === 'text') texts.push(payload.event.text)
        if (payload.event.kind === 'done') {
          finish()
          settle()
        }
        if (payload.event.kind === 'error') settle()
      }
    }
  }
  registerAgentHandlers({
    getWindow: () => window as never,
    repository,
    tasks,
    localModel: options.localModel ? new LocalModelRepository(db) : undefined,
    capabilities: capabilities as never,
    approvalRules: {
      check: () => null,
      list: () => [],
      isWorkspaceEligible: () => false
    } as never,
    imagesDir: join(dir, 'images'),
    cli: options.cli ?? {
      bin: process.execPath,
      prefixArgs: [join(process.cwd(), 'scripts/stub-agent.cjs')],
      viaNode: true
    }
  })
  const handler = (channel: string): IpcHandler => {
    const found = vi
      .mocked(ipcMain.handle)
      .mock.calls.find(([registered]) => registered === channel)?.[1]
    if (!found) throw new Error(`缺少 handler: ${channel}`)
    return found as IpcHandler
  }
  return {
    db,
    repository,
    tasks,
    capabilities,
    texts,
    events,
    done,
    settled,
    release: () => mcpServers.resolve([]),
    fail: (error: unknown) => mcpServers.reject(error),
    create: handler(IPC_CHANNELS.agentCreateSession),
    // Electron invoke 会把同步 handler 异常呈现为 Promise rejection。
    invoke: async (channel: string, ...args: unknown[]) => handler(channel)({} as never, ...args),
    trace: async (event: unknown, taskId: unknown) =>
      handler(IPC_CHANNELS.agentTaskTrace)(event, taskId),
    update: handler(IPC_CHANNELS.agentUpdateSession),
    remove: handler(IPC_CHANNELS.agentDeleteSession),
    fork: handler(IPC_CHANNELS.agentForkSession),
    send: handler(IPC_CHANNELS.agentSend),
    close: () => {
      db.close()
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  }
}

async function waitForCapabilityLoad(harness: ReturnType<typeof agentHarness>): Promise<void> {
  await vi.waitFor(() => expect(harness.capabilities.mcpServers).toHaveBeenCalled())
}

describe('任务关联会话 IPC', () => {
  it('创建任务关联会话时继承最近工作区，追踪拒绝已删除任务', async () => {
    const h = agentHarness()
    try {
      const task = h.tasks.create({ title: 'IPC 闭环', time: '—' })
      h.repository.createSession({
        id: 'recent',
        agent: 'claude',
        title: '最近',
        workspace: 'C:\\recent'
      })
      const created = (await h.create({} as never, {
        id: 'linked',
        agent: 'claude',
        title: '任务推进',
        taskId: task.id
      })) as AgentSessionRecord
      expect(created).toMatchObject({
        taskId: task.id,
        workspace: h.repository.findSession('s1')?.workspace
      })
      expect(await h.trace({} as never, task.id)).toEqual([
        expect.objectContaining({ session: expect.objectContaining({ id: 'linked' }) })
      ])
      h.tasks.remove(task.id)
      expect(h.repository.findSession('linked')?.taskId).toBe(task.id)
      await expect(h.trace({} as never, task.id)).rejects.toThrow('任务不存在或已删除')
    } finally {
      h.close()
    }
  })

  it('普通新建会话不再继承最近工作区', async () => {
    const h = agentHarness()
    try {
      const created = (await h.create({} as never, {
        id: 'plain',
        agent: 'claude',
        title: '普通新会话'
      })) as AgentSessionRecord
      expect(created.workspace).toBeUndefined()
    } finally {
      h.close()
    }
  })

  it('关联会话跳过已失效的最近工作区，全部失效时留空', async () => {
    const h = agentHarness()
    try {
      const validWorkspace = h.repository.findSession('s1')?.workspace
      expect(validWorkspace).toBeTruthy()
      h.repository.createSession({
        id: 'dead',
        agent: 'claude',
        title: '失效目录',
        workspace: 'C:\\this-directory-does-not-exist-wsfo'
      })
      const task = h.tasks.create({ title: '回退工作区', time: '—' })
      const linked = (await h.create({} as never, {
        id: 'linked-fallback',
        agent: 'claude',
        title: '任务推进',
        taskId: task.id
      })) as AgentSessionRecord
      expect(linked.workspace).toBe(validWorkspace)

      h.repository.updateSession('s1', {
        workspace: 'C:\\also-missing-wsfo'
      })
      const linkedWorkspace = validWorkspace
      h.repository.updateSession('linked-fallback', {
        workspace: 'C:\\also-missing-wsfo'
      })
      h.repository.updateSession('dead', {
        workspace: 'C:\\this-directory-does-not-exist-wsfo-2'
      })
      const empty = (await h.create({} as never, {
        id: 'linked-empty',
        agent: 'claude',
        title: '全部失效',
        taskId: task.id
      })) as AgentSessionRecord
      expect(linkedWorkspace).toBeTruthy()
      expect(empty.workspace).toBeUndefined()
    } finally {
      h.close()
    }
  })
})
describe('Agent 启动竞态防护', () => {
  it.each([
    [
      '计划模式',
      (h: ReturnType<typeof agentHarness>) => h.update({} as never, 's1', { planMode: true })
    ],
    [
      '归档',
      (h: ReturnType<typeof agentHarness>) => h.update({} as never, 's1', { archived: true })
    ],
    ['删除', (h: ReturnType<typeof agentHarness>) => h.remove({} as never, 's1')],
    [
      '分叉',
      (h: ReturnType<typeof agentHarness>) =>
        h.fork({} as never, { sessionId: 's1', messageId: 'm1' })
    ]
  ] as const)('能力加载期间拒绝%s会话', async (_name, mutate) => {
    const h = agentHarness()
    try {
      const sending = h.send({} as never, {
        sessionId: 's1',
        agent: 'claude',
        prompt: '计划模式检查'
      }) as Promise<unknown>
      await waitForCapabilityLoad(h)
      expect(() => mutate(h)).toThrow(/启动|运行/)
      h.release()
      await sending
      await h.done
    } finally {
      h.close()
    }
  })

  it('能力加载失败后释放启动预留，允许继续修改会话', async () => {
    const h = agentHarness()
    try {
      const sending = h.send({} as never, {
        sessionId: 's1',
        agent: 'claude',
        prompt: '失败后释放'
      }) as Promise<unknown>
      await waitForCapabilityLoad(h)
      h.fail(new Error('offline'))
      await expect(sending).rejects.toThrow(/无法加载应用私有技能/)
      expect(() => h.update({} as never, 's1', { planMode: true })).not.toThrow()
    } finally {
      h.close()
    }
  })

  it('能力等待后重读计划模式，并用最新策略启动', async () => {
    const h = agentHarness()
    try {
      const sending = h.send({} as never, {
        sessionId: 's1',
        agent: 'claude',
        prompt: '计划模式检查'
      }) as Promise<unknown>
      await waitForCapabilityLoad(h)
      // 直接改仓储模拟绕过 IPC 的并发写入，启动路径仍必须自行重读安全策略。
      h.repository.updateSession('s1', { planMode: true })
      h.release()
      await sending
      await h.done
      expect(h.texts).toContain('计划模式：只读。')
      expect(h.texts).not.toContain('计划模式：未启用。')
    } finally {
      h.close()
    }
  })

  it('能力等待后会话被删除则不启动 CLI', async () => {
    const h = agentHarness()
    try {
      const sending = h.send({} as never, {
        sessionId: 's1',
        agent: 'claude',
        prompt: '删除竞态检查'
      }) as Promise<{ runId: string }>
      await waitForCapabilityLoad(h)
      h.repository.removeSession('s1')
      h.release()
      const outcome = await Promise.race([
        sending.then(
          () => ({ started: true as const }),
          (error: unknown) => ({ started: false as const, error })
        ),
        h.done.then(() => ({ started: true as const }))
      ])
      if (outcome.started) await h.done
      expect(outcome.started).toBe(false)
      if (!outcome.started) expect(String(outcome.error)).toMatch(/会话不存在/)
      expect(h.texts).toEqual([])
    } finally {
      h.close()
    }
  })
})

describe('回合超时', () => {
  it('超时报「本轮已超时」，不记成用户取消', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wsfo-agent-timeout-'))
    const stub = join(dir, 'hang.cjs')
    writeFileSync(stub, 'process.stdin.resume()\nsetInterval(() => {}, 1000)\n')
    const h = agentHarness({ cli: { bin: process.execPath, prefixArgs: [stub], viaNode: true } })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      h.release()
      await h.send({} as never, { sessionId: 's1', agent: 'claude', prompt: '挂住不结束' })
      vi.advanceTimersByTime(15 * 60 * 1000)
      await h.settled

      expect(h.events).toContainEqual({ kind: 'error', message: '本轮已超时' })
      expect(h.events).not.toContainEqual({ kind: 'error', message: '已取消' })
      expect(h.repository.listRuns(0)[0]).toMatchObject({ ok: false, cancelled: false })
    } finally {
      vi.useRealTimers()
      h.close()
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })
})

describe('回合中途错误', () => {
  it('中途错误要等进程退出才推给渲染层，否则立刻发送会撞上运行锁', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wsfo-agent-late-'))
    const stub = join(dir, 'late-exit.cjs')
    const marker = join(dir, 'emitted.txt')
    writeFileSync(
      stub,
      [
        "const { writeFileSync } = require('node:fs')",
        "process.stdout.write(JSON.stringify({ type: 'system', subtype: 'init', model: 'stub', session_id: 'stub-late' }) + '\\n')",
        "process.stdout.write(JSON.stringify({ type: 'result', subtype: 'error_during_execution', is_error: true, result: '模拟失败' }) + '\\n')",
        "writeFileSync(process.argv[2], 'emitted')",
        'setTimeout(() => process.exit(0), 800)'
      ].join('\n')
    )
    const h = agentHarness({
      cli: { bin: process.execPath, prefixArgs: [stub, marker], viaNode: true }
    })
    try {
      h.release()
      await h.send({} as never, { sessionId: 's1', agent: 'claude', prompt: '注定失败' })
      await vi.waitFor(() => expect(existsSync(marker)).toBe(true), { timeout: 5000 })
      // CLI 已把错误写出来但进程还没退出：渲染层此刻不能收到 error，否则会提前解锁输入。
      expect(h.events.some((event) => event.kind === 'error')).toBe(false)

      await h.settled
      expect(h.events).toContainEqual({ kind: 'error', message: '模拟失败' })
    } finally {
      h.close()
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })
})

describe('runId', () => {
  it('每次发送都用随机 runId，不会随重启与旧运行记录或检查点相撞', async () => {
    const h = agentHarness()
    try {
      h.release()
      const started = (await h.send({} as never, {
        sessionId: 's1',
        agent: 'claude',
        prompt: '生成 runId'
      })) as { runId: string }
      await h.settled
      expect(started.runId).toMatch(/^run-[0-9a-f-]{36}$/)
      expect(h.repository.listRuns(0)[0]).toMatchObject({ id: started.runId, ok: true })
    } finally {
      h.close()
    }
  })
})

describe('入参形状校验', () => {
  it('本地模型配置拒绝非对象入参，不把它当配置保存', async () => {
    const h = agentHarness({ localModel: true })
    try {
      await expect(
        h.invoke(IPC_CHANNELS.agentLocalModelSet, 'http://127.0.0.1:1234')
      ).rejects.toThrow(TypeError)
      await expect(h.invoke(IPC_CHANNELS.agentLocalModelSet, true)).rejects.toThrow(TypeError)
      expect(new LocalModelRepository(h.db).get()).toEqual({
        baseUrl: '',
        model: '',
        enabled: false
      })
    } finally {
      h.close()
    }
  })

  it('工作区文件读取拒绝空路径', async () => {
    const h = agentHarness()
    try {
      await expect(h.invoke(IPC_CHANNELS.agentWorkspaceFile, 's1', '')).rejects.toThrow(TypeError)
      await expect(h.invoke(IPC_CHANNELS.agentWorkspaceFile, 's1', '   ')).rejects.toThrow(
        TypeError
      )
    } finally {
      h.close()
    }
  })

  it('导出会话拒绝超长 id', async () => {
    const h = agentHarness()
    try {
      await expect(h.invoke(IPC_CHANNELS.agentExportSession, 'x'.repeat(121))).rejects.toThrow(
        TypeError
      )
    } finally {
      h.close()
    }
  })
})
