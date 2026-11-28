import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { motionDisabled } from './motion'
import {
  SKIN_STORAGE_KEY,
  THEME_STORAGE_KEY,
  normalizeSkin,
  normalizeTheme,
  otherSkin,
  otherTheme,
  persistSkin,
  persistTheme,
  readStoredSkin,
  readStoredTheme,
  revealTheme,
  skinLabel,
  themeLabel,
  themeRevealClipPath,
  themeRevealRadius
} from './theme'

vi.mock('./motion', () => ({ motionDisabled: vi.fn(() => false) }))

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

function revealRoot() {
  return {
    style: { setProperty: vi.fn(), removeProperty: vi.fn() },
    classList: { add: vi.fn(), remove: vi.fn() }
  }
}

describe('主题圆形揭示', () => {
  beforeEach(() => {
    vi.mocked(motionDisabled).mockReturnValue(false)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('半径覆盖离触发原点最远的视口角', () => {
    expect(themeRevealRadius({ x: 0, y: 60 }, 100, 100)).toBeCloseTo(Math.sqrt(13_600), 10)
  })

  it('生成以像素原点与半径为值的圆形裁切路径', () => {
    expect(themeRevealClipPath({ x: 0, y: 0 }, 300, 400)).toBe('circle(500px at 0px 0px)')
  })

  it('在视图过渡回调中更新主题，并在结束后清理揭示状态', async () => {
    const root = revealRoot()
    const finished = deferred<void>()
    let captureUpdate: (() => void) | undefined
    const startViewTransition = vi.fn((update: () => void) => {
      captureUpdate = update
      return { ready: Promise.resolve(), finished: finished.promise }
    })
    vi.stubGlobal('document', { documentElement: root, startViewTransition })
    vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 })
    const update = vi.fn()

    revealTheme(update, { x: 120, y: 80 })

    expect(startViewTransition).toHaveBeenCalledOnce()
    expect(update).not.toHaveBeenCalled()
    expect(root.classList.add).toHaveBeenCalledWith('theme-revealing')
    expect(root.style.setProperty).toHaveBeenCalledWith('--theme-reveal-x', '120px')
    expect(root.style.setProperty).toHaveBeenCalledWith('--theme-reveal-y', '80px')
    expect(root.style.setProperty).toHaveBeenCalledWith(
      '--theme-reveal-r',
      `${Math.hypot(680, 520)}px`
    )

    captureUpdate?.()
    expect(update).toHaveBeenCalledOnce()

    finished.resolve()
    await finished.promise
    await vi.waitFor(() => {
      expect(root.classList.remove).toHaveBeenCalledWith('theme-revealing')
      expect(root.style.removeProperty).toHaveBeenCalledWith('--theme-reveal-x')
      expect(root.style.removeProperty).toHaveBeenCalledWith('--theme-reveal-y')
      expect(root.style.removeProperty).toHaveBeenCalledWith('--theme-reveal-r')
    })
    expect(update).toHaveBeenCalledOnce()
  })

  it('最新过渡的回调被跳过时，在结束清理前补执行且仅执行一次', async () => {
    const root = revealRoot()
    const finished = deferred<void>()
    let captureUpdate: (() => void) | undefined
    vi.stubGlobal('document', {
      documentElement: root,
      startViewTransition: vi.fn((update: () => void) => {
        captureUpdate = update
        return { ready: Promise.resolve(), finished: finished.promise }
      })
    })
    vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 })
    const update = vi.fn()

    revealTheme(update, { x: 120, y: 80 })
    expect(update).not.toHaveBeenCalled()
    expect(captureUpdate).toBeTypeOf('function')

    finished.resolve()
    await finished.promise

    await vi.waitFor(() => {
      expect(update).toHaveBeenCalledOnce()
      expect(root.classList.remove).toHaveBeenCalledWith('theme-revealing')
    })
    expect(update).toHaveBeenCalledOnce()
  })

  it('未传原点时从视口中心揭示', () => {
    const root = revealRoot()
    const startViewTransition = vi.fn(() => ({
      ready: Promise.resolve(),
      finished: new Promise<void>(() => {})
    }))
    vi.stubGlobal('document', { documentElement: root, startViewTransition })
    vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 })

    revealTheme(() => {})

    expect(root.style.setProperty).toHaveBeenCalledWith('--theme-reveal-x', '400px')
    expect(root.style.setProperty).toHaveBeenCalledWith('--theme-reveal-y', '300px')
    expect(root.style.setProperty).toHaveBeenCalledWith('--theme-reveal-r', '500px')
  })

  it('浏览器不支持视图过渡时直接更新', () => {
    const root = revealRoot()
    vi.stubGlobal('document', { documentElement: root })
    vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 })
    const update = vi.fn()

    revealTheme(update, { x: 10, y: 20 })

    expect(update).toHaveBeenCalledOnce()
    expect(root.classList.add).not.toHaveBeenCalled()
  })

  it('减少动效或 motion-off 时直接更新', () => {
    vi.mocked(motionDisabled).mockReturnValue(true)
    const root = revealRoot()
    const startViewTransition = vi.fn()
    vi.stubGlobal('document', { documentElement: root, startViewTransition })
    vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 })
    const update = vi.fn()

    revealTheme(update, { x: 10, y: 20 })

    expect(update).toHaveBeenCalledOnce()
    expect(startViewTransition).not.toHaveBeenCalled()
    expect(root.classList.add).not.toHaveBeenCalled()
  })

  it('快速连点时旧过渡中断不补执行或清理新过渡', async () => {
    const root = revealRoot()
    const transitions: Array<{
      update: () => void
      ready: ReturnType<typeof deferred<void>>
      finished: ReturnType<typeof deferred<void>>
    }> = []
    vi.stubGlobal('document', {
      documentElement: root,
      startViewTransition: vi.fn((update: () => void) => {
        const transition = {
          update,
          ready: deferred<void>(),
          finished: deferred<void>()
        }
        transitions.push(transition)
        return { ready: transition.ready.promise, finished: transition.finished.promise }
      })
    })
    vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 })
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' })
    const oldUpdate = vi.fn()
    const latestUpdate = vi.fn()

    revealTheme(oldUpdate, { x: 10, y: 20 })
    revealTheme(latestUpdate, { x: 30, y: 40 })
    transitions[0].ready.reject(abort)
    transitions[0].finished.reject(abort)
    await Promise.allSettled([transitions[0].ready.promise, transitions[0].finished.promise])
    await Promise.resolve()

    expect(oldUpdate).not.toHaveBeenCalled()
    expect(latestUpdate).not.toHaveBeenCalled()
    expect(root.classList.remove).not.toHaveBeenCalled()
    expect(root.style.setProperty).toHaveBeenLastCalledWith(
      '--theme-reveal-r',
      '952.102935611481px'
    )
    expect(root.style.setProperty).toHaveBeenCalledWith('--theme-reveal-x', '30px')
    expect(root.style.setProperty).toHaveBeenCalledWith('--theme-reveal-y', '40px')

    transitions[1].update()
    expect(latestUpdate).toHaveBeenCalledOnce()

    transitions[1].finished.resolve()
    await transitions[1].finished.promise
    await vi.waitFor(() => {
      expect(root.classList.remove).toHaveBeenCalledWith('theme-revealing')
    })
    expect(oldUpdate).not.toHaveBeenCalled()
    expect(latestUpdate).toHaveBeenCalledOnce()
  })
})

