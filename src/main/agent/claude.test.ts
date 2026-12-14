import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { McpBridge } from '../mcp/server'
import {
  buildClaudeArgs,
  providerEnv,
  resolveAgentCli,
  startClaudeRun,
  withProviderEnv,
  type RunHandle
} from './claude'
import type { AgentRunEvent } from '@shared/agent-stream'
import type { AgentCli } from './cli'

const STUB = join(process.cwd(), 'scripts/stub-agent.cjs')

/** 写一个只做一件事的临时 CLI 脚本，用完即删。 */
function tempCli(name: string, body: string): { cli: AgentCli; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'wsfo-claude-'))
  const file = join(dir, name)
  writeFileSync(file, body)
  return {
    cli: { bin: process.execPath, prefixArgs: [file], viaNode: true },
    cleanup: () => rmSync(dir, { recursive: true, force: true })
  }
}

function run(
  prompt: string,
  resumeId?: string,
  cli: { bin: string; prefixArgs: string[]; viaNode: boolean } | null = {
    bin: process.execPath,
    prefixArgs: [STUB],
    viaNode: true
  },
  autoApprove?: (toolName: string) => 'session' | 'workspace' | null,
  images?: { mime: string; data: string }[]
) {
  return new Promise<{
    events: AgentRunEvent[]
    exit: { code: number | null; cancelled: boolean; timedOut: boolean }
  }>((done) => {
    const events: AgentRunEvent[] = []
    startClaudeRun({
      prompt,
      resumeId,
      cwd: process.cwd(),
      cli,
      ...(autoApprove ? { autoApprove } : {}),
      ...(images ? { images } : {}),
      onEvent: (event) => events.push(event),
      onExit: (info) =>
        done({
          events,
          exit: { code: info.code, cancelled: info.cancelled, timedOut: info.timedOut }
        })
    })
  })
}

describe('resolveAgentCli', () => {
  it('WS_AGENT_CLI 指向脚本时用 node 执行', () => {
    const cli = resolveAgentCli({ WS_AGENT_CLI: STUB, PATH: '' })
    expect(cli).toMatchObject({ viaNode: true, prefixArgs: [STUB] })
  })

  it('WS_AGENT_CLI 指向可执行文件时直接执行', () => {
    const cli = resolveAgentCli({ WS_AGENT_CLI: '/usr/bin/claude', PATH: '' })
    expect(cli).toMatchObject({ viaNode: false, bin: '/usr/bin/claude', prefixArgs: [] })
  })

  it('找不到 claude 时返回 null，而不是伪造一个', () => {
    expect(resolveAgentCli({ PATH: '' })).toBeNull()
  })
})

