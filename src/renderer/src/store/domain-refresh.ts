export type RefreshableDomain = 'tasks' | 'notes' | 'learning'
export type DomainRefreshGuard = () => boolean
export type DomainRefresher = (isCurrent?: DomainRefreshGuard) => Promise<void>

const refreshers = new Map<RefreshableDomain, DomainRefresher>()

export function registerDomainRefresher(domain: RefreshableDomain, refresh: DomainRefresher): void {
  refreshers.set(domain, refresh)
}

export function getDomainRefresher(domain: RefreshableDomain): DomainRefresher | undefined {
  return refreshers.get(domain)
}
