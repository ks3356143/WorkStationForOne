import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { MCP_DEFAULT_MODES, type McpDomain, type McpMode } from '@shared/ipc'
import type { McpPermissionInput, McpPermissionOutcome } from './permissions'
import { MCP_TOOLS, runMcpTool, type McpData, type McpToolResult } from './tools'
import { summarizeArgs } from './views'

export interface McpEndpoint {
  url: string
  token: string
}

/** CLI 的 --permission-prompt-tool 指向此工具；只在有外部 MCP 的 Claude 会话里暴露。 */
export const APPROVAL_TOOL = {
  name: 'approval_request',
  description:
    '内部权限转发工具：仅由 Claude Code 的 --permission-prompt-tool 调用，模型不要直接调用。',
  inputSchema: {
    type: 'object',
    properties: {
      tool_name: { type: 'string' },
      input: { type: 'object' },
      tool_use_id: { type: 'string' }
    },
    required: ['tool_name'],
    additionalProperties: true
  }
} as const

export interface McpExternalApprovalInput {
  sessionId: string
  toolName: string
  input: Record<string, unknown>
  toolUseId: string
}

export type McpExternalApprovalDecision =
  | { behavior: 'allow'; updatedInput: Record<string, unknown> }
  | { behavior: 'deny'; message: string }

export interface McpQuestionInput {
  sessionId: string
  input: Record<string, unknown>
  toolUseId: string
}

export type McpQuestionDecision =
  | { behavior: 'allow'; answers: Record<string, string> }
  | { behavior: 'deny'; message: string }

export interface McpHooks {
  /** 当前域权限；缺省使用默认模式 */
  mode?: (domain: McpDomain) => McpMode
  /** 写入成功后通知渲染层重新读库 */
  notifyChanged?: (domains: McpDomain[]) => void
  /** 询问模式：阻塞到用户决定或超时 */
  requestPermission?: (input: McpPermissionInput) => Promise<McpPermissionOutcome>
  /** 本会话已允许或命中工作区审批规则；命中则跳过询问卡 */
  isPreApproved?: (sessionId: string, tool: string) => boolean
  /** 外部 MCP 工具的审批中继；由 Agent IPC 弹同一张工具审批卡 */
  requestExternalApproval?: (
    input: McpExternalApprovalInput
  ) => Promise<McpExternalApprovalDecision>
  /** AskUserQuestion 中继：问题卡由 Agent IPC 弹出，返回用户答案 */
  requestQuestion?: (input: McpQuestionInput) => Promise<McpQuestionDecision>
  /** 只有存在外部 MCP 的 Claude 会话才暴露 approval_request */
  hasApprovalRelay?: (sessionId: string) => boolean
  /** 内置工具开关；缺省视为全部启用 */
  isToolEnabled?: (name: string) => boolean
  /** 计划模式等只读会话拒绝写入工具；返回原因时不发审批卡 */
  writeDenial?: (sessionId: string) => string | null
}

export interface McpBridgeOptions {
  /** 崩溃后的首次重启等待；之后指数退避到 30 秒 */
  restartDelayMs?: number
  /** 幂等缓存条数上限；超出后淘汰最旧的键 */
  idempotencyLimit?: number
}

const MAX_BODY = 256 * 1024
const RATE_WINDOW_MS = 60 * 1000
const RATE_LIMIT = 120
const PROTOCOL_VERSION = '2025-06-18'
const MAX_IDEMPOTENCY_ENTRIES = 500

function clip(value: string, max = 1200): string {
  const flat = value.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
}

function rpcResult(id: unknown, result: unknown): unknown {
  return { jsonrpc: '2.0', id, result }
}

function rpcError(id: unknown, code: number, message: string): unknown {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

/** 请求体超限：与 JSON 解析失败区分开，响应 413 而不是 400。 */
class BodyTooLargeError extends Error {}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0
    let body = ''
    req.setEncoding('utf8')
    req.on('data', (chunk: string) => {
      size += Buffer.byteLength(chunk)
      if (size > MAX_BODY) {
        reject(new BodyTooLargeError('请求体过大'))
        return
      }
      body += chunk
    })
    req.on('end', () => resolve(body))
    req.on('error', reject)
  })
}

