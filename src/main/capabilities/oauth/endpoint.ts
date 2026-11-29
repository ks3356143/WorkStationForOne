const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

export function assertSecureOAuthEndpoint(value: string): string {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('OAuth 端点无效')
  }
  const secure =
    url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname))
  if (!secure || url.username || url.password || url.hash) {
    throw new Error('OAuth 端点必须使用 HTTPS 或回环 HTTP，且不能包含凭据')
  }
  return url.toString()
}
