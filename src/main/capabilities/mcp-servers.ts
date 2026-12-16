import { randomUUID } from 'node:crypto'
import { safeStorage } from 'electron'
import type {
  ExternalMcpCatalogEntry,
  ExternalMcpSaveInput,
  ExternalMcpServerRecord,
  ExternalMcpTargets,
  ExternalMcpUpdateInfo,
  McpImportResult,
  McpToolApproval
} from '@shared/ipc'
import { redactSensitiveText } from '@shared/redact'
import type { CapabilityRepository } from '../db/capabilities'
import type { StoredOAuth } from '../db/capabilities-rows'
import { catalogEntry, MCP_CATALOG } from './catalog'
import { buildCodexMcpRuntime, type CodexMcpRuntime } from './codex-mcp'
import { assertMcpHttpEndpoint, probeMcpServer } from './mcp-client'
import { exportMcpConfig, parseMcpConfig } from './mcp-config'
import { decryptSecrets } from './mcp-secrets'
import { describeLoginError, loginOAuth, refreshOAuthToken, type ExistingOAuth } from './oauth/flow'
import { startLoopbackCallback } from './oauth/loopback'
import type { OAuthFetch } from './oauth/types'
import {
  accessTokenFromStored,
  encryptSecret,
  refreshTokenFromStored,
  registrationFromStored
} from './oauth/store'

const MAX_NAME = 60
const MAX_DESCRIPTION = 240
const MAX_COMMAND = 500
const MAX_ARG = 500
const MAX_ARGS = 40
const MAX_SECRET = 4000
const MAX_SECRETS = 40
const UPDATE_TIMEOUT = 8_000
const DEFAULT_OAUTH_PORTS = Array.from({ length: 10 }, (_, index) => 43110 + index)

export interface McpOAuthDeps {
  fetch: OAuthFetch
  openExternal: (url: string) => Promise<void>
  now?: () => number
  ports?: number[]
}

export interface McpServerRuntime {
  name: string
  type: 'stdio' | 'http'
  command?: string
  args?: string[]
  env?: Record<string, string>
  url?: string
  headers?: Record<string, string>
}

function trimmed(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/** 抹掉报错里回显的已配置密钥值（env / header 明文）。 */
function redactSecretValues(message: string, values: Iterable<string>): string {
  let result = message
  for (const value of values) {
    if (value.length >= 4) result = result.split(value).join('[已隐藏]')
  }
  return result
}

function keyName(value: string, kind: 'env' | 'header'): string {
  const pattern = kind === 'env' ? /^[A-Za-z_][A-Za-z0-9_]*$/ : /^[A-Za-z0-9-]+$/
  if (!pattern.test(value)) throw new Error(kind === 'env' ? '环境变量名无效' : 'Header 名无效')
  return value
}

function slug(value: string): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return base || 'mcp'
}

function assertName(value: unknown): string {
  const name = trimmed(value, MAX_NAME)
  if (!name) throw new Error('名称不能为空')
  return name
}

function assertDescription(value: unknown): string {
  return trimmed(value, MAX_DESCRIPTION)
}

function normalizeArgs(value: unknown): string[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error('参数必须是数组')
  if (value.length > MAX_ARGS) throw new Error('参数过多')
  return value.map((item) => {
    if (typeof item !== 'string') throw new Error('参数必须是字符串')
    if (item.length > MAX_ARG) throw new Error('单个参数过长')
    return item
  })
}

function secretMap(value: unknown, kind: 'env' | 'header'): Map<string, Buffer> | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(kind === 'env' ? '环境变量格式无效' : 'Header 格式无效')
  }
  const entries = Object.entries(value as Record<string, unknown>)
  if (entries.length > MAX_SECRETS) throw new Error('密钥项过多')
  if (entries.length > 0 && !safeStorage.isEncryptionAvailable()) {
    throw new Error('系统加密不可用，无法保存密钥')
  }
  const result = new Map<string, Buffer>()
  for (const [rawKey, rawValue] of entries) {
    const key = keyName(trimmed(rawKey, 120), kind)
    const value = trimmed(rawValue, MAX_SECRET)
    if (!value) continue
    result.set(key, safeStorage.encryptString(value))
  }
  return result
}