describe('Provider 隔离', () => {
  const cli = { bin: 'claude', prefixArgs: [], viaNode: false }
  const provider = {
    baseUrl: 'http://127.0.0.1:23333',
    model: 'deepseek-v4-flash',
    token: 'sk-secret',
    target: 'claude' as const,
    wireApi: 'responses' as const
  }

  it('自定义 provider 的 env 同时覆盖主模型与三档默认模型', () => {
    expect(providerEnv(provider)).toMatchObject({
      ANTHROPIC_BASE_URL: provider.baseUrl,
      ANTHROPIC_AUTH_TOKEN: provider.token,
      ANTHROPIC_MODEL: provider.model,
      ANTHROPIC_DEFAULT_HAIKU_MODEL: provider.model,
      ANTHROPIC_DEFAULT_SONNET_MODEL: provider.model,
      ANTHROPIC_DEFAULT_OPUS_MODEL: provider.model
    })
  })

  it('官方 Anthropic 用 ANTHROPIC_API_KEY 而不是 Bearer token', () => {
    const official = { ...provider, baseUrl: 'https://api.anthropic.com' }
    const env = providerEnv(official)
    expect(env).toMatchObject({ ANTHROPIC_API_KEY: provider.token })
    expect(env?.ANTHROPIC_AUTH_TOKEN).toBeUndefined()
  })

  it('自定义 provider 生效时移除继承环境里的另一种鉴权变量', () => {
    const inherited = {
      PATH: 'C:\\bin',
      ANTHROPIC_API_KEY: 'old-api-key',
      ANTHROPIC_AUTH_TOKEN: 'old-bearer'
    }
    const thirdParty = withProviderEnv(inherited, provider)
    expect(thirdParty.ANTHROPIC_AUTH_TOKEN).toBe(provider.token)
    expect(thirdParty.ANTHROPIC_API_KEY).toBeUndefined()
    expect(thirdParty.PATH).toBe('C:\\bin')

    const official = withProviderEnv(inherited, {
      ...provider,
      baseUrl: 'https://api.anthropic.com'
    })
    expect(official.ANTHROPIC_API_KEY).toBe(provider.token)
    expect(official.ANTHROPIC_AUTH_TOKEN).toBeUndefined()
    expect(withProviderEnv(inherited, undefined)).toMatchObject(inherited)
  })

  it('自定义 provider 忽略用户级 settings 并固定模型，token 不进参数', () => {
    const args = buildClaudeArgs(cli, undefined, provider)
    expect(args).toEqual(
      expect.arrayContaining(['--setting-sources', 'project', '--model', provider.model])
    )
    expect(args.join(' ')).not.toContain(provider.token)
    expect(args.join(' ')).not.toContain('--dangerously')
  })

  it('继承模式不加模型参数，但仍隔离用户 settings 与全局 MCP', () => {
    const args = buildClaudeArgs(cli, undefined)
    expect(args).toEqual(expect.arrayContaining(['--setting-sources', 'project']))
    expect(args).toContain('--strict-mcp-config')
    expect(args).not.toContain('--model')
    expect(providerEnv(undefined)).toBeUndefined()
  })

  it('计划模式把 permission-mode 切到 plan', () => {
    const args = buildClaudeArgs(cli, undefined, undefined, undefined, undefined, {
      planMode: true
    })
    expect(args).toEqual(expect.arrayContaining(['--permission-mode', 'plan']))
    expect(args.join(' ')).not.toContain('--permission-mode manual')
  })

  it('工具面关闭项并入 --disallowedTools，并追加系统提示', () => {
    const args = buildClaudeArgs(cli, undefined, undefined, undefined, undefined, {
      disallowedTools: ['WebSearch'],
      disabledTools: ['WebFetch', 'WebSearch', 'Bash'],
      appendSystemPrompt: '[工具优先级]\n优先使用已启用的 MCP。'
    })
    const deniedIndex = args.indexOf('--disallowedTools')
    expect(deniedIndex).toBeGreaterThan(-1)
    const denied = args.slice(deniedIndex + 1, args.indexOf('--append-system-prompt'))
    expect(denied).toEqual(expect.arrayContaining(['WebFetch', 'WebSearch', 'Bash']))
    expect(denied.filter((name) => name === 'WebSearch')).toHaveLength(1)
    expect(args).toEqual(
      expect.arrayContaining(['--append-system-prompt', '[工具优先级]\n优先使用已启用的 MCP。'])
    )
  })

  it('没有工具面设置时不加 --disallowedTools 与 --append-system-prompt', () => {
    const args = buildClaudeArgs(cli, undefined, undefined, undefined, undefined, {
      disabledTools: [],
      appendSystemPrompt: '   '
    })
    expect(args).not.toContain('--disallowedTools')
    expect(args).not.toContain('--append-system-prompt')
  })

  it('有外部 MCP 时把审批中继工具传给 CLI', () => {
    const args = buildClaudeArgs(cli, undefined, undefined, undefined, undefined, {
      permissionPromptTool: 'mcp__workstationforone__approval_request'
    })
    expect(args).toEqual(
      expect.arrayContaining([
        '--permission-prompt-tool',
        'mcp__workstationforone__approval_request'
      ])
    )
    expect(buildClaudeArgs(cli, undefined)).not.toContain('--permission-prompt-tool')
  })

  it('真分叉只在续接时追加 --fork-session', () => {
    const args = buildClaudeArgs(cli, 'cli-1', undefined, undefined, undefined, {
      forkSession: true
    })
    const resumeIndex = args.indexOf('--resume')
    expect(args.slice(resumeIndex, resumeIndex + 3)).toEqual([
      '--resume',
      'cli-1',
      '--fork-session'
    ])
    expect(buildClaudeArgs(cli, 'cli-1')).not.toContain('--fork-session')
    expect(
      buildClaudeArgs(cli, undefined, undefined, undefined, undefined, { forkSession: true })
    ).not.toContain('--fork-session')
    expect(args.join(' ')).not.toContain('--dangerously')
  })

  it('外部 MCP 工具只把显式 allow / deny 放进参数', () => {
    const args = buildClaudeArgs(cli, undefined, undefined, undefined, undefined, {
      allowedTools: ['mcp__memory__read'],
      disallowedTools: ['mcp__memory__write']
    })
    const allowedIndex = args.indexOf('--allowedTools')
    const disallowedIndex = args.indexOf('--disallowedTools')
    expect(args.slice(allowedIndex + 1)).toContain('mcp__memory__read')
    expect(args.slice(disallowedIndex + 1)).toContain('mcp__memory__write')
    expect(args.join(' ')).not.toContain('--dangerously')
  })

  it('插件目录只以 --plugin-dir 进入命令行', () => {
    const args = buildClaudeArgs(cli, undefined, undefined, undefined, undefined, {
      plugins: ['C:\\Data\\plugins\\demo', 'C:\\Data\\plugins\\other']
    })
    expect(args.filter((arg) => arg === '--plugin-dir')).toHaveLength(2)
    expect(args).toEqual(
      expect.arrayContaining([
        '--plugin-dir',
        'C:\\Data\\plugins\\demo',
        '--plugin-dir',
        'C:\\Data\\plugins\\other'
      ])
    )
  })

  it('MCP 配置只以临时文件路径进入参数，本地 MCP 读写工具都在允许列表里', () => {
    const path = 'C:\\Temp\\ws-mcp-test\\mcp.json'
    const args = buildClaudeArgs(cli, undefined, undefined, undefined, path)
    expect(args).toEqual(expect.arrayContaining(['--mcp-config', path]))
    expect(args).toEqual(
      expect.arrayContaining([
        'mcp__workstationforone__tasks_list',
        'mcp__workstationforone__notes_search',
        'mcp__workstationforone__learning_due',
        'mcp__workstationforone__habits_summary',
        'mcp__workstationforone__today_overview',
        'mcp__workstationforone__tasks_create',
        'mcp__workstationforone__tasks_update',
        'mcp__workstationforone__tasks_complete',
        'mcp__workstationforone__habits_check',
        'mcp__workstationforone__learning_review',
        'mcp__workstationforone__notes_create'
      ])
    )
    expect(args.join(' ')).not.toMatch(/Bearer|token/i)
    expect(args.join(' ')).not.toContain('--dangerously')
  })
})

