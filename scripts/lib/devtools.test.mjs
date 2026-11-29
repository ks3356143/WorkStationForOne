import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { listPageTargets, readDevToolsActivePort } from './devtools.mjs'

describe('DevTools discovery', () => {
  it('reads the ephemeral port from DevToolsActivePort', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ws-devtools-'))
    try {
      writeFileSync(join(dir, 'DevToolsActivePort'), '54321\n/devtools/browser/test\n')
      await expect(readDevToolsActivePort(dir, { timeoutMs: 500, intervalMs: 10 })).resolves.toBe(
        54321
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('rejects malformed or missing port files', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ws-devtools-'))
    try {
      writeFileSync(join(dir, 'DevToolsActivePort'), 'not-a-port\n')
      await expect(readDevToolsActivePort(dir, { timeoutMs: 80, intervalMs: 10 })).rejects.toThrow(
        'DevToolsActivePort'
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('returns only page targets with websocket URLs', async () => {
    const fetchImpl = async () => ({
      ok: true,
      json: async () => [
        { type: 'page', webSocketDebuggerUrl: 'ws://page' },
        { type: 'page', webSocketDebuggerUrl: 'https://page' },
        { type: 'service_worker' },
        { type: 'page' }
      ]
    })
    await expect(listPageTargets(1234, fetchImpl)).resolves.toEqual([
      { type: 'page', webSocketDebuggerUrl: 'ws://page' }
    ])
  })

  it('rejects invalid ports', async () => {
    await expect(listPageTargets(0)).rejects.toThrow('port')
  })

  it('aborts a hung endpoint within the bounded timeout', async () => {
    const fetchImpl = (_url, options) =>
      new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason), {
          once: true
        })
      })
    await expect(listPageTargets(1234, fetchImpl, { timeoutMs: 20 })).rejects.toThrow()
  })
})