/**
 * 本地 MCP 只读桥：随机端口 + 每轮会话一个 Bearer Token。
 * 只绑定 127.0.0.1；token 只存在内存与传给 CLI 的临时配置文件里，
 * 不写日志、不写审计、不进命令行参数。
 */
export class McpBridge {
  private server: Server | null = null
  private port = 0
  private readonly tokens = new Map<string, string>()
  private readonly limits = new Map<string, { count: number; resetAt: number }>()
  private readonly idempotency = new Map<string, McpToolResult>()
  private closing = false
  private restartTimer: NodeJS.Timeout | null = null
  private restartAttempts = 0

  constructor(
    private readonly data: McpData,
    private readonly version = '0.0.0',
    private readonly hooks: McpHooks = {},
    private readonly options: McpBridgeOptions = {}
  ) {}

  async start(): Promise<number> {
    if (this.server && this.port) return this.port
    this.closing = false
    this.restartAttempts = 0
    return this.listen(0)
  }

  private async listen(port: number): Promise<number> {
    const server = createServer((req, res) => {
      void this.handle(req, res).catch(() => {
        if (!res.headersSent) res.statusCode = 500
        res.end()
      })
    })
    try {
      await new Promise<void>((resolve, reject) => {
        const onError = (error: Error) => {
          server.off('listening', onListening)
          reject(error)
        }
        const onListening = () => {
          server.off('error', onError)
          resolve()
        }
        server.once('error', onError)
        server.once('listening', onListening)
        server.listen(port, '127.0.0.1')
      })
    } catch (error) {
      server.close()
      throw error
    }
    const address = server.address()
    if (!address || typeof address === 'string') {
      server.close()
      throw new Error('MCP 服务没有拿到端口')
    }
    this.server = server
    this.port = address.port
    this.restartAttempts = 0
    server.on('error', (error) => {
      if (this.server !== server) return
      this.handleServerError(error)
    })
    server.on('close', () => {
      if (this.server !== server) return
      this.handleServerClose()
    })
    return this.port
  }

  private handleServerError(error: Error): void {
    if (this.closing) return
    console.error('[mcp] 服务异常，准备重启', error)
    const server = this.server
    this.server = null
    server?.close()
    server?.closeAllConnections?.()
    this.scheduleRestart()
  }

  private handleServerClose(): void {
    if (this.closing) return
    this.server = null
    this.scheduleRestart()
  }

