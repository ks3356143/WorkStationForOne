import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import summarizeChecks from './smoke-summary.cjs'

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
    const source = readFileSync(new URL('../smoke.cjs', import.meta.url), 'utf8')
    const block = source.slice(source.indexOf('const navTo'), source.indexOf('const taskRow'))
    expect(block).not.toContain('await sleep(')
  })

  it('waits for the lazy Agent workspace panels before proceeding', () => {
    const source = readFileSync(new URL('../smoke.cjs', import.meta.url), 'utf8')
    const block = source.slice(source.indexOf('const navTo'), source.indexOf('const taskRow'))
    expect(block).toContain("label === 'Agent'")
    expect(block).toContain('.w1-rail')
    expect(block).toContain('.w1-dock')
  })

  it('waits for lazy Markdown before asserting rendered content', () => {
    const source = readFileSync(new URL('../smoke.cjs', import.meta.url), 'utf8')
    const start = source.indexOf("const streamedText = all('.w1-amsg')")
    const block = source.slice(start, source.indexOf('const toolCard', start))
    expect(block.indexOf('await waitFor(')).toBeGreaterThan(-1)
    expect(block.indexOf('await waitFor(')).toBeLessThan(block.indexOf('const markdownStrong'))
  })
})