function secretKeys(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => trimmed(item, 120))
    .filter(Boolean)
}

function uniqueKey(repository: CapabilityRepository, base: string, id: string): string {
  const root = slug(base)
  let candidate = root === 'workstationforone' ? `${root}-local` : root
  let index = 2
  while (true) {
    const existing = repository.findMcpServerByKey(candidate)
    if (!existing || existing.id === id) return candidate
    candidate = `${root}-${index}`
    index += 1
  }
}

/** both 表示两个 Agent 都下发；其余只给指定的一方。 */
function targetsAgent(targets: ExternalMcpTargets | undefined, agent: 'claude' | 'codex'): boolean {
  return !targets || targets === 'both' || targets === agent
}

function latestArgs(entry: ExternalMcpCatalogEntry, version: string): string[] {
  if (!entry.packageName) return entry.args
  if (!version) return entry.args
  if (entry.registry === 'npm') return ['-y', `${entry.packageName}@${version}`]
  if (entry.registry === 'pypi') return [`${entry.packageName}==${version}`]
  return entry.args
}

async function latestVersion(entry: ExternalMcpCatalogEntry): Promise<string> {
  if (!entry.packageName || !entry.registry) return entry.version ?? ''
  const url =
    entry.registry === 'npm'
      ? `https://registry.npmjs.org/${encodeURIComponent(entry.packageName)}/latest`
      : `https://pypi.org/pypi/${encodeURIComponent(entry.packageName)}/json`
  const response = await fetch(url, {
    signal: AbortSignal.timeout(UPDATE_TIMEOUT),
    headers: { accept: 'application/json' }
  })
  if (!response.ok) throw new Error(`版本查询失败：HTTP ${response.status}`)
  const data = (await response.json()) as Record<string, unknown>
  if (entry.registry === 'npm') return trimmed(data.version, 60)
  const info = typeof data.info === 'object' && data.info !== null ? data.info : {}
  return trimmed((info as Record<string, unknown>).version, 60)
}

/**
 * 应用私有的外部 MCP Server 管理：配置与密钥只落本机库，
 * 启动 Claude 时解密成临时配置，从不碰 ~/.claude、~/.codex。
 */
export class McpServerService {
  private readonly logins = new Map<string, Promise<{ ok: boolean; message: string }>>()
  private readonly refreshes = new Map<string, Promise<string>>()

  constructor(
    private readonly repository: CapabilityRepository,
    private readonly appVersion = '0.0.0',
    private readonly oauth?: McpOAuthDeps,
    private readonly runtimes?: {
      rewrite(command: string, args: string[]): { command: string; args: string[] }
    }
  ) {}

  catalog(): ExternalMcpCatalogEntry[] {
    return MCP_CATALOG.map((entry) => ({ ...entry, args: [...entry.args] }))
  }

  list(): ExternalMcpServerRecord[] {
    return this.repository.listMcpServers()
  }

