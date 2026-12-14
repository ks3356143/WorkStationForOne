import { describe, expect, it } from 'vitest'
import type { ExternalMcpServerRecord, ExternalMcpUpdateInfo, McpImportResult } from '@shared/ipc'
import {
  mcpImportSummary,
  mcpOAuthBadge,
  mcpRemoveConfirmKey,
  mcpRemoveLabel,
  mcpTestMessage,
  mcpToggleLabel,
  mcpToolPolicyMessage,
  mcpToolTags,
  mcpTrustConfirmKey,
  mcpUpdatesMessage
} from './mcp-messages'

const server = (over: Partial<ExternalMcpServerRecord> = {}): ExternalMcpServerRecord => ({
  id: 'mcp-1',
  auth: 'headers',
  oauth: null,
  key: 'memory',
  name: 'Memory',
  description: '',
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

const importResult = (over: Partial<McpImportResult> = {}): McpImportResult => ({
  added: [],
  skipped: [],
  errors: [],
  ...over
})

const update = (over: Partial<ExternalMcpUpdateInfo> = {}): ExternalMcpUpdateInfo => ({
  id: 'mcp-1',
  name: 'Memory',
  currentVersion: '1.0.0',
  latestVersion: '1.1.0',
  hasUpdate: true,
  ...over
})

describe('mcpImportSummary', () => {
  it('只有新增时只报新增数', () => {
    expect(mcpImportSummary(importResult({ added: [server(), server({ id: 'mcp-2' })] }))).toBe(
      '已导入 2 个'
    )
  })

  it('跳过与错误按顺序用 · 连接，错误带首个名字与原因', () => {
    expect(
      mcpImportSummary(
        importResult({
          added: [server()],
          skipped: ['Memory'],
          errors: [{ name: 'bad', message: '缺少 command' }]
        })
      )
    ).toBe('已导入 1 个 · 跳过 1 个重名 · 1 个错误（bad: 缺少 command）')
  })

  it('零新增也照报，不省略', () => {
    expect(mcpImportSummary(importResult())).toBe('已导入 0 个')
  })
})

describe('mcpToolPolicyMessage', () => {
  it('三种权限各自的措辞', () => {
    expect(mcpToolPolicyMessage('read_note', 'allow')).toBe('read_note：自动批准')
    expect(mcpToolPolicyMessage('read_note', 'ask')).toBe('read_note：每次询问')
    expect(mcpToolPolicyMessage('read_note', 'deny')).toBe('read_note：禁止')
  })
})

describe('mcpTestMessage', () => {
  it('有 lastError 报失败并带原因', () => {
    expect(mcpTestMessage(server({ lastError: '连接超时' }))).toBe('Memory 测试失败：连接超时')
  })

  it('正常时报工具数', () => {
    expect(mcpTestMessage(server({ toolNames: ['a', 'b'] }))).toBe('Memory 连接正常 · 2 个工具')
  })
})

describe('mcpUpdatesMessage', () => {
  it('只数 hasUpdate 的项', () => {
    expect(mcpUpdatesMessage([update(), update({ id: 'mcp-2', hasUpdate: false })])).toBe(
      '1 个 MCP 有更新'
    )
  })

  it('没有可更新时给固定文案', () => {
    expect(mcpUpdatesMessage([update({ hasUpdate: false })])).toBe('内置 MCP 都是最新版本')
    expect(mcpUpdatesMessage([])).toBe('内置 MCP 都是最新版本')
  })
})

describe('mcpOAuthBadge', () => {
  const oauth = (state: 'connected' | 'expired' | 'error', lastError = '') => ({
    state,
    issuer: 'https://mcp.example.com',
    scopes: 'default',
    expiresAt: null,
    lastError
  })

  it('已连接用成功色，过期与错误用警告色', () => {
    expect(mcpOAuthBadge(server({ auth: 'oauth', oauth: oauth('connected') }))).toEqual({
      label: 'OAuth · 已连接',
      className: 'oauth-ok',
      title: ''
    })
    expect(mcpOAuthBadge(server({ auth: 'oauth', oauth: oauth('expired') })).label).toBe(
      'OAuth · 已过期'
    )
    expect(mcpOAuthBadge(server({ auth: 'oauth', oauth: oauth('error', '刷新失败') }))).toEqual({
      label: 'OAuth · 需重新登录',
      className: 'warn',
      title: '刷新失败'
    })
  })

  it('未登录（oauth 为 null）无颜色类', () => {
    expect(mcpOAuthBadge(server({ auth: 'oauth', oauth: null }))).toEqual({
      label: 'OAuth · 未登录',
      className: '',
      title: ''
    })
  })
})

describe('两段确认', () => {
  it('信任确认键与移除确认键格式固定', () => {
    expect(mcpTrustConfirmKey('mcp-1')).toBe('trust:mcp:mcp-1')
    expect(mcpRemoveConfirmKey('mcp-1')).toBe('mcp:mcp-1')
  })

  it('启用按钮三态：已启用 / 确认信任并启用 / 启用', () => {
    expect(mcpToggleLabel(server({ enabled: true }), '')).toBe('已启用')
    expect(mcpToggleLabel(server(), mcpTrustConfirmKey('mcp-1'))).toBe('确认信任并启用')
    expect(mcpToggleLabel(server(), '')).toBe('启用')
    expect(mcpToggleLabel(server(), mcpTrustConfirmKey('other'))).toBe('启用')
  })

  it('移除按钮只在确认键命中时变确认移除', () => {
    expect(mcpRemoveLabel(server(), mcpRemoveConfirmKey('mcp-1'))).toBe('确认移除')
    expect(mcpRemoveLabel(server(), '')).toBe('移除')
  })
})

describe('mcpToolTags', () => {
  it('最多列 5 个，其余折成溢出数', () => {
    const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
    expect(mcpToolTags(server({ toolNames: names }))).toEqual({
      visible: ['a', 'b', 'c', 'd', 'e'],
      overflow: 2
    })
  })

  it('不足 5 个时溢出为 0', () => {
    expect(mcpToolTags(server({ toolNames: ['a'] }))).toEqual({ visible: ['a'], overflow: 0 })
    expect(mcpToolTags(server())).toEqual({ visible: [], overflow: 0 })
  })
})
