import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const scriptDir = mkdtempSync(join(tmpdir(), 'wsfo-env-probe-'))
const script = join(scriptDir, 'fake-cli.js')
writeFileSync(script, "console.log(process.env.ELECTRON_RUN_AS_NODE === '1' ? '1.2.3' : '0.0.0')\n")

vi.mock('../agent/cli', () => ({
  resolveCommand: (command: string) =>
    command === 'fake-via-node'
      ? { bin: process.execPath, prefixArgs: [script], viaNode: true }
      : null
}))

const { probeCli } = await import('./environment')

afterEach(() => {
  rmSync(scriptDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
})

describe('probeCli', () => {
  it('viaNode 的 CLI 探测时注入 ELECTRON_RUN_AS_NODE', async () => {
    const probed = await probeCli('fake-via-node')
    expect(probed.version).toBe('1.2.3')
    expect(probed.available).toBe(true)
  })
})