  add(input: ExternalMcpSaveInput): ExternalMcpServerRecord {
    const catalog = input.catalogId ? catalogEntry(input.catalogId) : undefined
    if (input.catalogId && !catalog) throw new Error('内置 MCP 条目不存在')
    if (
      catalog &&
      this.repository.listMcpServers().some((server) => server.catalogId === catalog.id)
    ) {
      throw new Error('这个内置 MCP 已经安装')
    }
    const name = assertName(catalog?.name ?? input.name)
    const description = assertDescription(catalog?.description ?? input.description)
    const transport = catalog?.transport ?? input.transport
    if (transport !== 'stdio' && transport !== 'http') throw new Error('传输方式无效')
    const command = trimmed(catalog?.command ?? input.command, MAX_COMMAND)
    const args = normalizeArgs(catalog?.args ?? input.args)
    const url = trimmed(catalog?.url ?? input.url, 2000)
    if (transport === 'stdio' && !command) throw new Error('stdio 服务器必须填写命令')
    if (transport === 'http') assertMcpHttpEndpoint(url)
    const id = `mcp-${randomUUID()}`
    const env = secretMap(input.env, 'env')
    const headers = secretMap(input.headers, 'header')
    const created = this.repository.createMcpServer({
      id,
      key: uniqueKey(this.repository, catalog?.id ?? name, id),
      name,
      description,
      transport,
      command,
      args,
      url,
      source: catalog ? 'catalog' : 'manual',
      catalogId: catalog?.id ?? '',
      version: catalog ? (input.version ?? catalog.version ?? '') : '',
      enabled: false,
      trusted: false,
      targets: input.targets ?? 'both',
      auth: transport === 'http' ? (input.auth ?? 'headers') : 'headers'
    })
    this.repository.replaceSecrets(
      id,
      env,
      headers,
      secretKeys(input.removeEnvKeys),
      secretKeys(input.removeHeaderKeys)
    )
    return this.repository.findMcpServer(created.id) ?? created
  }

  update(id: string, input: ExternalMcpSaveInput): ExternalMcpServerRecord {
    const existing = this.repository.findMcpServer(id)
    if (!existing) throw new Error('MCP Server 不存在')
    const catalog = existing.catalogId ? catalogEntry(existing.catalogId) : undefined
    const name = assertName(input.name || existing.name)
    const description = assertDescription(input.description ?? existing.description)
    const transport = input.transport ?? existing.transport
    if (transport !== 'stdio' && transport !== 'http') throw new Error('传输方式无效')
    const command = trimmed(input.command ?? existing.command, MAX_COMMAND)
    const args = input.args === undefined ? existing.args : normalizeArgs(input.args)
    const url = trimmed(input.url ?? existing.url, 2000)
    if (transport === 'stdio' && !command) throw new Error('stdio 服务器必须填写命令')
    if (transport === 'http') assertMcpHttpEndpoint(url)
    const endpointChanged =
      transport !== existing.transport ||
      command !== existing.command ||
      args.join('\n') !== existing.args.join('\n') ||
      url !== existing.url
    const env = secretMap(input.env, 'env')
    const headers = secretMap(input.headers, 'header')
    const updated = this.repository.updateMcpServer(id, {
      name,
      description,
      transport,
      command,
      args,
      url,
      source: catalog ? 'catalog' : 'manual',
      catalogId: existing.catalogId,
      version: input.version ?? existing.version,
      enabled: endpointChanged ? false : existing.enabled,
      trusted: endpointChanged ? false : existing.trusted,
      targets: input.targets ?? existing.targets,
      auth: transport === 'http' ? (input.auth ?? existing.auth) : 'headers'
    })
    const authChanged = (input.auth ?? existing.auth) !== existing.auth || endpointChanged
    if (authChanged || transport === 'stdio') this.repository.clearOAuth(id)
    this.repository.replaceSecrets(
      id,
      env,
      headers,
      secretKeys(input.removeEnvKeys),
      secretKeys(input.removeHeaderKeys)
    )
    if (!updated) throw new Error('MCP Server 保存失败')
    return this.repository.findMcpServer(id) ?? updated
  }

  remove(id: string): void {
    this.repository.removeMcpServer(id)
  }

  setEnabled(id: string, enabled: boolean, trust = false): ExternalMcpServerRecord {
    const server = this.repository.findMcpServer(id)
    if (!server) throw new Error('MCP Server 不存在')
    if (enabled && !server.trusted && !trust) {
      throw new Error('启用外部 MCP 前需要先确认信任其命令与参数')
    }
    const updated = this.repository.setMcpEnabled(id, enabled, enabled ? true : undefined)
    if (!updated) throw new Error('MCP Server 状态保存失败')
    return updated
  }

