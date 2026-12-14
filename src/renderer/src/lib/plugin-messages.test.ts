import { describe, expect, it } from 'vitest'
import {
  componentLabel,
  pluginRemoveConfirmKey,
  pluginRemoveLabel,
  pluginSourceInput,
  skillRemoveConfirmKey,
  skillRemoveLabel
} from './plugin-messages'

describe('两段确认', () => {
  it('skill 与 plugin 的确认键前缀不同', () => {
    expect(skillRemoveConfirmKey('s1')).toBe('skill:s1')
    expect(pluginRemoveConfirmKey('p1')).toBe('plug:p1')
  })

  it('skill 移除按钮只在命中时变确认移除', () => {
    expect(skillRemoveLabel('s1', skillRemoveConfirmKey('s1'))).toBe('确认移除')
    expect(skillRemoveLabel('s1', '')).toBe('移除')
    expect(skillRemoveLabel('s1', skillRemoveConfirmKey('other'))).toBe('移除')
  })

  it('plugin 卸载按钮只在命中时变确认卸载', () => {
    expect(pluginRemoveLabel('p1', pluginRemoveConfirmKey('p1'))).toBe('确认卸载')
    expect(pluginRemoveLabel('p1', '')).toBe('卸载')
  })

  it('skill 的确认键不会误触发 plugin 的确认态', () => {
    expect(pluginRemoveLabel('p1', skillRemoveConfirmKey('p1'))).toBe('卸载')
  })
})

describe('pluginSourceInput', () => {
  it('名称与地址都 trim，分支也 trim', () => {
    expect(pluginSourceInput({ name: ' community ', url: ' owner/repo ', ref: ' main ' })).toEqual({
      name: 'community',
      url: 'owner/repo',
      ref: 'main'
    })
  })

  it('名称或地址为空（含纯空白）时返回 null', () => {
    expect(pluginSourceInput({ name: '', url: 'owner/repo', ref: '' })).toBeNull()
    expect(pluginSourceInput({ name: '  ', url: 'owner/repo', ref: '' })).toBeNull()
    expect(pluginSourceInput({ name: 'community', url: '   ', ref: '' })).toBeNull()
  })

  it('分支可以留空', () => {
    expect(pluginSourceInput({ name: 'c', url: 'u', ref: '' })).toEqual({
      name: 'c',
      url: 'u',
      ref: ''
    })
  })
})

describe('componentLabel', () => {
  it('已知组件用中文标签', () => {
    expect(componentLabel('skills')).toBe('技能')
    expect(componentLabel('commands')).toBe('命令')
    expect(componentLabel('agents')).toBe('子代理')
    expect(componentLabel('hooks')).toBe('hooks')
    expect(componentLabel('mcp')).toBe('MCP')
  })

  it('未知组件原样返回', () => {
    expect(componentLabel('future-kind')).toBe('future-kind')
  })
})
