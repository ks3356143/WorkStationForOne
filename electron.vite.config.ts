import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

// 版本只认 package.json 一处，界面里不再各写各的
const { version } = JSON.parse(readFileSync(resolve('package.json'), 'utf8')) as { version: string }

const sharedAlias = { '@shared': resolve('src/shared') }

export default defineConfig({
  main: {
    resolve: { alias: sharedAlias },
    // diff 只在主进程用于生成审批预览；便携包不带 node_modules，必须内联。
    plugins: [externalizeDepsPlugin({ exclude: ['diff'] })]
  },
  preload: {
    resolve: { alias: sharedAlias },
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    resolve: { alias: sharedAlias },
    plugins: [react()],
    define: {
      __APP_VERSION__: JSON.stringify(version)
    }
  }
})