  async login(id: string): Promise<{ ok: boolean; message: string }> {
    const server = this.repository.findMcpServer(id)
    if (!server) throw new Error('MCP Server 不存在')
    if (server.transport !== 'http') throw new Error('OAuth 只用于 HTTP MCP Server')
    if (server.auth !== 'oauth') throw new Error('先把认证方式切换为 OAuth 登录')
    if (!this.oauth) throw new Error('OAuth 登录仅在桌面应用可用')
    const running = this.logins.get(id)
    if (running) return running
    const task = this.runLogin(server).finally(() => this.logins.delete(id))
    this.logins.set(id, task)
    return task
  }

  private async runLogin(
    server: ExternalMcpServerRecord
  ): Promise<{ ok: boolean; message: string }> {
    const deps = this.oauth
    if (!deps) return { ok: false, message: 'OAuth 登录仅在桌面应用可用' }
    const stored = this.repository.oauthFor(server.id)
    try {
      const existing: ExistingOAuth | null = stored ? registrationFromStored(stored) : null
      const result = await loginOAuth({
        resourceUrl: server.url,
        ports: deps.ports ?? DEFAULT_OAUTH_PORTS,
        existing,
        deps: {
          fetch: deps.fetch,
          openExternal: deps.openExternal,
          startCallback: (ports, state) => startLoopbackCallback(ports, undefined, state),
          now: deps.now ?? Date.now
        }
      })
      // 登录期间用户可能改了地址、切走 OAuth 或删掉 Server：旧回调结果不能再写回
      const current = this.repository.findMcpServer(server.id)
      if (
        !current ||
        current.url !== server.url ||
        current.transport !== 'http' ||
        current.auth !== 'oauth'
      ) {
        return { ok: false, message: '登录期间 Server 配置已变化，请重新登录' }
      }
      this.repository.saveOAuthRegistration(server.id, {
        ...result.registration,
        clientSecret: result.registration.clientSecret
          ? encryptSecret(result.registration.clientSecret)
          : null
      })
      this.repository.saveOAuthTokens(server.id, {
        accessToken: encryptSecret(result.tokens.accessToken),
        refreshToken: result.tokens.refreshToken ? encryptSecret(result.tokens.refreshToken) : null,
        expiresAt: result.tokens.expiresAt
      })
      return { ok: true, message: 'OAuth 登录完成' }
    } catch (error) {
      const message = describeLoginError(error)
      if (stored) this.repository.setOAuthError(server.id, message)
      return { ok: false, message }
    }
  }

  logout(id: string): void {
    const server = this.repository.findMcpServer(id)
    if (!server) throw new Error('MCP Server 不存在')
    this.repository.clearOAuth(id)
  }

  /** 提前 60 秒刷新；失败时记错误并抛出可读原因。并发调用共享同一次刷新。 */
  private async ensureOAuthToken(serverId: string, force: boolean): Promise<string> {
    const deps = this.oauth
    if (!deps) throw new Error('OAuth 登录仅在桌面应用可用')
    const stored = this.repository.oauthFor(serverId)
    if (!stored) throw new Error('还没有完成 OAuth 登录')
    const now = (deps.now ?? Date.now)()
    const access = accessTokenFromStored(stored)
    const fresh = stored.expiresAt !== null && stored.expiresAt - 60_000 > now
    if (!force && access && fresh) return access

    // 直接在当前调用里再调一次会撞上 refresh_token 轮换
    const pending = this.refreshes.get(serverId)
    if (pending) return pending
    const task = this.refreshToken(serverId, stored, deps).finally(() =>
      this.refreshes.delete(serverId)
    )
    this.refreshes.set(serverId, task)
    return task
  }

