import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { safeStorage } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CapabilityRepository } from '../db/capabilities'
import { migrate, openDatabase } from '../db/database'
import { McpServerService } from './mcp-servers'

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: vi.fn(() => true),
    encryptString: vi.fn((value: string) => Buffer.from(`enc:${value}`)),
    decryptString: vi.fn((value: Buffer) => value.toString().replace('enc:', ''))
  }
}))

const STUB = join(process.cwd(), 'scripts', 'stub-mcp-server.cjs')
const dirs: string[] = []

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'wsfo-mcp-service-'))
  dirs.push(dir)
  const db = openDatabase(join(dir, 'workstation.db'))
  migrate(db)
  return { db, service: new McpServerService(new CapabilityRepository(db)) }
}

beforeEach(() => {
  vi.mocked(safeStorage.isEncryptionAvailable).mockReturnValue(true)
})

afterEach(() => {
  vi.unstubAllGlobals()
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
})

describe('McpServerService', () => {
  it('内置目录添加后默认停用且未信任，重复添加会被拒绝', () => {
    const { db, service } = setup()
    const created = service.add({ name: 'Memory', transport: 'stdio', catalogId: 'memory' })
    expect(created).toMatchObject({
      name: 'Memory',
      source: 'catalog',
      catalogId: 'memory',
      enabled: false,
      trusted: false
    })
    expect(() => service.add({ name: 'Memory', transport: 'stdio', catalogId: 'memory' })).toThrow(
      /已经安装/
    )
    db.close()
  })

  it('启用必须显式信任，信任后 runtime 生成 stdio 配置并解密 env', async () => {
    const { db, service } = setup()
    const created = service.add({
      name: 'Custom',
      transport: 'stdio',
      command: 'node',
      args: ['server.js'],
      env: { API_KEY: 'secret' }
    })
    expect(() => service.setEnabled(created.id, true)).toThrow(/信任/)
    const enabled = service.setEnabled(created.id, true, true)
    expect(enabled.enabled).toBe(true)
    expect(enabled.trusted).toBe(true)

    const runtime = await service.runtimeServers()
    expect(runtime).toHaveLength(1)
    expect(runtime[0]).toMatchObject({
      name: created.key,
      type: 'stdio',
      command: 'node',
      args: ['server.js'],
      env: { API_KEY: 'secret' }
    })
    db.close()
  })

  it('已信任的 stdio Server 可测试连接并保存工具清单', async () => {
    const { db, service } = setup()
    const created = service.add({
      name: 'Stub',
      transport: 'stdio',
      command: process.execPath,
      args: [STUB]
    })
    await expect(service.test(created.id)).rejects.toThrow(/信任/)
    service.setEnabled(created.id, true, true)
    const tested = await service.test(created.id)
    expect(tested.lastError).toBe('')
    expect(tested.toolNames).toEqual(['echo', 'stub_status'])
    expect(tested.tools.map((tool) => [tool.name, tool.readOnly, tool.approval])).toEqual([
      ['echo', true, 'ask'],
      ['stub_status', true, 'ask']
    ])
    expect(tested.lastTestAt).toBeTypeOf('number')

    const allowed = service.setToolPolicy(tested.id, 'echo', 'allow')
    expect(allowed.tools.find((tool) => tool.name === 'echo')?.approval).toBe('allow')
    service.setToolPolicy(tested.id, 'stub_status', 'deny')
    expect(service.claudeToolPolicy()).toEqual({
      allowed: [`mcp__${tested.key}__echo`],
      denied: [`mcp__${tested.key}__stub_status`]
    })
    db.close()
  })

  it('Codex 运行时带密钥环境变量名与工具策略，不下发停用 Server', async () => {
    const { db, service } = setup()
    const created = service.add({
      name: 'Stub',
      transport: 'stdio',
      command: process.execPath,
      args: [STUB],
      env: { API_KEY: 'secret' }
    })
    service.setEnabled(created.id, true, true)
    const tested = await service.test(created.id)
    service.setToolPolicy(tested.id, 'echo', 'allow')
    service.setToolPolicy(tested.id, 'stub_status', 'deny')
    service.add({ name: 'Off', transport: 'stdio', command: 'node' })

    const runtime = await service.codexRuntime()
    expect(runtime.servers).toHaveLength(1)
    expect(runtime.servers[0]).toMatchObject({
      key: tested.key,
      transport: 'stdio',
      command: process.execPath,
      args: [STUB],
      envVars: [`WS_MCP_${tested.key.toUpperCase()}_E_API_KEY`],
      allowedTools: ['echo'],
      disabledTools: ['stub_status']
    })
    expect(runtime.env).toEqual({
      [`WS_MCP_${tested.key.toUpperCase()}_E_API_KEY`]: 'secret'
    })
    expect(runtime.policies[tested.key]).toEqual({
      echo: 'allow',
      stub_status: 'deny'
    })
    db.close()
  })

  it('MCP JSON 导入跳过重名，导出不泄露密钥值', () => {
    const { db, service } = setup()
    const imported = service.importConfig(
      JSON.stringify({
        mcpServers: {
          Remote: {
            url: 'https://example.com/mcp',
            headers: { Authorization: 'Bearer secret' }
          },
          Local: {
            command: 'node',
            args: ['x.js'],
            env: { TOKEN: 'secret' }
          },
          'Bad Name': {}
        }
      })
    )
    expect(imported.added.map((item) => item.name)).toEqual(['Remote', 'Local'])
    expect(imported.errors).toHaveLength(1)
    expect(imported.added.every((item) => !item.enabled && !item.trusted)).toBe(true)

    const duplicate = service.importConfig(
      JSON.stringify({ mcpServers: { Remote: { command: 'node', args: ['y.js'] } } })
    )
    expect(duplicate.added).toHaveLength(0)
    expect(duplicate.skipped).toEqual(['Remote'])

    const exported = JSON.parse(service.exportConfig()) as {
      mcpServers: Record<string, { headers?: Record<string, string>; env?: Record<string, string> }>
    }
    expect(exported.mcpServers.Remote.headers).toEqual({ Authorization: '' })
    expect(exported.mcpServers.Local.env).toEqual({ TOKEN: '' })
    expect(service.exportConfig()).not.toContain('Bearer secret')
    expect(service.exportConfig()).not.toContain('"secret"')
    db.close()
  })

  it('测试失败时保存可读错误，不抛出到 UI', async () => {
    const { db, service } = setup()
    const created = service.add({
      name: 'Missing',
      transport: 'stdio',
      command: 'definitely-not-a-command-wsfo',
      args: []
    })
    service.setEnabled(created.id, true, true)
    const tested = await service.test(created.id)
    expect(tested.toolNames).toEqual([])
    expect(tested.lastError).toMatch(/找不到 MCP 命令/)
    db.close()
  })

  it('密钥解密失败时跳过该 Server 而不拖垮整轮会话', async () => {
    const { db, service } = setup()
    const created = service.add({
      name: 'Broken',
      transport: 'stdio',
      command: 'node',
      args: ['s.js'],
      env: { API_KEY: 'secret' }
    })
    service.setEnabled(created.id, true, true)
    vi.mocked(safeStorage.decryptString).mockImplementationOnce(() => {
      throw new Error('dpapi broken')
    })
    expect(await service.runtimeServers()).toEqual([])
    db.close()
  })

  it('HTTP Server 保存 header 加密值，列表不回传值', async () => {
    const { db, service } = setup()
    const created = service.add({
      name: 'Remote',
      transport: 'http',
      url: 'https://example.com/mcp',
      headers: { Authorization: 'Bearer secret' }
    })
    expect(created.headerKeys).toEqual(['Authorization'])
    expect(JSON.stringify(service.list())).not.toContain('Bearer secret')
    service.setEnabled(created.id, true, true)
    expect((await service.runtimeServers())[0]).toMatchObject({
      type: 'http',
      url: 'https://example.com/mcp',
      headers: { Authorization: 'Bearer secret' }
    })
    db.close()
  })

  it('修改命令会重新停用并清掉信任', () => {
    const { db, service } = setup()
    const created = service.add({
      name: 'Custom',
      transport: 'stdio',
      command: 'node',
      args: ['a.js']
    })
    service.setEnabled(created.id, true, true)
    const updated = service.update(created.id, {
      name: 'Custom',
      transport: 'stdio',
      command: 'node',
      args: ['b.js']
    })
    expect(updated.enabled).toBe(false)
    expect(updated.trusted).toBe(false)
    db.close()
  })

  it('按 Agent 归属过滤运行时 Server 与 Claude 工具策略', async () => {
    const { db, service } = setup()
    const both = service.add({ name: 'Both', transport: 'stdio', command: 'node', args: ['a.js'] })
    const onlyCodex = service.add({
      name: 'Codex Only',
      transport: 'stdio',
      command: 'node',
      args: ['b.js'],
      targets: 'codex'
    })
    const onlyClaude = service.add({
      name: 'Claude Only',
      transport: 'stdio',
      command: 'node',
      args: ['c.js'],
      targets: 'claude'
    })
    for (const server of [both, onlyCodex, onlyClaude]) service.setEnabled(server.id, true, true)

    expect(new Set((await service.runtimeServers('claude')).map((s) => s.name))).toEqual(
      new Set([both.key, onlyClaude.key])
    )
    expect(new Set((await service.runtimeServers('codex')).map((s) => s.name))).toEqual(
      new Set([both.key, onlyCodex.key])
    )
    expect((await service.runtimeServers()).map((s) => s.name)).toHaveLength(3)

    expect(new Set((await service.codexRuntime()).servers.map((s) => s.key))).toEqual(
      new Set([both.key, onlyCodex.key])
    )
    db.close()
  })

  it('改归属不重置启用与信任，工具策略只覆盖该 Agent 的 Server', async () => {
    const { db, service } = setup()
    const created = service.add({
      name: 'Flaky',
      transport: 'stdio',
      command: 'node',
      args: ['a.js']
    })
    service.setEnabled(created.id, true, true)
    const updated = service.update(created.id, {
      name: 'Flaky',
      transport: 'stdio',
      command: 'node',
      args: ['a.js'],
      targets: 'codex'
    })
    expect(updated.enabled).toBe(true)
    expect(updated.trusted).toBe(true)
    expect(updated.targets).toBe('codex')

    new CapabilityRepository(db).syncTools(created.id, [
      { name: 'echo', description: '', readOnly: true }
    ])
    new CapabilityRepository(db).setToolApproval(created.id, 'echo', 'allow')
    expect(service.claudeToolPolicy().allowed).toEqual([])
    expect((await service.codexRuntime()).servers[0].allowedTools).toEqual(['echo'])
    db.close()
  })

  it('检查更新并应用内置目录的新版本命令', async () => {
    const { db, service } = setup()
    const created = service.add({ name: 'Memory', transport: 'stdio', catalogId: 'memory' })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ version: '9.9.9' })
      }))
    )

    const updates = await service.checkUpdates()
    expect(updates).toHaveLength(1)
    expect(updates[0]).toMatchObject({ id: created.id, latestVersion: '9.9.9', hasUpdate: true })

    const updated = await service.applyUpdate(created.id)
    expect(updated.version).toBe('9.9.9')
    expect(updated.args).toEqual(['-y', '@modelcontextprotocol/server-memory@9.9.9'])
    db.close()
  })

  it('拒绝非法 HTTP 地址与空命令', () => {
    const { db, service } = setup()
    expect(() => service.add({ name: 'Bad', transport: 'http', url: 'file:///x' })).toThrow()
    expect(() => service.add({ name: 'Bad', transport: 'stdio', command: '' })).toThrow()
    db.close()
  })

  it('非回环 HTTP 地址必须使用 HTTPS，回环 http 仍可用', () => {
    const { db, service } = setup()
    expect(() =>
      service.add({ name: 'Plain', transport: 'http', url: 'http://example.com/mcp' })
    ).toThrow(/HTTPS/)
    expect(() =>
      service.add({ name: 'Cred', transport: 'http', url: 'https://user:pass@example.com/mcp' })
    ).toThrow(/账号密码/)
    const local = service.add({
      name: 'Local',
      transport: 'http',
      url: 'http://127.0.0.1:3000/mcp'
    })
    expect(local.url).toBe('http://127.0.0.1:3000/mcp')
    db.close()
  })

  it('测试失败的报错文本脱敏后才落库', async () => {
    const { db, service } = setup()
    const created = service.add({
      name: 'Leaky',
      transport: 'stdio',
      command: process.execPath,
      args: ['-e', "console.error('invalid token: sk-abcdefgh12345678'); process.exit(1)"]
    })
    service.setEnabled(created.id, true, true)
    const tested = await service.test(created.id)
    expect(tested.lastError).toContain('[已隐藏]')
    expect(tested.lastError).not.toContain('sk-abcdefgh12345678')
    db.close()
  })

  it('测试失败的报错文本不回显已配置的密钥值', async () => {
    const { db, service } = setup()
    const created = service.add({
      name: 'LeakyEnv',
      transport: 'stdio',
      command: process.execPath,
      args: ['-e', "console.error('bad key: ' + process.env.MY_SECRET); process.exit(1)"],
      env: { MY_SECRET: 'super-secret-value-123' }
    })
    service.setEnabled(created.id, true, true)
    const tested = await service.test(created.id)
    expect(tested.lastError).not.toContain('super-secret-value-123')
    expect(tested.lastError).toContain('[已隐藏]')
    db.close()
  })

  it('应用更新时保留已有工具审批策略', async () => {
    const { db, service } = setup()
    const created = service.add({ name: 'Memory', transport: 'stdio', catalogId: 'memory' })
    service.setEnabled(created.id, true, true)
    const repo = new CapabilityRepository(db)
    repo.syncTools(created.id, [
      { name: 'echo', description: '', readOnly: true },
      { name: 'write', description: '', readOnly: false }
    ])
    repo.setToolApproval(created.id, 'echo', 'allow')
    repo.setToolApproval(created.id, 'write', 'deny')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ version: '9.9.9' }) }))
    )
    const updated = await service.applyUpdate(created.id)
    expect(updated.version).toBe('9.9.9')
    expect(updated.tools.map((tool) => [tool.name, tool.approval])).toEqual([
      ['echo', 'allow'],
      ['write', 'deny']
    ])
    db.close()
  })
})

