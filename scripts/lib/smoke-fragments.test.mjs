import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const rootDir = join(import.meta.dirname, '..', '..')
const smokeDir = join(rootDir, 'scripts', 'smoke')
const mainSource = readFileSync(join(rootDir, 'scripts', 'smoke.cjs'), 'utf8')

// 主批次（01–17）按顺序 join('\n') 一次注入，共享同一函数作用域；post-* 各自独立注入。
// post-12 的 steps 依次代入 post-11 的 (body) => 包装函数，对应主文件的 runPage(code)。
const POST_ORDER = [
  'post-01-long-thread-seed.cjs',
  'post-02-long-thread.cjs',
  'post-03-provider-routing.cjs',
  'post-04-team-orchestration.cjs',
  'post-05-experts-market.cjs',
  'post-06-prompts.cjs',
  'post-07-daily-note.cjs',
  'post-08-flair-focus.cjs',
  'post-09-accent-timeline-csv.cjs',
  'post-10-comfort.cjs',
  'post-10-study-tutor.cjs',
  'post-11-panel-error.cjs',
  'post-12-panel-error-steps.cjs',
  'post-13-capture-inbox-count.cjs',
  'post-14-capture-goto-tasks.cjs',
  'post-15-capture-type-task.cjs'
]

const SAMPLE_ARGS = {
  'post-02-long-thread.cjs': ["console.log('SMOKE_THREAD_SHOT'); await sleep(5000)"],
  'post-03-provider-routing.cjs': [JSON.stringify('D:/tmp/ws')],
  'post-04-team-orchestration.cjs': [JSON.stringify('D:/tmp/ws')],
  'post-05-experts-market.cjs': [JSON.stringify('D:/tmp/experts')],
  'post-10-study-tutor.cjs': [JSON.stringify('http://127.0.0.1:12345')]
}

function renderPost(name, body) {
  const exported = require(join(smokeDir, name))
  if (typeof exported === 'string') return exported
  return exported(body)
}

function postScripts() {
  const scripts = []
  for (const name of POST_ORDER) {
    const exported = require(join(smokeDir, name))
    if (Array.isArray(exported)) {
      const wrap = require(join(smokeDir, 'post-11-panel-error.cjs'))
      for (const step of exported) scripts.push(wrap(step))
      continue
    }
    if (name === 'post-11-panel-error.cjs') continue
    scripts.push(renderPost(name, SAMPLE_ARGS[name]?.[0]))
  }
  return scripts
}

function checkNames(source) {
  const re = /\bcheck\(\s*'([^']+)'|\{\s*name:\s*'([^']+)'/g
  return [...source.matchAll(re)].map((match) => match[1] || match[2])
}

describe('冒烟片段拆分契约', () => {
  it('smoke.cjs 不再内联渲染层 IIFE 脚本模板', () => {
    expect(mainSource).not.toMatch(/executeJavaScript\(\s*`\s*\(\s*\(/)
  })

  it('主批次片段为纯字符串导出，不含反引号与插值', () => {
    const mainFiles = readdirSync(smokeDir)
      .filter((name) => /^\d{2}-.+\.cjs$/.test(name))
      .sort()
    expect(mainFiles).toHaveLength(17)
    for (const name of mainFiles) {
      const value = require(join(smokeDir, name))
      expect(typeof value, name).toBe('string')
      expect(value.includes('`'), name).toBe(false)
      expect(value.includes('${'), name).toBe(false)
    }
  })

  it('smoke.cjs 按固定顺序引用全部后置片段，与清单一致', () => {
    const required = [...mainSource.matchAll(/require\('\.\/smoke\/([^']+)'\)/g)].map(
      (match) => match[1]
    )
    const postRequired = required.filter((name) => name.startsWith('post-'))
    expect(new Set(postRequired).size).toBe(POST_ORDER.length)
    expect([...new Set(postRequired)]).toEqual(POST_ORDER)
  })

  it('所有完整注入脚本语法有效、无未插值占位或 undefined', () => {
    const mainFiles = readdirSync(smokeDir)
      .filter((name) => /^\d{2}-.+\.cjs$/.test(name))
      .sort()
    const mainScript = mainFiles.map((name) => require(join(smokeDir, name))).join('\n')
    const scripts = [mainScript, ...postScripts()]
    expect(scripts).toHaveLength(1 + 10 + 8 + 3 + 1)
    for (const script of scripts) {
      expect(() => new vm.Script(script)).not.toThrow()
    }
    for (const [name, args] of Object.entries(SAMPLE_ARGS)) {
      const rendered = renderPost(name, args[0])
      expect(rendered).toContain(args[0])
      expect(rendered).not.toContain('undefined')
    }
  })

  it('断言字面量名称与顺序与快照一致', () => {
    const mainFiles = readdirSync(smokeDir)
      .filter((name) => /^\d{2}-.+\.cjs$/.test(name))
      .sort()
    const mainScript = mainFiles.map((name) => require(join(smokeDir, name))).join('\n')
    const actual = [...checkNames(mainScript), ...postScripts().flatMap(checkNames)]
    const expected = JSON.parse(
      readFileSync(join(import.meta.dirname, 'smoke-check-names.json'), 'utf8')
    )
    expect(actual).toEqual(expected)
  })
})
