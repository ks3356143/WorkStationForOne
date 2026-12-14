import { describe, expect, it } from 'vitest'
import type { ExternalMcpServerRecord } from '@shared/ipc'
import {
  EMPTY_MCP_FORM,
  mcpFormFromServer,
  mcpFormShowsHeaders,
  mcpSaveInput,
  type McpFormState
} from './mcp-form'

const server = (over: Partial<ExternalMcpServerRecord> = {}): ExternalMcpServerRecord => ({
  id: 'mcp-1',
  auth: 'headers',
  oauth: null,
  key: 'memory',
  name: 'Memory',
  description: '记忆服务',
  transport: 'stdio',
  command: 'npx',
  args: ['-y', 'pkg'],
  url: '',
  envKeys: [],
  headerKeys: [],
  targets: 'both',
  source: 'catalog',
  catalogId: 'memory',
  version: '',
  enabled: false,
  trusted: false,
  toolNames: [],
  tools: [],
  lastTestAt: null,
  lastError: '',
  createdAt: 0,
  updatedAt: 0,
  ...over
})

const form = (over: Partial<McpFormState> = {}): McpFormState => ({ ...EMPTY_MCP_FORM, ...over })

describe('mcpFormFromServer', () => {
  it('args 按行拼回，env / header 只回填 key 不回填值', () => {
    const next = mcpFormFromServer(
      server({ args: ['-y', 'pkg'], envKeys: ['TOKEN'], headerKeys: ['X-Key'] })
    )
    expect(next.args).toBe('-y\npkg')
    expect(next.env).toBe('TOKEN=')
    expect(next.headers).toBe('X-Key=')
    expect(next.id).toBe('mcp-1')
  })
})

describe('mcpSaveInput', () => {
  it('stdio：args 按行拆分并 trim 去空，带 command 不带 url', () => {
    const input = mcpSaveInput(
      form({ transport: 'stdio', command: 'npx', args: ' -y \n\n pkg \r\n' })
    )
    expect(input.args).toEqual(['-y', 'pkg'])
    expect(input.command).toBe('npx')
    expect('url' in input).toBe(false)
  })

  it('stdio：即使表单里留着 oauth 也归一为 headers', () => {
    expect(mcpSaveInput(form({ transport: 'stdio', auth: 'oauth' })).auth).toBe('headers')
  })

  it('http + headers：带 url 不带 command/args，auth 保留', () => {
    const input = mcpSaveInput(
      form({
        transport: 'http',
        auth: 'headers',
        url: 'https://example.com/mcp',
        headers: 'X-Key=abc'
      })
    )
    expect(input.url).toBe('https://example.com/mcp')
    expect(input.auth).toBe('headers')
    expect(input.headers).toEqual({ 'X-Key': 'abc' })
    expect('command' in input).toBe(false)
    expect('args' in input).toBe(false)
  })

  it('http + oauth：整个 headers 字段省略，不是空对象', () => {
    const input = mcpSaveInput(form({ transport: 'http', auth: 'oauth', headers: 'X-Key=abc' }))
    expect(input.auth).toBe('oauth')
    expect('headers' in input).toBe(false)
  })

  it('env 走 KEY=VALUE 解析，targets 与 description 原样带上', () => {
    const input = mcpSaveInput(
      form({ name: 'Memory', description: '记忆', targets: 'claude', env: 'TOKEN=abc=def\n# 注释' })
    )
    expect(input.env).toEqual({ TOKEN: 'abc=def' })
    expect(input.targets).toBe('claude')
    expect(input.description).toBe('记忆')
    expect(input.name).toBe('Memory')
  })
})

describe('mcpFormShowsHeaders', () => {
  it('stdio 恒显示；http 只在 headers 认证时显示', () => {
    expect(mcpFormShowsHeaders(form({ transport: 'stdio', auth: 'oauth' }))).toBe(true)
    expect(mcpFormShowsHeaders(form({ transport: 'http', auth: 'headers' }))).toBe(true)
    expect(mcpFormShowsHeaders(form({ transport: 'http', auth: 'oauth' }))).toBe(false)
  })
})