describe('主题取值', () => {
  it('只把 light 视为浅色，其余回退到暗色', () => {
    expect(normalizeTheme('light')).toBe('light')
    expect(normalizeTheme('dark')).toBe('dark')
    expect(normalizeTheme('auto')).toBe('dark')
    expect(normalizeTheme(null)).toBe('dark')
    expect(normalizeTheme(undefined)).toBe('dark')
  })

  it('在两个主题之间互转', () => {
    expect(otherTheme('dark')).toBe('light')
    expect(otherTheme('light')).toBe('dark')
  })

  it('返回中文模式名', () => {
    expect(themeLabel('light')).toBe('白天')
    expect(themeLabel('dark')).toBe('夜间')
  })
})

describe('本地存储', () => {
  it('读取已保存的主题', () => {
    expect(readStoredTheme({ getItem: () => 'light' })).toBe('light')
    expect(readStoredTheme({ getItem: () => 'dark' })).toBe('dark')
  })

  it('没有存储或取值失败时回退暗色', () => {
    expect(readStoredTheme(undefined)).toBe('dark')
    expect(
      readStoredTheme({
        getItem: () => {
          throw new Error('blocked')
        }
      })
    ).toBe('dark')
  })

  it('持久化主题并容忍写入失败', () => {
    const setItem = vi.fn()
    persistTheme('light', { setItem })
    expect(setItem).toHaveBeenCalledWith(THEME_STORAGE_KEY, 'light')

    expect(() =>
      persistTheme('dark', {
        setItem: () => {
          throw new Error('quota')
        }
      })
    ).not.toThrow()
  })
})

describe('皮肤取值', () => {
  it('只把 classic 视为经典皮肤，其余回退到棱镜', () => {
    expect(normalizeSkin('classic')).toBe('classic')
    expect(normalizeSkin('prism')).toBe('prism')
    expect(normalizeSkin('aurora')).toBe('prism')
    expect(normalizeSkin(null)).toBe('prism')
    expect(normalizeSkin(undefined)).toBe('prism')
  })

  it('在两套皮肤之间互转', () => {
    expect(otherSkin('prism')).toBe('classic')
    expect(otherSkin('classic')).toBe('prism')
  })

  it('返回中文皮肤名', () => {
    expect(skinLabel('prism')).toBe('棱镜')
    expect(skinLabel('classic')).toBe('经典')
  })
})

describe('皮肤本地存储', () => {
  it('读取已保存的皮肤', () => {
    expect(readStoredSkin({ getItem: () => 'classic' })).toBe('classic')
    expect(readStoredSkin({ getItem: () => 'prism' })).toBe('prism')
  })

  it('没有存储或取值失败时回退棱镜', () => {
    expect(readStoredSkin(undefined)).toBe('prism')
    expect(
      readStoredSkin({
        getItem: () => {
          throw new Error('blocked')
        }
      })
    ).toBe('prism')
  })

  it('持久化皮肤并容忍写入失败', () => {
    const setItem = vi.fn()
    persistSkin('classic', { setItem })
    expect(setItem).toHaveBeenCalledWith(SKIN_STORAGE_KEY, 'classic')

    expect(() =>
      persistSkin('prism', {
        setItem: () => {
          throw new Error('quota')
        }
      })
    ).not.toThrow()
  })

  it('皮肤与主题使用不同的存储键', () => {
    expect(SKIN_STORAGE_KEY).not.toBe(THEME_STORAGE_KEY)
  })
})