describe('startClaudeRun · stub 链路', () => {
  it('按顺序回放文本、工具、工具结果与完成事件', async () => {
    const { events, exit } = await run('读一下看板')
    expect(events.map((event) => event.kind)).toEqual([
      'init',
      'text',
      'tool',
      'tool-result',
      'text',
      'result'
    ])
    expect(events[1]).toEqual({ kind: 'text', text: '先把当前看板读一遍。' })
    expect(events[2]).toMatchObject({ kind: 'tool', name: 'Read', detail: 'src/main/index.ts' })
    expect(events[3]).toMatchObject({ kind: 'tool-result', id: 'stub-tool-1', ok: true })
    expect(events[5]).toMatchObject({ kind: 'result', ok: true, costUsd: 0.001 })
    expect(exit.code).toBe(0)
    expect(exit.cancelled).toBe(false)
  })

  it('MCP 配置通过临时文件交给 CLI，并真的调通只读桥', async () => {
    const bridge = new McpBridge(
      {
        transaction: (run) => run(),
        tasks: {
          list: () => [],
          find: () => undefined,
          create: () => {
            throw new Error('not implemented')
          },
          update: () => {},
          completeTask: () => null
        },
        notes: {
          count: () => 0,
          search: () => [],
          create: () => {
            throw new Error('not implemented')
          }
        },
        learning: {
          list: () => [],
          review: () => {
            throw new Error('not implemented')
          }
        },
        habits: { list: () => [], setCheckin: () => {} },
        audit: { record: () => {}, recordStrict: () => {} }
      },
      'test'
    )
    await bridge.start()
    const endpoint = bridge.issue('s-mcp')
    if (!endpoint) throw new Error('MCP 端点创建失败')

    const events: AgentRunEvent[] = []
    const exit = await new Promise<{ code: number | null }>((done) => {
      startClaudeRun({
        prompt: 'MCP 概览',
        cwd: process.cwd(),
        cli: { bin: process.execPath, prefixArgs: [STUB], viaNode: true },
        mcp: endpoint,
        onEvent: (event) => events.push(event),
        onExit: (info) => done({ code: info.code })
      })
    })
    bridge.revoke(endpoint.token)
    bridge.close()

    expect(exit.code).toBe(0)
    expect(events).toContainEqual({ kind: 'text', text: 'MCP 概览：读取成功。' })
    expect(
      events.some((event) => event.kind === 'tool' && event.name.includes('today_overview'))
    ).toBe(true)
  })

  it('CLI 报错时给出 error 事件而不是假装成功', async () => {
    const { events } = await run('这次注定失败')
    expect(events.at(-1)).toEqual({ kind: 'error', message: '模拟失败' })
    expect(events.some((event) => event.kind === 'result')).toBe(false)
  })

  it('转发 can_use_tool 请求并附带改动预览，允许后继续本轮', async () => {
    const events: AgentRunEvent[] = []
    let handle: RunHandle | undefined
    const cwd = mkdtempSync(join(tmpdir(), 'wsfo-claude-diff-'))
    const exit = await new Promise<{ code: number | null }>((done) => {
      handle = startClaudeRun({
        prompt: '需要审批',
        cwd,
        cli: { bin: process.execPath, prefixArgs: [STUB], viaNode: true },
        onEvent: (event) => {
          events.push(event)
          if (event.kind === 'permission') {
            expect(handle?.respondPermission(event.request.requestId, 'allow')).toBe(true)
          }
        },
        onExit: (info) => done({ code: info.code })
      })
    }).finally(() => rmSync(cwd, { recursive: true, force: true }))

    const permission = events.find((event) => event.kind === 'permission')
    expect(permission).toMatchObject({
      kind: 'permission',
      request: {
        toolName: 'Write',
        detail: 'tmp/stub.txt',
        diffs: [{ path: 'tmp/stub.txt', oldText: '', newText: 'ok', kind: 'add' }]
      }
    })
    expect(events.at(-1)).toMatchObject({
      kind: 'result',
      ok: true
    })
    expect(events.some((event) => event.kind === 'text' && event.text.includes('已写入'))).toBe(
      true
    )
    expect(exit.code).toBe(0)
  })

  it('规则命中时不发 permission 事件，直接回写 allow', async () => {
    const asked: string[] = []
    const { events, exit } = await run('需要审批', undefined, undefined, (toolName) => {
      asked.push(toolName)
      return 'workspace'
    })

    expect(asked).toEqual(['Write'])
    expect(events.some((event) => event.kind === 'permission')).toBe(false)
    expect(
      events.some((event) => event.kind === 'text' && event.text.includes('已写入临时文件'))
    ).toBe(true)
    expect(exit.code).toBe(0)
  })

  it('工具面关闭的原生工具即使命中规则也被拒绝', async () => {
    const events: AgentRunEvent[] = []
    let asked = 0
    const exit = await new Promise<{ code: number | null }>((done) => {
      startClaudeRun({
        prompt: '需要审批',
        cwd: process.cwd(),
        cli: { bin: process.execPath, prefixArgs: [STUB], viaNode: true },
        disabledTools: ['Write'],
        autoApprove: () => {
          asked += 1
          return 'workspace'
        },
        onEvent: (event) => events.push(event),
        onExit: (info) => done({ code: info.code })
      })
    })

    expect(asked).toBe(0)
    expect(events.some((event) => event.kind === 'permission')).toBe(false)
    expect(events.some((event) => event.kind === 'text' && event.text.includes('权限被拒绝'))).toBe(
      true
    )
    expect(exit.code).toBe(0)
  })

  it('AskUserQuestion 发 question 事件，允许后回写答案', async () => {
    const events: AgentRunEvent[] = []
    const asked: string[] = []
    let handle: RunHandle | undefined
    const exit = await new Promise<{ code: number | null }>((done) => {
      handle = startClaudeRun({
        prompt: '需要问答',
        cwd: process.cwd(),
        cli: { bin: process.execPath, prefixArgs: [STUB], viaNode: true },
        autoApprove: (toolName) => {
          asked.push(toolName)
          return 'workspace'
        },
        onEvent: (event) => {
          events.push(event)
          if (event.kind !== 'question') return
          expect(event.request.questions).toHaveLength(2)
          expect(event.request.questions[1]).toMatchObject({
            header: '检查',
            multiSelect: true
          })
          expect(
            handle?.respondQuestion(event.request.requestId, {
              部署到哪个环境: 'Staging',
              需要启用哪些检查: '类型检查, 单元测试'
            })
          ).toBe(false)
          expect(
            handle?.respondQuestion(event.request.requestId, {
              '部署到哪个环境？': 'Staging',
              '需要启用哪些检查？': '类型检查, 单元测试'
            })
          ).toBe(true)
        },
        onExit: (info) => done({ code: info.code })
      })
    })

    expect(asked).toEqual([])
    expect(events.some((event) => event.kind === 'permission')).toBe(false)
    expect(
      events.some(
        (event) =>
          event.kind === 'text' && event.text.includes('问答完成：Staging / 类型检查, 单元测试')
      )
    ).toBe(true)
    expect(exit.code).toBe(0)
  })

  it('拒绝后 CLI 收到 deny，不会继续写入', async () => {
    const events: AgentRunEvent[] = []
    let handle: RunHandle | undefined
    await new Promise<void>((done) => {
      handle = startClaudeRun({
        prompt: '需要审批',
        cwd: process.cwd(),
        cli: { bin: process.execPath, prefixArgs: [STUB], viaNode: true },
        onEvent: (event) => {
          events.push(event)
          if (event.kind === 'permission') {
            expect(handle?.respondPermission(event.request.requestId, 'deny', '用户拒绝')).toBe(
              true
            )
          }
        },
        onExit: () => done()
      })
    })

    expect(events.some((event) => event.kind === 'text' && event.text.includes('权限被拒绝'))).toBe(
      true
    )
    expect(events.some((event) => event.kind === 'text' && event.text.includes('已写入'))).toBe(
      false
    )
  })

  it('拒绝问答时回写 deny，不把问题当普通工具审批', async () => {
    const events: AgentRunEvent[] = []
    let handle: RunHandle | undefined
    await new Promise<void>((done) => {
      handle = startClaudeRun({
        prompt: '需要问答',
        cwd: process.cwd(),
        cli: { bin: process.execPath, prefixArgs: [STUB], viaNode: true },
        onEvent: (event) => {
          events.push(event)
          if (event.kind === 'question') {
            expect(handle?.respondQuestion(event.request.requestId, undefined, true)).toBe(true)
          }
        },
        onExit: () => done()
      })
    })

    expect(events.some((event) => event.kind === 'permission')).toBe(false)
    expect(events.some((event) => event.kind === 'text' && event.text.includes('问答被拒绝'))).toBe(
      true
    )
  })

  it('把图片以 base64 块写入首条用户消息', async () => {
    const { events, exit } = await run(
      '图片上下文',
      undefined,
      {
        bin: process.execPath,
        prefixArgs: [STUB],
        viaNode: true
      },
      undefined,
      [{ mime: 'image/png', data: 'iVBORw0KGgo=' }]
    )
    expect(exit.code).toBe(0)
    expect(
      events.some((event) => event.kind === 'text' && event.text.includes('已收到 1 张 image/png'))
    ).toBe(true)
  })

  it('没有 CLI 时明确报错并立刻结束', async () => {
    const { events, exit } = await run('随便', undefined, null)
    expect(events[0]).toMatchObject({ kind: 'error' })
    expect(String((events[0] as { message: string }).message)).toContain('未找到 Claude CLI')
    expect(exit.code).toBeNull()
  })
})

