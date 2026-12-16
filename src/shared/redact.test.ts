import { describe, expect, it } from 'vitest'
import { redactSensitiveText } from './redact'

describe('redactSensitiveText', () => {
  it('抹掉 Token、client secret、授权码与 Bearer', () => {
    const text = redactSensitiveText(
      'access_token=secret123 client_secret=abc456 code=auth789 Bearer abcdefgh123456'
    )
    expect(text).not.toMatch(/secret123|abc456|auth789|abcdefgh123456/)
    expect(text).toContain('[已隐藏]')
  })

  it('抹掉带引号的 JSON 凭据字段', () => {
    const text = redactSensitiveText(
      '{"access_token":"secret123","client_secret":"abc456","authorization_code":"auth789"}'
    )
    expect(text).not.toMatch(/secret123|abc456|auth789/)
    expect(text).toContain('[已隐藏]')
  })

  it('抹掉完整 RFC bearer 字符集，不泄露 + / ~ = 后缀', () => {
    const text = redactSensitiveText('Authorization: Bearer abcdefgh+suffix/segment~value==')
    expect(text).toBe('Authorization: Bearer [已隐藏]')
    expect(text).not.toMatch(/suffix|segment|value|==/)
  })

  it('限制长度并保留普通错误文本', () => {
    expect(redactSensitiveText('x'.repeat(1000)).length).toBeLessThanOrEqual(600)
    expect(redactSensitiveText('network timeout')).toBe('network timeout')
  })

  it('抹掉 URL 里的账号密码段', () => {
    const text = redactSensitiveText(
      'fatal: could not read from https://user:secret123@github.com/a/b.git'
    )
    expect(text).not.toContain('secret123')
    expect(text).toContain('https://[已隐藏]@github.com/a/b.git')
  })
})