  private async refreshToken(
    serverId: string,
    stored: StoredOAuth,
    deps: McpOAuthDeps
  ): Promise<string> {
    const refresh = refreshTokenFromStored(stored)
    if (!refresh) {
      this.repository.setOAuthError(serverId, '登录已过期，请重新登录')
      throw new Error('登录已过期，请重新登录')
    }
    try {
      const tokens = await refreshOAuthToken({
        registration: registrationFromStored(stored),
        refreshToken: refresh,
        deps: { fetch: deps.fetch, now: deps.now ?? Date.now }
      })
      // 刷新在途时用户可能重新登录（换了客户端注册）或退出：旧客户端的结果不能写回
      const current = this.repository.oauthFor(serverId)
      if (!current || current.clientId !== stored.clientId || current.issuer !== stored.issuer) {
        throw new Error('登录状态已变化，请重新登录')
      }
      this.repository.saveOAuthTokens(serverId, {
        accessToken: encryptSecret(tokens.accessToken),
        refreshToken: tokens.refreshToken
          ? encryptSecret(tokens.refreshToken)
          : stored.refreshToken,
        expiresAt: tokens.expiresAt
      })
      return tokens.accessToken
    } catch (error) {
      const message = describeLoginError(error)
      const current = this.repository.oauthFor(serverId)
      if (current && current.clientId === stored.clientId && current.issuer === stored.issuer) {
        this.repository.setOAuthError(serverId, message)
      }
      throw new Error(message)
    }
  }

  async test(id: string): Promise<ExternalMcpServerRecord> {
    const server = this.repository.findMcpServer(id)
    if (!server) throw new Error('MCP Server 不存在')
    if (!server.trusted) throw new Error('先确认信任这个 MCP Server，再测试连接')
    const secretValues: string[] = []
    try {
      const secrets = this.repository.secretsFor(id)
      const env = decryptSecrets(secrets.env)
      const headers = { ...decryptSecrets(secrets.headers) }
      secretValues.push(...Object.values(env), ...Object.values(headers))
      if (server.auth === 'oauth') {
        const token = await this.ensureOAuthToken(id, false)
        headers.Authorization = `Bearer ${token}`
      }
      const result = await probeMcpServer({
        transport: server.transport,
        ...(server.transport === 'stdio'
          ? {
              ...(() => {
                const rewritten = this.runtimes?.rewrite(server.command, [...server.args]) ?? {
                  command: server.command,
                  args: [...server.args]
                }
                return { command: rewritten.command, args: rewritten.args }
              })(),
              ...(Object.keys(env).length ? { env } : {})
            }
          : { url: server.url, ...(Object.keys(headers).length ? { headers } : {}) }),
        version: this.appVersion
      })
      this.repository.syncTools(id, result.tools)
      return (
        this.repository.setMcpTest(
          id,
          result.tools.map((tool) => tool.name),
          ''
        ) ?? server
      )
    } catch (error) {
      // 子进程 stderr 与远端错误体可能回显密钥，落库 / 审计前统一脱敏
      const clean = (text: string) =>
        redactSecretValues(redactSensitiveText(text, 300), secretValues)
      const message = clean(error instanceof Error ? error.message : '连接测试失败')
      let retryMessage: string | null = null
      if (server.auth === 'oauth' && /401|403|凭据被拒绝/.test(message)) {
        try {
          const token = await this.ensureOAuthToken(id, true)
          const secrets = this.repository.secretsFor(id)
          const env = decryptSecrets(secrets.env)
          const headers = { ...decryptSecrets(secrets.headers), Authorization: `Bearer ${token}` }
          const retried = await probeMcpServer({
            transport: server.transport,
            ...(server.transport === 'stdio'
              ? {
                  command: server.command,
                  args: server.args,
                  ...(Object.keys(env).length ? { env } : {})
                }
              : { url: server.url, headers }),
            version: this.appVersion
          })
          this.repository.syncTools(id, retried.tools)
          return (
            this.repository.setMcpTest(
              id,
              retried.tools.map((tool) => tool.name),
              ''
            ) ?? server
          )
        } catch (retryError) {
          // 刷新失败（如登录已过期）才是用户真正要看到的原因
          retryMessage = clean(
            retryError instanceof Error ? retryError.message : '刷新 Token 后重试仍失败'
          )
        }
      }
      // 测试失败保留已知工具与既有审批策略，改配置时才清空
      return this.repository.setMcpTest(id, server.toolNames, retryMessage ?? message) ?? server
    }
  }

