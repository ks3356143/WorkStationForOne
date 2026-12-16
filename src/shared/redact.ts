const SECRET_FIELD =
  /["']?\b(?:access_token|refresh_token|client_secret|authorization_code|api[_-]?key|token|code)\b["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^"'\s,;]+)/gi

export function redactSensitiveText(value: string, maxLength = 600): string {
  return value
    .replace(SECRET_FIELD, '[已隐藏]')
    .replace(/\b(?:ctx7sk|sk)-[A-Za-z0-9_-]{8,}/g, '[已隐藏]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]{8,}=*/gi, 'Bearer [已隐藏]')
    .replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^/\s?#@]+)@/g, '$1[已隐藏]@')
    .trim()
    .slice(0, Math.max(0, maxLength))
}
