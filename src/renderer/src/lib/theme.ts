import { flushSync } from 'react-dom'
import type { Skin, Theme } from '../../../shared/ipc'
import { motionDisabled } from './motion'

// 与 src/renderer/public/theme-init.js 中的键保持一致：该脚本在样式表加载前同步读取。
export const THEME_STORAGE_KEY = 'workstation.theme'
export const SKIN_STORAGE_KEY = 'workstation.skin'

export function normalizeTheme(value: unknown): Theme {
  return value === 'light' ? 'light' : 'dark'
}

export function otherTheme(theme: Theme): Theme {
  return theme === 'dark' ? 'light' : 'dark'
}

export function themeLabel(theme: Theme): string {
  return theme === 'light' ? '白天' : '夜间'
}

export interface ThemeRevealOrigin {
  x: number
  y: number
}

export function themeRevealRadius(
  origin: ThemeRevealOrigin,
  width: number,
  height: number
): number {
  return Math.max(
    Math.hypot(origin.x, origin.y),
    Math.hypot(width - origin.x, origin.y),
    Math.hypot(origin.x, height - origin.y),
    Math.hypot(width - origin.x, height - origin.y)
  )
}

export function themeRevealClipPath(
  origin: ThemeRevealOrigin,
  width: number,
  height: number
): string {
  return `circle(${themeRevealRadius(origin, width, height)}px at ${origin.x}px ${origin.y}px)`
}

let themeRevealSequence = 0

export function revealTheme(update: () => void, origin?: ThemeRevealOrigin): void {
  if (
    typeof document === 'undefined' ||
    typeof window === 'undefined' ||
    motionDisabled() ||
    typeof document.startViewTransition !== 'function'
  ) {
    update()
    return
  }

  const width = window.innerWidth
  const height = window.innerHeight
  const revealOrigin = origin ?? { x: width / 2, y: height / 2 }
  const radius = themeRevealRadius(revealOrigin, width, height)
  const root = document.documentElement
  root.style.setProperty('--theme-reveal-x', `${revealOrigin.x}px`)
  root.style.setProperty('--theme-reveal-y', `${revealOrigin.y}px`)
  root.style.setProperty('--theme-reveal-r', `${radius}px`)
  root.classList.add('theme-revealing')

  const sequence = ++themeRevealSequence
  let executed = false
  const runUpdate = () => {
    if (executed) return
    executed = true
    flushSync(update)
  }
  const transition = document.startViewTransition(runUpdate)
  // 新过渡会打断旧过渡；旧过渡的 AbortError 不能清掉新过渡的 class 与变量。
  void transition.ready.catch(() => {})
  void transition.finished
    .catch(() => {})
    .finally(() => {
      if (sequence !== themeRevealSequence) return
      // 被新过渡打断时浏览器可能跳过 callback；当前序列仍需在清理前落地。
      if (!executed) runUpdate()
      root.classList.remove('theme-revealing')
      root.style.removeProperty('--theme-reveal-x')
      root.style.removeProperty('--theme-reveal-y')
      root.style.removeProperty('--theme-reveal-r')
    })
}

export function readStoredTheme(storage?: Pick<Storage, 'getItem'>): Theme {
  if (!storage) return 'dark'
  try {
    return normalizeTheme(storage.getItem(THEME_STORAGE_KEY))
  } catch {
    return 'dark'
  }
}

export function browserStorage(): Storage | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.theme = theme
}

export function syncWindowTheme(theme: Theme): void {
  if (typeof window === 'undefined') return
  void window.ws?.app.setTheme(theme).catch((error) => {
    console.error('[theme] 窗口外观同步失败', error)
  })
}

export function persistTheme(theme: Theme, storage?: Pick<Storage, 'setItem'>): void {
  if (storage) {
    try {
      storage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // 存储不可用时仍应用主题，只是不跨启动保留。
    }
  }
  applyTheme(theme)
  syncWindowTheme(theme)
}

export function normalizeSkin(value: unknown): Skin {
  return value === 'classic' ? 'classic' : 'prism'
}

export function otherSkin(skin: Skin): Skin {
  return skin === 'prism' ? 'classic' : 'prism'
}

export function skinLabel(skin: Skin): string {
  return skin === 'classic' ? '经典' : '棱镜'
}

export function readStoredSkin(storage?: Pick<Storage, 'getItem'>): Skin {
  if (!storage) return 'prism'
  try {
    return normalizeSkin(storage.getItem(SKIN_STORAGE_KEY))
  } catch {
    return 'prism'
  }
}

export function applySkin(skin: Skin): void {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.skin = skin
}

// 皮肤不改变窗口背景与标题栏（两套皮肤的 --bg0 相同），因此不必经过 main 进程。
export function persistSkin(skin: Skin, storage?: Pick<Storage, 'setItem'>): void {
  if (storage) {
    try {
      storage.setItem(SKIN_STORAGE_KEY, skin)
    } catch {
      // 存储不可用时仍应用皮肤，只是不跨启动保留。
    }
  }
  applySkin(skin)
}
