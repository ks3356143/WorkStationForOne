import { describe, expect, it } from 'vitest'
import { isAllowedRendererNavigation, isCaptureSender } from './navigation'

describe('renderer navigation', () => {
  it('只允许应用文件地址或开发服务器 origin', () => {
    const file = 'file:///app/index.html'
    expect(isAllowedRendererNavigation('https://evil.test', '', file)).toBe(false)
    expect(isAllowedRendererNavigation(`${file}#capture`, '', file)).toBe(true)
    expect(
      isAllowedRendererNavigation('http://localhost:5173/#capture', 'http://localhost:5173', file)
    ).toBe(true)
    expect(isAllowedRendererNavigation('https://evil.test', 'http://localhost:5173', file)).toBe(
      false
    )
  })

  it('捕获窗只接受主窗口自身的主 frame', () => {
    const mainFrame = { id: 1 }
    const childFrame = { id: 2 }
    const win = { webContents: { id: 1, mainFrame } }
    expect(isCaptureSender({ sender: { id: 1 }, senderFrame: mainFrame }, win as never)).toBe(true)
    expect(isCaptureSender({ sender: { id: 1 }, senderFrame: childFrame }, win as never)).toBe(
      false
    )
    expect(isCaptureSender({ sender: { id: 9 }, senderFrame: mainFrame }, win as never)).toBe(false)
    expect(isCaptureSender({ sender: { id: 1 }, senderFrame: null }, win as never)).toBe(false)
  })
})
