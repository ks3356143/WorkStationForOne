import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { ipcMain } from 'electron'
import { migrate, openDatabase } from '../db/database'
import { AgentRepository } from '../db/agent'
import type { AgentRunEvent } from '../../shared/agent-stream'
import { IPC_CHANNELS } from '../../shared/ipc'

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

function agentHarness() {
  vi.mocked(ipcMain.handle).mockClear()
  const dir = mkdtempSync(join(tmpdir(), 'wsfo-agent-start-gate-'))
  const db = openDatabase(join(dir, 'workstation.db'))
  migrate(db)
  const repository = new AgentRepository(db)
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
  let finish!: () => void
  const done = new Promise<void>((resolve) => {
    finish = resolve
  })
  const window = {
    isDestroyed: () => false,
    webContents: {
      send: (channel: string, payload: { runId: string; event: AgentRunEvent }) => {
        if (channel !== IPC_CHANNELS.agentEvent) return
        if (payload.event.kind === 'text') texts.push(payload.event.text)
        if (payload.event.kind === 'done') finish()
      }
    }
  }
  registerAgentHandlers({
    getWindow: () => window as never,
    repository,
    capabilities: capabilities as never,
    approvalRules: {
      check: () => null,
      list: () => [],
      isWorkspaceEligible: () => false
    } as never,
    imagesDir: join(dir, 'images'),
    cli: {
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
    capabilities,
    texts,
    done,
    release: () => mcpServers.resolve([]),
    fail: (error: unknown) => mcpServers.reject(error),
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
