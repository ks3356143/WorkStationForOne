import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import summarizeChecks from './smoke-summary.cjs'

const require = createRequire(import.meta.url)

// 契约针对真正注入渲染层的拼接体；片段顺序取自 smoke.cjs 的装配列表，避免与它漂移。
const smokeSource = readFileSync(new URL('../smoke.cjs', import.meta.url), 'utf8')
const injected = [...smokeSource.matchAll(/require\('\.\/smoke\/([\w-]+\.cjs)'\)/g)]
  .map((match) => require(`../smoke/${match[1]}`))
  .join('\n')

const navBlock = () =>
  injected.slice(injected.indexOf('const navTo = async'), injected.indexOf('const taskRow ='))

describe('smoke summary', () => {
  it('separates skipped checks from passed and failed', () => {
    expect(
      summarizeChecks([
        { name: 'a', ok: true },
        { name: 'b', ok: null, skipped: true },
        { name: 'c', ok: false }
      ])
    ).toEqual({ total: 3, passed: 1, failed: 1, skipped: 1 })
  })

  it('keeps navigation helpers free of fixed sleeps', () => {
    expect(navBlock()).not.toContain('await sleep(')
  })

  it('waits for the lazy Agent workspace panels before proceeding', () => {
    const block = navBlock()
    expect(block).toContain("label === 'Agent'")
    expect(block).toContain('.w1-rail')
    expect(block).toContain('.w1-dock')
  })

  it('waits for lazy Markdown before asserting rendered content', () => {
    const start = injected.indexOf("const streamedText = all('.w1-amsg')")
    const block = injected.slice(start, injected.indexOf('const toolCard', start))
    expect(block.indexOf('await waitFor(')).toBeGreaterThan(-1)
    expect(block.indexOf('await waitFor(')).toBeLessThan(block.indexOf('const markdownStrong'))
  })
})