describe('MCP 临时配置写入失败', () => {
  it('不静默降级：报错并结束本轮，不启动 CLI', async () => {
    const saved = { tmp: process.env.TMP, temp: process.env.TEMP }
    // 让 mkdtempSync 失败：临时目录不存在
    process.env.TMP = 'Z:/wsfo-missing-root'
    process.env.TEMP = 'Z:/wsfo-missing-root'
    try {
      const events: AgentRunEvent[] = []
      let exited = false
      const handle = startClaudeRun({
        prompt: '需要数据桥',
        cwd: process.cwd(),
        cli: { bin: process.execPath, prefixArgs: [STUB], viaNode: true },
        mcp: { url: 'http://127.0.0.1:1/mcp', token: 't' },
        onEvent: (event) => events.push(event),
        onExit: () => {
          exited = true
        }
      })

      expect(exited).toBe(false)
      handle.cancel()
      await Promise.resolve()

      expect(exited).toBe(true)
      expect(events).toEqual([{ kind: 'error', message: '写入 MCP 临时配置失败，已中止本轮' }])
    } finally {
      if (saved.tmp === undefined) delete process.env.TMP
      else process.env.TMP = saved.tmp
      if (saved.temp === undefined) delete process.env.TEMP
      else process.env.TEMP = saved.temp
    }
  })
})

