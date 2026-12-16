import { describe, expect, it } from 'vitest'
import { assertSecureOAuthEndpoint } from './endpoint'

describe('assertSecureOAuthEndpoint', () => {
  it.each([
    'http://auth.example.com/register',
    'file:///tmp/token',
    'https://user:pass@auth.example.com/token',
    'not-a-url'
  ])('拒绝不安全端点 %s', (value) => {
    expect(() => assertSecureOAuthEndpoint(value)).toThrow(/端点/)
  })

  it('允许 HTTPS 与回环 HTTP', () => {
    expect(assertSecureOAuthEndpoint('https://auth.example.com/token')).toBe(
      'https://auth.example.com/token'
    )
    expect(assertSecureOAuthEndpoint('http://127.0.0.1:43110/token')).toBe(
      'http://127.0.0.1:43110/token'
    )
  })

  it('关掉 allowLoopback 后拒绝回环 HTTP，但 HTTPS 仍放行', () => {
    expect(() =>
      assertSecureOAuthEndpoint('http://127.0.0.1:43110/token', { allowLoopback: false })
    ).toThrow(/端点/)
    expect(
      assertSecureOAuthEndpoint('https://127.0.0.1:43110/token', { allowLoopback: false })
    ).toBe('https://127.0.0.1:43110/token')
  })
})
