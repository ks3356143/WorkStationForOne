const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname)
}

export function isLoopbackUrl(value: string): boolean {
  try {
    return isLoopbackHost(new URL(value).hostname)
  } catch {
    return false
  }
}

export function assertSecureOAuthEndpoint(
  value: string,
  options: { allowLoopback?: boolean } = {}
): string {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('OAuth 端点无效')
  }
  const allowLoopback = options.allowLoopback ?? true
  const secure =
    url.protocol === 'https:' ||
    (allowLoopback && url.protocol === 'http:' && isLoopbackHost(url.hostname))
  if (!secure || url.username || url.password || url.hash) {
    throw new Error('OAuth 端点必须使用 HTTPS 或回环 HTTP，且不能包含凭据')
  }
  return url.toString()
}
