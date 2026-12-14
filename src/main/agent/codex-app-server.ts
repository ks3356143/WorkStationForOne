import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import type { AgentPermissionRequest, AgentQuestion, AgentRunEvent } from '@shared/agent-stream'
import type { CodexMcpRuntime } from '../capabilities/codex-mcp'
import { isReadOnlyMcpTool } from '../mcp/tools'
import type { McpEndpoint } from '../mcp/server'
import type { ProviderRuntime } from '../providers'
import { resolveCodexCli, type AgentCli } from './cli'
import { writeCodexProviderConfig } from './codex'
import { buildCodexFileDiffs } from './file-diff'
import { externalMcpPlanDecision } from './external-mcp-policy'
import {
  MAX_PREVIEW,
  RUN_TIMEOUT_MS,
  asRecord,
  asString,
  clip,
  createCodexAppServerParser,
  numberId,
  pathsOf,
  type CodexAppServerParser
} from './codex-parser'

export { createCodexAppServerParser }
export type { CodexAppServerParser }

export function buildCodexAppServerArgs(cli: AgentCli, flags: string[] = []): string[] {
  return [...cli.prefixArgs, ...flags.flatMap((flag) => ['-c', flag]), 'app-server', '--stdio']
}

/**
 * app-server 的线程权限：`on-request` + 工作区写权限。沙箱兜住工作区，
 * 越界、联网和高风险动作会变成审批请求交给审批卡。
 * 不写 `~/.codex`；Provider 配置只落在应用自己的 codex-home。
 */
function threadParams(
  cwd: string,
  planMode = false,
  developerInstructions?: string
): Record<string, unknown> {
  const instructions = developerInstructions?.trim() || undefined
  if (planMode) {
    // 计划模式：只读沙箱挡住写入；on-request 让主进程只自动放行只读工具，
    // 写入类工具仍会在 permission 事件里被拒绝。
    return {
      cwd,
      approvalPolicy: 'on-request',
      sandbox: 'read-only',
      ...(instructions ? { developerInstructions: instructions } : {})
    }
  }
  return {
    cwd,
    approvalPolicy: 'on-request',
    permissions: ':workspace',
    ...(instructions ? { developerInstructions: instructions } : {})
  }
}

export interface CodexAppServerExit {
  code: number | null
  stderr: string
  cancelled: boolean
  /** 超时被杀；与用户主动取消分开上报 */
  timedOut: boolean
}

export interface CodexAppServerRunOptions {
  prompt: string
  /** 应用私有目录里的图片绝对路径；Codex 用 localImage 输入 */
  images?: string[]
  /** 续接 Codex 自己的 thread id */
  resumeId?: string
  /** 续接时用 thread/fork 创建新线程，保留上下文但不写回源线程 */
  forkThread?: boolean
  /** Codex 分叉截到这条 turn（含）；不传则复制整个线程 */
  forkTurnId?: string
  cwd: string
  provider: ProviderRuntime
  /** 工具维护的 Codex home；Provider 必须隔离，不能读写 ~/.codex */
  home: string
  /** 本回合的本地 MCP 端点；只注入子进程环境，不写 token 到配置 */
  mcp?: McpEndpoint
  /** 用户启用的外部 MCP；密钥只进子进程环境，工具策略用于审批 */
  externalMcp?: CodexMcpRuntime
  /** 透传给 app-server 的客户端版本，仅用于握手标识 */
  clientVersion?: string
  /** 计划模式：thread 固定只读沙箱，不执行写入 */
  planMode?: boolean
  /** 工具面关闭项生成的进程级 -c 参数 */
  flags?: string[]
  /** 托管运行时目录前缀；注入子进程 PATH */
  runtimePathPrefix?: string
  /** 工具优先级说明；只含名称，不含密钥或命令 */
  developerInstructions?: string
  /** 规则命中时在发卡前直接放行；返回命中作用域或 null */
  autoApprove?: (toolName: string) => 'session' | 'workspace' | null
  /** 规则直接放行写入前通知快照；审批卡路径由主进程在允许时抓取 */
  onWriteIntent?: (paths: string[], toolName: string) => void
  onEvent: (event: AgentRunEvent) => void
  onExit: (info: CodexAppServerExit) => void
  /** 省略时按环境解析；显式传 null 表示「没有可用的 CLI」 */
  cli?: AgentCli | null
}