  importConfig(text: string): McpImportResult {
    const parsed = parseMcpConfig(text)
    const existing = new Set(
      this.repository.listMcpServers().map((server) => server.name.trim().toLowerCase())
    )
    const added: ExternalMcpServerRecord[] = []
    const skipped: string[] = []
    const errors = [...parsed.errors]
    for (const input of parsed.inputs) {
      const key = input.name.trim().toLowerCase()
      if (existing.has(key)) {
        skipped.push(input.name)
        continue
      }
      try {
        added.push(this.add(input))
        existing.add(key)
      } catch (error) {
        errors.push({
          name: input.name,
          message: error instanceof Error ? error.message : '导入失败'
        })
      }
    }
    return { added, skipped, errors }
  }

  exportConfig(): string {
    return exportMcpConfig(this.repository.listMcpServers())
  }

  setToolPolicy(id: string, toolName: string, approval: McpToolApproval): ExternalMcpServerRecord {
    const server = this.repository.findMcpServer(id)
    if (!server) throw new Error('MCP Server 不存在')
    if (!server.trusted) throw new Error('先确认信任这个 MCP Server，再配置工具权限')
    if (!server.tools.some((tool) => tool.name === toolName)) {
      throw new Error('工具不存在，请先测试连接')
    }
    this.repository.setToolApproval(id, toolName, approval)
    return this.repository.findMcpServer(id) ?? server
  }

  /**
   * Codex Provider 会话用的外部 Server 配置：密钥只以环境变量名下发，
   * 值与工具策略留给调用方注入子进程 / 审批。
   */
  async codexRuntime(): Promise<CodexMcpRuntime> {
    const live = new Map(
      (await this.runtimeServers('codex')).map((server) => [server.name, server])
    )
    return buildCodexMcpRuntime(
      this.repository
        .listMcpServers()
        .filter((server) => server.enabled && server.trusted)
        .filter((server) => targetsAgent(server.targets, 'codex'))
        // OAuth 刷新失败被 runtimeServers 跳过的 Server 不能以无鉴权形式下发
        .filter((server) => server.auth !== 'oauth' || live.has(server.key))
        .map((server) => {
          const runtime = live.get(server.key)
          const rewritten = this.runtimes?.rewrite(server.command, [...server.args]) ?? {
            command: server.command,
            args: [...server.args]
          }
          return {
            key: server.key,
            transport: server.transport,
            command: rewritten.command,
            args: rewritten.args,
            url: server.url,
            ...(runtime?.env ? { env: runtime.env } : {}),
            ...(runtime?.headers ? { headers: runtime.headers } : {}),
            tools: server.tools.map((tool) => ({
              name: tool.name,
              approval: tool.approval
            }))
          }
        })
    )
  }

  /** Claude 启动时只自动批准用户显式设为 allow 的外部工具。 */
  claudeToolPolicy(): { allowed: string[]; denied: string[] } {
    const allowed: string[] = []
    const denied: string[] = []
    for (const server of this.repository.listMcpServers()) {
      if (!server.enabled || !server.trusted) continue
      if (!targetsAgent(server.targets, 'claude')) continue
      for (const tool of server.tools) {
        if (tool.approval === 'ask') continue
        const name = `mcp__${server.key}__${tool.name}`
        if (tool.approval === 'allow') allowed.push(name)
        else denied.push(name)
      }
    }
    return { allowed, denied }
  }

