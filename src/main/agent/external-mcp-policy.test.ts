import { describe, expect, it } from 'vitest'
import { externalMcpPlanDecision } from './external-mcp-policy'

describe('external MCP plan policy', () => {
  it('计划模式的外部 MCP allow 不能绕过只读限制', () => {
    expect(externalMcpPlanDecision(true, undefined, 'allow')).toBe('deny')
    expect(externalMcpPlanDecision(true, false, 'allow')).toBe('deny')
    expect(externalMcpPlanDecision(true, 'true', 'allow')).toBe('deny')
    expect(externalMcpPlanDecision(true, true, 'deny')).toBe('deny')
    expect(externalMcpPlanDecision(true, true, 'ask')).toBe('deny')
    expect(externalMcpPlanDecision(true, true, undefined)).toBe('deny')
    expect(externalMcpPlanDecision(true, true, 'allow')).toBe('allow')
  })

  it('非计划模式保持原有策略', () => {
    expect(externalMcpPlanDecision(false, undefined, 'allow')).toBe('allow')
    expect(externalMcpPlanDecision(false, undefined, 'deny')).toBe('deny')
    expect(externalMcpPlanDecision(false, undefined, 'ask')).toBe('ask')
    expect(externalMcpPlanDecision(false, undefined, undefined)).toBe('ask')
  })
})