export interface CodexAppServerHandle {
  sessionId: string
  cancel: () => void
  respondPermission: (requestId: string, behavior: 'allow' | 'deny', message?: string) => boolean
  respondQuestion: (
    requestId: string,
    answers: Record<string, string> | undefined,
    deny?: boolean
  ) => boolean
}

interface PendingApproval {
  id: string | number
  method: string
  params: Record<string, unknown>
}

interface PendingQuestion {
  id: string | number
  /** Codex 问题 id 与问题文本；回写 answers 以问题 id 为键 */
  questions: Array<{ id: string; question: string }>
}

const MAX_CODEX_QUESTIONS = 4

/** item/tool/requestUserInput → 应用的问题卡结构；形状不对返回 null（调用方回空答案）。 */
function parseCodexQuestions(
  params: Record<string, unknown>
): { questions: AgentQuestion[]; ids: Array<{ id: string; question: string }> } | null {
  const raw = params.questions
  if (!Array.isArray(raw) || raw.length === 0) return null
  const questions: AgentQuestion[] = []
  const ids: Array<{ id: string; question: string }> = []
  for (const entry of raw.slice(0, MAX_CODEX_QUESTIONS)) {
    const source = asRecord(entry) ?? {}
    const question = asString(source.question)?.trim()
    const id = asString(source.id)?.trim()
    if (!question || !id) return null
    const options = Array.isArray(source.options)
      ? source.options
          .map((option) => asRecord(option) ?? {})
          .map((option) => ({
            label: asString(option.label)?.trim() ?? '',
            ...(asString(option.description)?.trim()
              ? { description: asString(option.description)?.trim() ?? '' }
              : {})
          }))
          .filter((option) => option.label)
      : []
    questions.push({
      question,
      header: asString(source.header)?.trim().slice(0, 12) || '问题',
      options,
      multiSelect: false
    })
    ids.push({ id, question })
  }
  return questions.length > 0 ? { questions, ids } : null
}

function approvalRequest(
  method: string,
  params: Record<string, unknown>,
  parser: CodexAppServerParser
): { request: AgentPermissionRequest; method: string } | null {
  const itemId = asString(params.itemId)
  if (!itemId) return null

  if (method === 'item/commandExecution/requestApproval') {
    const command = asString(params.command) ?? ''
    const reason = asString(params.reason)
    const detail = clip(command || reason || asString(params.cwd) || '')
    const preview = JSON.stringify({
      command: params.command ?? null,
      cwd: params.cwd ?? null,
      reason: params.reason ?? null,
      kind: params.kind ?? null,
      availableDecisions: params.availableDecisions ?? null
    })
    return {
      method,
      request: {
        requestId: '',
        toolName: 'Shell',
        toolUseId: itemId,
        detail,
        ...(reason ? { description: reason } : {}),
        inputPreview:
          preview.length > MAX_PREVIEW ? `${preview.slice(0, MAX_PREVIEW - 1)}…` : preview
      }
    }
  }

  if (method === 'item/fileChange/requestApproval') {
    const item = parser.item(itemId) ?? {}
    const paths = pathsOf(item)
    const reason = asString(params.reason)
    const diffs = buildCodexFileDiffs(item.changes)
    const preview = JSON.stringify({
      itemId,
      reason: params.reason ?? null,
      grantRoot: params.grantRoot ?? null,
      changes: paths
    })
    return {
      method,
      request: {
        requestId: '',
        toolName: 'Patch',
        toolUseId: itemId,
        detail: clip(paths.join(' · ')),
        description: reason ?? 'Codex 请求应用文件改动。',
        inputPreview:
          preview.length > MAX_PREVIEW ? `${preview.slice(0, MAX_PREVIEW - 1)}…` : preview,
        paths,
        ...(diffs?.length ? { diffs } : {})
      }
    }
  }

  if (method === 'item/permissions/requestApproval') {
    const reason = asString(params.reason)
    const preview = JSON.stringify({
      cwd: params.cwd ?? null,
      reason: params.reason ?? null,
      permissions: params.permissions ?? null
    })
    return {
      method,
      request: {
        requestId: '',
        toolName: 'Permissions',
        toolUseId: itemId,
        detail: clip(reason ?? asString(params.cwd) ?? ''),
        description: reason ?? 'Codex 请求额外的文件或网络权限。',
        inputPreview:
          preview.length > MAX_PREVIEW ? `${preview.slice(0, MAX_PREVIEW - 1)}…` : preview
      }
    }
  }

  return null
}