  async checkUpdates(): Promise<ExternalMcpUpdateInfo[]> {
    const servers = this.repository.listMcpServers().filter((server) => server.catalogId)
    const results = await Promise.all(
      servers.map(async (server) => {
        const entry = catalogEntry(server.catalogId)
        if (!entry) {
          return {
            id: server.id,
            name: server.name,
            currentVersion: server.version,
            latestVersion: server.version,
            hasUpdate: false
          }
        }
        try {
          const latest = await latestVersion(entry)
          return {
            id: server.id,
            name: server.name,
            currentVersion: server.version,
            latestVersion: latest,
            hasUpdate: Boolean(latest) && latest !== server.version
          }
        } catch {
          return {
            id: server.id,
            name: server.name,
            currentVersion: server.version,
            latestVersion: server.version,
            hasUpdate: false
          }
        }
      })
    )
    return results
  }

  async applyUpdate(id: string): Promise<ExternalMcpServerRecord> {
    const server = this.repository.findMcpServer(id)
    if (!server) throw new Error('MCP Server 不存在')
    const entry = server.catalogId ? catalogEntry(server.catalogId) : undefined
    if (!entry?.packageName) throw new Error('这个 Server 没有可更新的内置来源')
    const latest = await latestVersion(entry)
    if (!latest) throw new Error('没有查到新版本')
    const args = latestArgs(entry, latest)
    const updated = this.repository.updateMcpServer(
      id,
      {
        name: server.name,
        description: server.description,
        transport: server.transport,
        command: entry.command,
        args,
        url: server.url,
        source: server.source,
        catalogId: server.catalogId,
        version: latest,
        enabled: server.enabled,
        trusted: server.trusted,
        targets: server.targets
      },
      { preserveTools: true }
    )
    if (!updated) throw new Error('MCP Server 更新失败')
    return updated
  }

  /** 启动 Claude 前取启用的 Server；密钥只在主进程解密，进临时配置。 */
  async runtimeServers(agent?: 'claude' | 'codex'): Promise<McpServerRuntime[]> {
    const servers = this.repository
      .listMcpServers()
      .filter((server) => server.enabled && server.trusted)
      .filter((server) => !agent || targetsAgent(server.targets, agent))
    const result: McpServerRuntime[] = []
    for (const server of servers) {
      if (server.transport === 'stdio') {
        let env: Record<string, string>
        try {
          env = decryptSecrets(this.repository.secretsFor(server.id).env)
        } catch (error) {
          console.warn(
            `[mcp] ${server.name} 凭据解密失败，本轮跳过：${error instanceof Error ? error.message : '未知原因'}`
          )
          continue
        }
        const rewritten = this.runtimes?.rewrite(server.command, [...server.args]) ?? {
          command: server.command,
          args: [...server.args]
        }
        result.push({
          name: server.key,
          type: 'stdio' as const,
          command: rewritten.command,
          args: rewritten.args,
          ...(Object.keys(env).length > 0 ? { env } : {})
        })
        continue
      }
      let headers: Record<string, string>
      try {
        headers = { ...decryptSecrets(this.repository.secretsFor(server.id).headers) }
      } catch (error) {
        console.warn(
          `[mcp] ${server.name} 凭据解密失败，本轮跳过：${error instanceof Error ? error.message : '未知原因'}`
        )
        continue
      }
      if (server.auth === 'oauth') {
        try {
          headers.Authorization = `Bearer ${await this.ensureOAuthToken(server.id, false)}`
        } catch (error) {
          // 刷新失败：跳过这个 Server，不让一轮会话整体起不来
          console.warn(
            `[mcp] ${server.name} OAuth 刷新失败，本轮跳过：${error instanceof Error ? error.message : '未知原因'}`
          )
          continue
        }
      }
      result.push({
        name: server.key,
        type: 'http' as const,
        url: server.url,
        ...(Object.keys(headers).length > 0 ? { headers } : {})
      })
    }
    return result
  }
}
