import { beforeEach, describe, expect, it, vi } from 'vitest'

interface MockWebContents {
  id: number
  mainFrame: object
  setWindowOpenHandler: ReturnType<typeof vi.fn>
  on: ReturnType<typeof vi.fn>
  once: ReturnType<typeof vi.fn>
  send: ReturnType<typeof vi.fn>
}

const state = vi.hoisted(() => ({ instances: [] as Array<{ webContents: MockWebContents }> }))

vi.mock('electron', () => {
  class BrowserWindow {
    webContents: MockWebContents
    static latest: BrowserWindow
    static getAllWindows() {
      return state.instances
    }
    static fromWebContents() {
      return BrowserWindow.latest
    }
    constructor() {
      this.webContents = {
        id: 1,
        mainFrame: {},
        setWindowOpenHandler: vi.fn(),
        on: vi.fn(),
        once: vi.fn(),
        send: vi.fn()
      }
      state.instances.push(this)
      BrowserWindow.latest = this
    }
    setAlwaysOnTop = vi.fn()
    setBounds = vi.fn()
    on = vi.fn()
    once = vi.fn()
    show = vi.fn()
    focus = vi.fn()
    hide = vi.fn()
    isDestroyed = () => false
    loadURL = vi.fn()
  }
  return {
    BrowserWindow,
    globalShortcut: { register: vi.fn(), unregister: vi.fn() },
    ipcMain: { handle: vi.fn() },
    screen: {
      getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }),
      getCursorScreenPoint: () => ({ x: 0, y: 0 })
    }
  }
})

const { ipcMain } = await import('electron')
const { openCaptureWindow, registerCaptureHandlers } = await import('./capture')
const { IPC_CHANNELS } = await import('../shared/ipc')

function captureCreateHandler() {
  const repository = { create: vi.fn((draft) => draft) }
  registerCaptureHandlers(repository as never)
  return {
    repository,
    handler: vi
      .mocked(ipcMain.handle)
      .mock.calls.find(([channel]) => channel === IPC_CHANNELS.captureCreate)?.[1]
  }
}

describe('捕获窗 IPC 来源', () => {
  beforeEach(() => {
    vi.mocked(ipcMain.handle).mockClear()
  })

  it('非捕获窗与子 frame 不能创建任务', () => {
    openCaptureWindow()
    const capture = state.instances[0]
    const { handler, repository } = captureCreateHandler()
    if (!handler) throw new Error('缺少捕获创建 handler')
    expect(() =>
      handler({ sender: { id: 999 }, senderFrame: capture.webContents.mainFrame } as never, {
        title: 'x'
      })
    ).toThrow(/来源无效/)
    expect(() =>
      handler({ sender: capture.webContents, senderFrame: {} } as never, { title: 'x' })
    ).toThrow(/来源无效/)
    expect(repository.create).not.toHaveBeenCalled()
  })

  it('捕获窗主 frame 可以创建任务并广播刷新', () => {
    openCaptureWindow()
    const capture = state.instances[0]
    const { handler, repository } = captureCreateHandler()
    if (!handler) throw new Error('缺少捕获创建 handler')
    handler({ sender: capture.webContents, senderFrame: capture.webContents.mainFrame } as never, {
      title: 'x'
    })
    expect(repository.create).toHaveBeenCalledWith({ title: 'x' })
    expect(capture.webContents.send).not.toHaveBeenCalled()
  })
})
