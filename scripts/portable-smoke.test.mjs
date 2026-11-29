import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { smokePortablePackage, withTimeout } from './portable-smoke.mjs'

describe('portable smoke', () => {
  it('fails before spawn when the packaged executable is missing', async () => {
    await expect(
      smokePortablePackage({
        exe: join(tmpdir(), 'ws-missing-portable.exe'),
        cwd: process.cwd(),
        env: {}
      })
    ).rejects.toThrow('portable executable not found')
  })

  it('bounds operations that never settle', async () => {
    await expect(withTimeout(() => new Promise(() => {}), 10, 'stuck CDP call')).rejects.toThrow(
      'timeout: stuck CDP call (10ms)'
    )
  })

  it('returns successful operation results before the deadline', async () => {
    await expect(withTimeout(async () => 'ok', 100, 'fast CDP call')).resolves.toBe('ok')
  })
})
