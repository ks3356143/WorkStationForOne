import { resolve } from 'node:path'
import { runElectron } from './lib/electron.mjs'

// 审计窗口同样透明 + 非激活；Chromium 判定遮挡会暂停 rAF，滚动帧就测不到（frames=0）。
// 与冒烟、runtime-verify 用同一组开关。
runElectron([
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  resolve('scripts/perf-audit.cjs')
])
