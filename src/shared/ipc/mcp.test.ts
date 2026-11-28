import { describe, expect, it } from 'vitest'
import { MCP_PERMISSION_TIMEOUT_MS } from './mcp'

describe('MCP permission timeout', () => {
  it('主进程与渲染层共享 60 秒默认值', () => {
    expect(MCP_PERMISSION_TIMEOUT_MS).toBe(60000)
  })
})
