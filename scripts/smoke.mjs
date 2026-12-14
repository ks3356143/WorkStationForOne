import { resolve } from 'node:path'
import { runElectron } from './lib/electron.mjs'

// 冒烟窗口是透明 + 非激活 + 不进任务栏，Chromium 会间歇性判定它被遮挡并暂停 rAF：
// Motion 退场动画跑不完（面板残留在 DOM 里），rAF 驱动的指针效果也不写入。与 runtime-verify 用同一组开关。
runElectron([
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  resolve('scripts/smoke.cjs')
])