  private scheduleRestart(): void {
    if (this.closing || this.restartTimer) return
    const base = this.options.restartDelayMs ?? 500
    const delay = Math.min(base * 2 ** this.restartAttempts, 30_000)
    this.restartAttempts += 1
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null
      if (this.closing) return
      void this.listen(this.port)
        .then((port) => {
          console.log('[mcp] 数据桥已重启，端口', port)
          this.restartAttempts = 0
        })
        .catch((error: unknown) => {
          console.error('[mcp] 重启失败，稍后重试', error)
          this.scheduleRestart()
        })
    }, delay)
  }

  issue(sessionId: string): McpEndpoint | null {
    if (!this.server || !this.port) return null
    const token = randomBytes(24).toString('hex')
    this.tokens.set(token, sessionId)
    return { url: `http://127.0.0.1:${this.port}/mcp`, token }
  }

  revoke(token: string): void {
    const sessionId = this.tokens.get(token)
    this.tokens.delete(token)
    // 限流计数按会话累积：token 撤销且该会话没有别的 token 时一并清掉。
    if (sessionId && ![...this.tokens.values()].includes(sessionId)) {
      this.limits.delete(sessionId)
    }
  }

  close(): void {
    this.closing = true
    if (this.restartTimer) clearTimeout(this.restartTimer)
    this.restartTimer = null
    this.tokens.clear()
    this.limits.clear()
    this.idempotency.clear()
    const server = this.server
    this.server = null
    server?.close()
    server?.closeAllConnections?.()
    this.port = 0
  }

  /** 常量时间比较；token 少，遍历成本可以忽略。 */
  private sessionFor(token: string): string | undefined {
    const provided = Buffer.from(token)
    for (const [candidate, sessionId] of this.tokens) {
      const expected = Buffer.from(candidate)
      if (expected.length === provided.length && timingSafeEqual(expected, provided)) {
        return sessionId
      }
    }
    return undefined
  }

  private allow(sessionId: string): boolean {
    const now = Date.now()
    for (const [key, value] of this.limits) {
      if (now >= value.resetAt) this.limits.delete(key)
    }
    const entry = this.limits.get(sessionId)
    if (!entry || now >= entry.resetAt) {
      this.limits.set(sessionId, { count: 1, resetAt: now + RATE_WINDOW_MS })
      return true
    }
    if (entry.count >= RATE_LIMIT) return false
    entry.count += 1
    return true
  }

  /** 记录幂等结果；缓存有上限，避免长会话把内存吃满。 */
  private rememberIdempotent(key: string, output: McpToolResult): void {
    this.idempotency.delete(key)
    this.idempotency.set(key, output)
    const limit = this.options.idempotencyLimit ?? MAX_IDEMPOTENCY_ENTRIES
    while (this.idempotency.size > limit) {
      const oldest = this.idempotency.keys().next().value
      if (typeof oldest !== 'string') break
      this.idempotency.delete(oldest)
    }
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    res.setHeader('Cache-Control', 'no-store')
    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
    if (path !== '/mcp') {
      res.statusCode = 404
      res.end()
      return
    }
    if (req.method === 'GET') {
      res.statusCode = 405
      res.setHeader('Allow', 'POST')
      res.end()
      return
    }
    if (req.method === 'DELETE') {
      res.statusCode = 204
      res.end()
      return
    }
    if (req.method !== 'POST') {
      res.statusCode = 405
      res.setHeader('Allow', 'POST')
      res.end()
      return
    }

    const header = req.headers.authorization
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : ''
    const sessionId = token ? this.sessionFor(token) : undefined
    if (!sessionId) {
      res.statusCode = 401
      res.setHeader('WWW-Authenticate', 'Bearer')
      res.end()
      return
    }
    // 只在 Accept 明确不兼容时拒绝：缺省与通配都放行，避免卡住真实 CLI 客户端。
    const accept = req.headers.accept
    if (
      typeof accept === 'string' &&
      accept.trim() !== '' &&
      !/application\/json|text\/event-stream|\*\/\*/.test(accept)
    ) {
      res.statusCode = 406
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(rpcError(null, -32600, 'Accept 需要 application/json')))
      return
    }
    if (!this.allow(sessionId)) {
      res.statusCode = 429
      res.setHeader('Retry-After', '60')
      res.end()
      return
    }

    let payload: unknown
    try {
      payload = JSON.parse(await readBody(req))
    } catch (error) {
      const tooLarge = error instanceof BodyTooLargeError
      res.statusCode = tooLarge ? 413 : 400
      res.setHeader('Content-Type', 'application/json')
      res.end(
        JSON.stringify(
          tooLarge ? rpcError(null, -32600, '请求体过大') : rpcError(null, -32700, 'JSON 解析失败')
        )
      )
      return
    }

    const messages = Array.isArray(payload) ? payload : [payload]
    const responses: unknown[] = []
    for (const message of messages) {
      const response = await this.dispatch(message, sessionId)
      if (response) responses.push(response)
    }

    if (responses.length === 0) {
      res.statusCode = 202
      res.end()
      return
    }
    res.statusCode = 200
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(Array.isArray(payload) ? responses : responses[0]))
  }

  private relayEnabled(sessionId: string): boolean {
    try {
      return this.hooks.hasApprovalRelay?.(sessionId) === true
    } catch {
      // 查询失败按不暴露处理
      return false
    }
  }

  /** 开关注解失败时按「启用」处理，避免查询异常让整个工具表消失。 */
  private enabledTools(): typeof MCP_TOOLS {
    try {
      return MCP_TOOLS.filter((tool) => this.hooks.isToolEnabled?.(tool.name) !== false)
    } catch {
      return MCP_TOOLS
    }
  }

  /** CLI 的 --permission-prompt-tool 会带 {tool_name,input,tool_use_id} 调用这里。 */
  private async handleApprovalRequest(sessionId: string, raw: unknown): Promise<unknown> {
    const args = asRecord(raw)
    const toolName = typeof args.tool_name === 'string' ? args.tool_name.trim() : ''
    const toolUseId = typeof args.tool_use_id === 'string' ? args.tool_use_id.trim() : ''
    const input = asRecord(args.input)
    if (!toolName || toolName.length > 300) {
      return toolResponse({
        text: JSON.stringify({ behavior: 'deny', message: '审批请求缺少有效的工具名' })
      })
    }
    if (toolName === APPROVAL_TOOL.name) {
      return toolResponse({
        text: JSON.stringify({ behavior: 'deny', message: '不能审批审批工具本身' })
      })
    }
    if (toolName === 'AskUserQuestion') {
      let decision: McpQuestionDecision
      try {
        decision = this.hooks.requestQuestion
          ? await this.hooks.requestQuestion({ sessionId, input, toolUseId })
          : { behavior: 'deny', message: '应用问答服务不可用' }
      } catch (error) {
        console.error('[mcp] 问答中继失败', error)
        decision = { behavior: 'deny', message: '问答请求失败' }
      }
      // 问答卡的批准 / 拒绝同样留痕：外部工具审批已经写审计，这里补齐。
      this.data.audit.record({
        at: Date.now(),
        domain: 'mcp',
        action: decision.behavior === 'allow' ? 'approve' : 'deny',
        targetId: sessionId,
        title: 'AskUserQuestion',
        source: 'agent',
        detail: 'question'
      })
      return toolResponse({
        text: JSON.stringify(
          decision.behavior === 'allow'
            ? {
                behavior: 'allow',
                updatedInput: { questions: input.questions, answers: decision.answers },
                toolUseID: toolUseId
              }
            : decision
        )
      })
    }
    let decision: McpExternalApprovalDecision
    try {
      decision = this.hooks.requestExternalApproval
        ? await this.hooks.requestExternalApproval({ sessionId, toolName, input, toolUseId })
        : { behavior: 'deny', message: '应用审批服务不可用' }
    } catch (error) {
      console.error('[mcp] 外部工具审批失败', error)
      decision = { behavior: 'deny', message: '审批请求失败' }
    }
    this.data.audit.record({
      at: Date.now(),
      domain: 'mcp',
      action: decision.behavior === 'allow' ? 'approve' : 'deny',
      targetId: sessionId,
      title: clip(toolName, 200),
      source: 'agent',
      detail: 'external'
    })
    return toolResponse({ text: JSON.stringify(decision) })
  }

  private async dispatch(message: unknown, sessionId: string): Promise<unknown | null> {
    const record = asRecord(message)
    const hasId = Object.hasOwn(record, 'id')
    const id = hasId ? record.id : undefined
    const method = typeof record.method === 'string' ? record.method : ''

    if (record.jsonrpc !== '2.0' || !method) {
      return hasId ? rpcError(id, -32600, '无效的 JSON-RPC 请求') : null
    }
    // initialized / cancelled 等通知不需要响应
    if (!hasId) return null

    if (method === 'initialize') {
      const params = asRecord(record.params)
      const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : ''
      // 只回自己支持的版本：原样回显会让客户端以为任意新旧版本都被接受。
      return rpcResult(id, {
        protocolVersion: requested === PROTOCOL_VERSION ? requested : PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'workstation-for-one', version: this.version }
      })
    }
    if (method === 'ping') return rpcResult(id, {})
    if (method === 'tools/list') {
      // 被关闭的内置工具既不列出也不执行：只隐藏列表挡不住模型按旧名调用。
      const tools = this.enabledTools()
      return rpcResult(id, {
        tools: this.relayEnabled(sessionId) ? [...tools, APPROVAL_TOOL] : tools
      })
    }
    if (method === 'tools/call') {
      const params = asRecord(record.params)
      const name = typeof params.name === 'string' ? params.name : ''
      if (!name) return rpcError(id, -32602, '缺少工具名')
      if (name === APPROVAL_TOOL.name) {
        if (!this.relayEnabled(sessionId)) {
          return rpcResult(id, toolResponse({ text: `未知工具：${name}`, isError: true }))
        }
        return rpcResult(id, await this.handleApprovalRequest(sessionId, params.arguments))
      }
      const def = MCP_TOOLS.find((tool) => tool.name === name)
      if (!def) {
        return rpcResult(id, toolResponse({ text: `未知工具：${name}`, isError: true }))
      }
      if (this.hooks.isToolEnabled?.(name) === false) {
        return rpcResult(id, toolResponse({ text: `工具已关闭：${name}`, isError: true }))
      }
      const args = asRecord(params.arguments)
      let cacheKey = ''
      if (def.write) {
        const denial = this.hooks.writeDenial?.(sessionId)
        if (denial) {
          this.data.audit.record({
            at: Date.now(),
            domain: 'mcp',
            action: 'deny',
            targetId: sessionId,
            title: name,
            source: 'agent',
            detail: 'denied_by_plan_mode'
          })
          return rpcResult(id, toolResponse({ text: denial, isError: true }))
        }
        const mode = this.hooks.mode?.(def.domain) ?? MCP_DEFAULT_MODES[def.domain]
        let allowed = mode === 'write'
        if (mode === 'ask') {
          if (this.hooks.isPreApproved?.(sessionId, name)) {
            allowed = true
          } else {
            const decision = await this.hooks.requestPermission?.({
              sessionId,
              domain: def.domain,
              tool: name,
              detail: clip(def.description),
              preview: clip(JSON.stringify(args))
            })
            allowed = decision === 'once' || decision === 'session' || decision === 'workspace'
          }
        }
        if (!allowed) {
          this.data.audit.record({
            at: Date.now(),
            domain: 'mcp',
            action: 'deny',
            targetId: sessionId,
            title: name,
            source: 'agent',
            detail: `denied_by_policy (mode=${mode})`
          })
          return rpcResult(id, toolResponse({ text: 'denied_by_policy', isError: true }))
        }
        const key = typeof args.idempotency_key === 'string' ? args.idempotency_key.trim() : ''
        if (!key) {
          return rpcResult(id, toolResponse({ text: 'idempotency_key 不能为空', isError: true }))
        }
        cacheKey = `${sessionId}:${name}:${key}`
        const cached = this.idempotency.get(cacheKey)
        if (cached) return rpcResult(id, toolResponse(cached))
      }
      if (def.write) {
        try {
          const output = this.data.transaction(() => {
            const result = runMcpTool(name, params.arguments, this.data, {
              sessionId,
              write: true
            })
            // 审计失败会抛出，让业务写入一起回滚。
            this.data.audit.recordStrict({
              at: Date.now(),
              domain: 'mcp',
              action: result.isError ? 'fail' : 'write',
              targetId: sessionId,
              title: name,
              source: 'agent',
              detail: summarizeArgs(args)
            })
            return result
          })
          if (!output.isError) {
            this.rememberIdempotent(cacheKey, output)
            // 事务已提交：通知渲染层失败只能记日志，不能落到下面的「已回滚」分支，
            // 否则模型会以为没写成功而重试，造成重复写入。
            try {
              this.hooks.notifyChanged?.([def.domain])
            } catch (error) {
              console.error('[mcp] 通知渲染层失败，写入已提交', error)
            }
          }
          return rpcResult(id, toolResponse(output))
        } catch (error) {
          console.error('[mcp] 写入事务失败，已回滚', error)
          // 回滚后的失败证据尽力记录；这里失败也不能再抛回 JSON-RPC。
          this.data.audit.record({
            at: Date.now(),
            domain: 'mcp',
            action: 'fail',
            targetId: sessionId,
            title: name,
            source: 'agent',
            detail: 'transaction_failed'
          })
          return rpcResult(id, toolResponse({ text: '写入失败，事务已回滚', isError: true }))
        }
      }
      try {
        const output = runMcpTool(name, params.arguments, this.data, { sessionId })
        return rpcResult(id, toolResponse(output))
      } catch {
        return rpcResult(id, toolResponse({ text: '工具执行失败', isError: true }))
      }
    }
    return rpcError(id, -32601, `未知方法：${method}`)
  }
}

function toolResponse(output: McpToolResult): unknown {
  return {
    content: [{ type: 'text', text: output.text }],
    ...(output.isError ? { isError: true } : {})
  }
}