describe('McpServerService OAuth', () => {
  const RESOURCE = 'https://example.com/mcp'

  const json = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' }
    })

  function oauthSetup(
    refresh?: () => Response | Promise<Response>,
    hooks?: {
      duringAuthorize?: (server: ReturnType<McpServerService['add']>) => void
    }
  ) {
    const dir = mkdtempSync(join(tmpdir(), 'wsfo-mcp-oauth-'))
    dirs.push(dir)
    const db = openDatabase(join(dir, 'workstation.db'))
    migrate(db)
    let now = Date.now()
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (url === RESOURCE) {
        return new Response('{}', {
          status: 401,
          headers: {
            'www-authenticate':
              'Bearer resource_metadata="https://example.com/.well-known/oauth-protected-resource"'
          }
        })
      }
      if (url.endsWith('/.well-known/oauth-protected-resource')) {
        return json({
          resource: RESOURCE,
          authorization_servers: ['https://auth.example.com'],
          scopes_supported: ['read']
        })
      }
      if (url.endsWith('/.well-known/oauth-authorization-server')) {
        return json({
          issuer: 'https://auth.example.com',
          authorization_endpoint: 'https://auth.example.com/authorize',
          token_endpoint: 'https://auth.example.com/token',
          registration_endpoint: 'https://auth.example.com/register',
          code_challenge_methods_supported: ['S256'],
          scopes_supported: ['read']
        })
      }
      if (url === 'https://auth.example.com/register') {
        return json(
          { client_id: 'client-1', client_secret: 'secret-1', token_endpoint_auth_method: 'none' },
          201
        )
      }
      if (url === 'https://auth.example.com/token') {
        const form = new URLSearchParams(String(init?.body ?? ''))
        if (form.get('grant_type') === 'refresh_token') {
          return refresh ? refresh() : json({ access_token: 'access-2', expires_in: 3600 })
        }
        return json({
          access_token: 'access-1',
          refresh_token: 'refresh-1',
          expires_in: 3600,
          scope: 'read'
        })
      }
      throw new Error(`unexpected fetch ${url}`)
    })
    const service = new McpServerService(new CapabilityRepository(db), '0.0.0', {
      fetch: fetchImpl as never,
      openExternal: async (url) => {
        const authorize = new URL(url)
        const state = authorize.searchParams.get('state') ?? ''
        const redirect = authorize.searchParams.get('redirect_uri') ?? ''
        hooks?.duringAuthorize?.(server)
        await fetch(`${redirect}?code=code-1&state=${encodeURIComponent(state)}`)
      },
      now: () => now,
      ports: [0]
    })
    const server = service.add({
      name: 'Notion',
      transport: 'http',
      url: RESOURCE,
      auth: 'oauth'
    })
    service.setEnabled(server.id, true, true)
    return {
      db,
      service,
      server,
      advance: (ms: number) => {
        now += ms
      }
    }
  }

  it('登录后运行时注入 Bearer，列表不泄露 Token', async () => {
    const { db, service, server } = oauthSetup()
    const result = await service.login(server.id)
    expect(result.ok).toBe(true)
    const saved = service.list().find((item) => item.id === server.id)
    expect(saved?.auth).toBe('oauth')
    expect(saved?.oauth?.state).toBe('connected')
    expect(saved?.oauth?.issuer).toBe('https://auth.example.com')
    expect(JSON.stringify(service.list())).not.toContain('access-1')

    expect((await service.runtimeServers())[0]).toMatchObject({
      type: 'http',
      url: RESOURCE,
      headers: { Authorization: 'Bearer access-1' }
    })
    db.close()
  })

  it('Token 过期时自动刷新', async () => {
    const { db, service, server, advance } = oauthSetup()
    await service.login(server.id)
    advance(3_600_000)
    expect((await service.runtimeServers())[0]).toMatchObject({
      headers: { Authorization: 'Bearer access-2' }
    })
    db.close()
  })

  it('刷新失败时跳过该 Server 并标记错误', async () => {
    const { db, service, server, advance } = oauthSetup(() => json({ error: 'invalid_grant' }, 400))
    await service.login(server.id)
    advance(3_600_000)
    expect(await service.runtimeServers()).toHaveLength(0)
    const saved = service.list().find((item) => item.id === server.id)
    expect(saved?.oauth?.state).toBe('error')
    expect(saved?.oauth?.lastError).toContain('重新登录')
    db.close()
  })

  it('退出登录清空 OAuth 记录', async () => {
    const { db, service, server } = oauthSetup()
    await service.login(server.id)
    service.logout(server.id)
    expect(service.list().find((item) => item.id === server.id)?.oauth).toBeNull()
    expect(await service.runtimeServers()).toHaveLength(0)
    db.close()
  })

  it('并发过期时只发一次 refresh_token 请求', async () => {
    let refreshCalls = 0
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const { db, service, server, advance } = oauthSetup(async () => {
      refreshCalls += 1
      await gate
      return json({ access_token: 'access-2', expires_in: 3600 })
    })
    await service.login(server.id)
    advance(3_600_000)
    const pending = Promise.all([service.runtimeServers(), service.runtimeServers()])
    release()
    const [first, second] = await pending
    expect(refreshCalls).toBe(1)
    expect(first[0]).toMatchObject({ headers: { Authorization: 'Bearer access-2' } })
    expect(second[0]).toMatchObject({ headers: { Authorization: 'Bearer access-2' } })
    db.close()
  })

  it('登录期间配置被改动时丢弃旧回调结果', async () => {
    const ctx = oauthSetup(undefined, {
      duringAuthorize: (server) => {
        ctx.service.update(server.id, {
          name: 'Notion',
          transport: 'http',
          url: 'https://other.example/mcp',
          auth: 'oauth'
        })
      }
    })
    const result = await ctx.service.login(ctx.server.id)
    expect(result.ok).toBe(false)
    expect(result.message).toContain('配置已变化')
    expect(ctx.service.list().find((item) => item.id === ctx.server.id)?.oauth).toBeNull()
    ctx.db.close()
  })

  it('旧凭据解密失败时返回可读错误而不抛出', async () => {
    const { db, service, server } = oauthSetup()
    await service.login(server.id)
    vi.mocked(safeStorage.decryptString).mockImplementationOnce(() => {
      throw new Error('decrypt failed')
    })
    const result = await service.login(server.id)
    expect(result.ok).toBe(false)
    expect(result.message).toContain('decrypt failed')
    db.close()
  })

  it('测试连接 401 后强制刷新失败时展示刷新失败原因', async () => {
    const { db, service, server } = oauthSetup(() => json({ error: 'invalid_grant' }, 400))
    await service.login(server.id)
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: 'invalid_token' }), {
            status: 401,
            headers: { 'content-type': 'application/json' }
          })
      )
    )
    const tested = await service.test(server.id)
    expect(tested.lastError).toContain('重新登录')
    db.close()
  })

  it('刷新在途时退出登录，不把旧 Token 当成功返回', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const { db, service, server, advance } = oauthSetup(async () => {
      await gate
      return json({ access_token: 'access-2', expires_in: 3600 })
    })
    await service.login(server.id)
    advance(3_600_000)
    const pending = service.runtimeServers()
    service.logout(server.id)
    release()
    expect(await pending).toHaveLength(0)
    db.close()
  })

  it('Codex 运行时不下发刷新失败且无鉴权的 OAuth Server', async () => {
    const { db, service, server, advance } = oauthSetup(() => json({ error: 'invalid_grant' }, 400))
    await service.login(server.id)
    advance(3_600_000)
    const runtime = await service.codexRuntime()
    expect(runtime.servers).toHaveLength(0)
    db.close()
  })
})