describe('控制请求兜底', () => {
  it('不支持或畸形的控制请求要回 deny，否则 CLI 会一直等到超时', async () => {
    const stub = tempCli(
      'bad-control.cjs',
      [
        'const NL = String.fromCharCode(10)',
        'const emit = (payload) => process.stdout.write(JSON.stringify(payload) + NL)',
        "emit({ type: 'system', subtype: 'init', model: 'stub', session_id: 'stub-bad' })",
        "emit({ type: 'control_request', request_id: 'r-bad', request: { subtype: 'not_a_tool' } })",
        "let buffer = ''",
        "process.stdin.setEncoding('utf8')",
        "process.stdin.on('data', (chunk) => {",
        '  buffer += chunk',
        '  let index = buffer.indexOf(NL)',
        '  while (index >= 0) {',
        '    const line = buffer.slice(0, index)',
        '    buffer = buffer.slice(index + 1)',
        '    const payload = JSON.parse(line)',
        "    if (payload && payload.type === 'control_response') {",
        '      const inner = payload.response && payload.response.response',
        "      emit({ type: 'assistant', message: { content: [{ type: 'text', text: 'behavior=' + (inner && inner.behavior) }] } })",
        "      emit({ type: 'result', subtype: 'success', is_error: false, result: 'ok' })",
        '      process.exit(0)',
        '    }',
        '    index = buffer.indexOf(NL)',
        '  }',
        '})',
        'setTimeout(() => {',
        "  emit({ type: 'assistant', message: { content: [{ type: 'text', text: 'behavior=none' }] } })",
        "  emit({ type: 'result', subtype: 'success', is_error: false, result: 'ok' })",
        '  process.exit(0)',
        '}, 1500)'
      ].join('\n')
    )
    try {
      const { events, exit } = await run('畸形控制请求', undefined, stub.cli)
      const text = events
        .filter((event): event is Extract<AgentRunEvent, { kind: 'text' }> => event.kind === 'text')
        .map((event) => event.text)
        .join('')
      expect(exit.code).toBe(0)
      expect(text).toContain('behavior=deny')
    } finally {
      stub.cleanup()
    }
  })
})

describe('进程收尾', () => {
  it('取消后进程退出要清掉强杀定时器', async () => {
    const stub = tempCli('slow.cjs', 'process.stdin.resume()\nsetInterval(() => {}, 1000)\n')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      let exited!: () => void
      const done = new Promise<void>((resolve) => {
        exited = resolve
      })
      const handle = startClaudeRun({
        prompt: '会被取消',
        cwd: process.cwd(),
        cli: stub.cli,
        onEvent: () => {},
        onExit: () => exited()
      })
      handle.cancel()
      await done
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
      stub.cleanup()
    }
  })
})

describe('超时与取消', () => {
  it('超时结束记 timedOut，不算用户取消', async () => {
    const hanging = tempCli('hang.cjs', 'process.stdin.resume()\nsetInterval(() => {}, 1000)\n')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const running = run('挂住不结束', undefined, hanging.cli)
      vi.advanceTimersByTime(15 * 60 * 1000)
      const { exit } = await running

      expect(exit).toMatchObject({ cancelled: false, timedOut: true })
    } finally {
      vi.useRealTimers()
      hanging.cleanup()
    }
  })
})