/**
 * 启动一轮 `codex app-server --stdio`。用户文本、审批裁决都走 stdin JSON-RPC；
 * 命令行里只有固定 flag，不出现提示词、token 或用户路径。
 */
export function startCodexAppServerRun(options: CodexAppServerRunOptions): CodexAppServerHandle {
  const cli = options.cli === undefined ? resolveCodexCli() : options.cli
  const sessionId = randomUUID()
  let cancelled = false
  let timedOut = false
  let settled = false
  let sawTerminal = false
  let stderr = ''
  let nextRequestId = 1
  let lineBuffer = ''
  let threadId = ''

  const parser = createCodexAppServerParser()
  const pendingApprovals = new Map<string, PendingApproval>()
  const pendingQuestions = new Map<string, PendingQuestion>()
  const requestMethods = new Map<number, string>()

  if (!cli) {
    options.onEvent({ kind: 'error', message: '未找到 Codex CLI，请先安装并登录 codex' })
    queueMicrotask(() =>
      options.onExit({ code: null, stderr: '', cancelled: false, timedOut: false })
    )
    return {
      sessionId,
      cancel: () => {},
      respondPermission: () => false,
      respondQuestion: () => false
    }
  }

  const externalMcp =
    options.externalMcp && options.planMode
      ? {
          ...options.externalMcp,
          servers: options.externalMcp.servers.map((server) => ({
            ...server,
            allowedTools: []
          }))
        }
      : options.externalMcp

  try {
    writeCodexProviderConfig(options.home, options.provider, {
      ...(options.mcp ? { mcp: { url: options.mcp.url } } : {}),
      ...(externalMcp ? { external: externalMcp } : {})
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    options.onEvent({ kind: 'error', message: `写入 Codex Provider 配置失败：${message}` })
    queueMicrotask(() =>
      options.onExit({ code: null, stderr: '', cancelled: false, timedOut: false })
    )
    return {
      sessionId,
      cancel: () => {},
      respondPermission: () => false,
      respondQuestion: () => false
    }
  }

  const child: ChildProcessWithoutNullStreams = spawn(
    cli.bin,
    buildCodexAppServerArgs(cli, options.flags),
    {
      cwd: options.cwd,
      env: {
        ...process.env,
        ...(cli.viaNode ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
        ...(options.runtimePathPrefix
          ? { PATH: options.runtimePathPrefix + ';' + (process.env.PATH ?? '') }
          : {}),
        CODEX_HOME: options.home,
        WS_CODEX_PROVIDER_TOKEN: options.provider.token,
        ...(options.mcp ? { WS_CODEX_MCP_TOKEN: options.mcp.token } : {}),
        ...(options.externalMcp?.env ?? {})
      },
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
      windowsHide: true
    }
  )

  const send = (payload: Record<string, unknown>): boolean => {
    if (settled) return false
    try {
      child.stdin.write(`${JSON.stringify(payload)}\n`)
      return true
    } catch {
      return false
    }
  }

  const request = (method: string, params: Record<string, unknown>): number => {
    const id = nextRequestId
    nextRequestId += 1
    requestMethods.set(id, method)
    send({ id, method, params })
    return id
  }

  let killTimer: NodeJS.Timeout | null = null
  /** 取消后进程仍不退出就强杀；进程收尾时由 finish 清掉定时器，避免长会话堆积。 */
  const forceKillSoon = () => {
    if (killTimer) return
    killTimer = setTimeout(() => {
      if (!settled) child.kill('SIGKILL')
    }, 1500)
  }

  const finish = (code: number | null) => {
    if (settled) return
    settled = true
    clearTimeout(timer)
    if (killTimer) clearTimeout(killTimer)
    killTimer = null
    flush('', true)
    pendingApprovals.clear()
    pendingQuestions.clear()
    options.onExit({ code, stderr, cancelled, timedOut })
  }

  const terminate = (code: number | null) => {
    if (settled) return
    child.kill()
    // 这里立刻收尾，进程可能还挂着（忽略 SIGTERM）：补一次无条件强杀，unref 不拖住事件循环。
    setTimeout(() => child.kill('SIGKILL'), 1500).unref?.()
    finish(code)
  }

  const fail = (message: string) => {
    if (settled) return
    options.onEvent({ kind: 'error', message })
    // 非 0 退出码：无 result 事件时上层按 code===0 判成功，失败回合不能记成成功。
    terminate(1)
  }

  const respondApproval = (
    id: string | number,
    method: string,
    params: Record<string, unknown>,
    allow: boolean
  ): boolean => {
    if (method === 'mcp_elicitation') {
      return send({
        id,
        result: {
          action: allow ? 'accept' : 'decline',
          content: allow ? {} : null,
          _meta: null
        }
      })
    }
    if (method === 'item/permissions/requestApproval') {
      const requested = asRecord(params.permissions) ?? {}
      const granted: Record<string, unknown> = {}
      if (allow) {
        if (asRecord(requested.network)) granted.network = requested.network
        if (asRecord(requested.fileSystem)) granted.fileSystem = requested.fileSystem
      }
      return send({ id, result: { permissions: granted, scope: 'turn' } })
    }
    return send({
      id,
      result: { decision: allow ? 'accept' : 'decline' }
    })
  }

  const handleServerRequest = (record: Record<string, unknown>) => {
    const method = asString(record.method)
    if (!method) return
    const id = numberId(record.id)
    if (id === null) return
    const params = asRecord(record.params) ?? {}

    const approval = approvalRequest(method, params, parser)
    if (approval) {
      if (options.autoApprove?.(approval.request.toolName)) {
        // 规则命中时不发卡也不登记 pending：本轮直接放行，审批链接不到它
        options.onWriteIntent?.(
          approval.request.paths?.length
            ? approval.request.paths
            : (approval.request.diffs?.map((diff) => diff.path) ?? []),
          approval.request.toolName
        )
        respondApproval(id, method, params, true)
        return
      }
      const requestId = String(id)
      approval.request.requestId = requestId
      pendingApprovals.set(requestId, { id, method, params })
      options.onEvent({ kind: 'permission', request: approval.request })
      return
    }

    if (method === 'mcpServer/elicitation/request') {
      const meta = asRecord(params._meta)
      if (asString(meta?.codex_approval_kind) === 'mcp_tool_call') {
        const serverName = asString(params.serverName) ?? 'MCP'
        const message = asString(params.message) ?? ''
        const namedTool =
          asString(meta?.tool_name) ?? message.match(/tool\s+"([^"]+)"/i)?.[1] ?? null
        // 名字解析不出来时仍用占位符查外部策略 / 展示详情，但审批卡不能冒充可持久工具
        const tool = namedTool ?? 'tool'
        if (serverName === 'workstationforone' && isReadOnlyMcpTool(tool)) {
          // 读工具已经在本地桥侧放行并审计，不再让用户重复点一次 Codex 审批。
          send({ id, result: { action: 'accept', content: {}, _meta: null } })
          return
        }
        // 外部 MCP 的工具级策略是第二道闸：allow 自动接受，deny 直接拒绝，
        // 其余（含没测过工具的新 Server）仍进入审批卡。
        const externalPolicy = options.externalMcp?.policies[serverName]?.[tool]
        const externalDecision = externalMcpPlanDecision(
          options.planMode === true,
          meta?.readOnlyHint,
          externalPolicy
        )
        if (externalDecision === 'allow') {
          send({ id, result: { action: 'accept', content: {}, _meta: null } })
          return
        }
        if (externalDecision === 'deny') {
          send({ id, result: { action: 'decline', content: null, _meta: null } })
          return
        }
        // 未解析出工具名时不伪装成 `MCP · server/tool`：该前缀是工作区规则的资格标记
        const toolName = namedTool
          ? `MCP · ${serverName}/${tool}`
          : `MCP 未解析工具 · ${serverName}`
        if (options.autoApprove?.(toolName)) {
          send({ id, result: { action: 'accept', content: {}, _meta: null } })
          return
        }
        const description = asString(meta?.tool_description)
        const preview = JSON.stringify({
          serverName,
          tool,
          toolParams: meta?.tool_params ?? {},
          message
        })
        const requestId = String(id)
        pendingApprovals.set(requestId, { id, method: 'mcp_elicitation', params })
        options.onEvent({
          kind: 'permission',
          request: {
            requestId,
            toolName,
            toolUseId: asString(params.turnId) ?? serverName,
            detail: clip(description ?? message),
            ...(description ? { description: `允许 ${serverName} 调用 ${tool}？` } : {}),
            inputPreview:
              preview.length > MAX_PREVIEW ? `${preview.slice(0, MAX_PREVIEW - 1)}…` : preview
          }
        })
        return
      }
      send({ id, result: { action: 'decline', content: null, _meta: null } })
      return
    }

    if (method === 'item/tool/requestUserInput') {
      const parsed = parseCodexQuestions(params)
      if (!parsed) {
        send({ id, result: { answers: {} } })
        return
      }
      const requestId = String(id)
      pendingQuestions.set(requestId, { id, questions: parsed.ids })
      options.onEvent({
        kind: 'question',
        request: {
          requestId,
          toolUseId: asString(params.itemId) ?? '',
          questions: parsed.questions
        }
      })
      return
    }
    // 不认识的宿主请求不猜测回应方式，明确拒绝而不是私自放行。
    send({ id, error: { code: -32601, message: 'WorkStationForOne 不支持该宿主请求' } })
  }

  const handleNotification = (method: string, params: Record<string, unknown>) => {
    const events = parser.parse({ method, params })
    let sawError = false
    for (const event of events) {
      if (event.kind === 'result' || event.kind === 'error') sawTerminal = true
      if (event.kind === 'error') sawError = true
      options.onEvent(event)
    }
    if (method === 'turn/completed') {
      // 失败回合（parser 发 error、无 result）不能按 code===0 记成成功。
      terminate(sawError ? 1 : 0)
      return
    }
    if (method === 'error' && params.willRetry !== true) terminate(1)
  }

  const handleResponse = (record: Record<string, unknown>) => {
    const id = typeof record.id === 'number' ? record.id : null
    if (id === null) return
    const method = requestMethods.get(id)
    if (!method) return
    requestMethods.delete(id)
    const error = asRecord(record.error)
    if (error) {
      const message = asString(error.message) ?? 'Codex app-server 请求失败'
      if (method === 'thread/resume') {
        fail(`无法续接 Codex 会话：${message}。请新建一个 Codex 会话。`)
      } else if (method === 'thread/fork') {
        fail(`无法分叉 Codex 会话：${message}。请确认源会话仍在且 Codex Provider 可用。`)
      } else {
        fail(`Codex ${method} 失败：${message}`)
      }
      return
    }
    const result = asRecord(record.result) ?? {}

    if (method === 'initialize') {
      send({ method: 'initialized' })
      const params = threadParams(
        options.cwd,
        options.planMode === true,
        options.developerInstructions
      )
      if (options.forkThread) {
        if (!options.resumeId) {
          fail('Codex 真分叉缺少源线程 id')
          return
        }
        request('thread/fork', {
          threadId: options.resumeId,
          ...(options.forkTurnId ? { lastTurnId: options.forkTurnId } : {}),
          ...params
        })
      } else if (options.resumeId) {
        request('thread/resume', { threadId: options.resumeId, ...params })
      } else {
        request('thread/start', params)
      }
      return
    }

    if (method === 'thread/start' || method === 'thread/resume' || method === 'thread/fork') {
      const thread = asRecord(result.thread)
      const idValue = asString(thread?.id)
      if (!idValue) {
        fail('Codex 未返回可用的线程 id')
        return
      }
      threadId = idValue
      options.onEvent({
        kind: 'init',
        sessionId: idValue,
        ...(asString(result.model) ? { model: asString(result.model) } : {})
      })
      request('turn/start', {
        threadId,
        input: [
          ...(options.images ?? []).map((path) => ({ type: 'localImage', path })),
          { type: 'text', text: options.prompt }
        ]
      })
      return
    }

    if (method === 'turn/start') {
      const turn = asRecord(result.turn)
      const turnId = asString(turn?.id)
      if (!turnId) {
        fail('Codex 未返回回合 id')
        return
      }
      options.onEvent({ kind: 'turn', turnId })
    }
  }

  const handleLine = (line: string) => {
    const trimmed = line.trim()
    if (!trimmed.startsWith('{')) return
    let payload: unknown
    try {
      payload = JSON.parse(trimmed)
    } catch {
      return
    }
    const record = asRecord(payload)
    if (!record) return
    if (record.id !== undefined && record.method !== undefined) {
      handleServerRequest(record)
      return
    }
    if (record.id !== undefined) {
      handleResponse(record)
      return
    }
    const method = asString(record.method)
    if (!method) return
    handleNotification(method, asRecord(record.params) ?? {})
  }

  const flush = (chunk: string, final: boolean) => {
    lineBuffer += chunk
    const lines = lineBuffer.split(/\r?\n/)
    lineBuffer = final ? '' : (lines.pop() ?? '')
    for (const line of lines) handleLine(line)
    if (final && lineBuffer.trim()) handleLine(lineBuffer)
  }

  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk: string) => flush(chunk, false))
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk: string) => {
    stderr = `${stderr}${chunk}`.slice(-4000)
  })

  const timer = setTimeout(() => {
    timedOut = true
    terminate(null)
  }, RUN_TIMEOUT_MS)

  child.on('error', (error) => {
    if (settled) return
    options.onEvent({ kind: 'error', message: `启动 Codex app-server 失败：${error.message}` })
    finish(null)
  })
  child.on('close', (code) => {
    if (settled) return
    flush('', true)
    if (!cancelled && !sawTerminal) {
      if (code === 0) {
        options.onEvent({ kind: 'error', message: 'Codex 进程结束，但没有返回完成事件' })
      }
    }
    finish(code)
  })

  child.stdin.on('error', () => {
    // 进程提前退出时写 stdin 会 EPIPE，交给 close 处理
  })

  request('initialize', {
    clientInfo: {
      name: 'workstation-for-one',
      title: 'WorkStationForOne',
      version: options.clientVersion ?? '1.0.0'
    },
    capabilities: { experimentalApi: true }
  })

  return {
    sessionId,
    cancel: () => {
      cancelled = true
      child.kill()
      forceKillSoon()
    },
    respondPermission: (requestId, behavior) => {
      const pending = pendingApprovals.get(requestId)
      if (!pending || settled) return false
      pendingApprovals.delete(requestId)
      return respondApproval(pending.id, pending.method, pending.params, behavior === 'allow')
    },
    respondQuestion: (requestId, answers, deny = false) => {
      const pending = pendingQuestions.get(requestId)
      if (!pending || settled) return false
      if (!deny) {
        // 答案不全时不回写也不清 pending：与 Claude 一致，卡片留着让用户补齐重试。
        const scoped: Record<string, { answers: string[] }> = {}
        for (const question of pending.questions) {
          const answer = answers?.[question.question]?.trim()
          if (!answer) return false
          scoped[question.id] = { answers: [answer] }
        }
        const ok = send({ id: pending.id, result: { answers: scoped } })
        if (ok) pendingQuestions.delete(requestId)
        return ok
      }
      const ok = send({ id: pending.id, result: { answers: {} } })
      if (ok) pendingQuestions.delete(requestId)
      return ok
    }
  }
}
