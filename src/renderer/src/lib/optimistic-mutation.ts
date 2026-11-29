export type RefreshGuard = () => boolean

export interface MutationRecovery {
  rollback?: () => void
  refresh?: (isCurrent: RefreshGuard) => Promise<void>
}

export class MutationCoordinator {
  readonly versions = new Map<string, number>()
  readonly pending = new Set<string>()
  private readonly active = new Map<string, number>()
  private readonly refreshChains = new Map<string, Promise<void>>()
  private readonly idleWaiters = new Map<string, Set<{ maximum: number; resolve: () => void }>>()

  async mutate<T>(key: string, write: () => Promise<T>, recovery: MutationRecovery): Promise<T> {
    const version = (this.versions.get(key) ?? 0) + 1
    this.versions.set(key, version)
    this.active.set(key, (this.active.get(key) ?? 0) + 1)
    try {
      return await write()
    } catch (error) {
      const isCurrent = () => this.versions.get(key) === version
      if (isCurrent() && recovery.rollback) recovery.rollback()
      else if (recovery.refresh) {
        await this.refresh(key, this.versions.get(key) ?? version, recovery.refresh)
      }
      throw error
    } finally {
      const remaining = (this.active.get(key) ?? 1) - 1
      if (remaining > 0) this.active.set(key, remaining)
      else this.active.delete(key)
      this.notifyIdleWaiters(key)
      if (remaining === 0) this.cleanupVersion(key)
    }
  }

  private waitForIdle(key: string, maximum: number): Promise<void> {
    if ((this.active.get(key) ?? 0) <= maximum) return Promise.resolve()
    return new Promise((resolve) => {
      const waiters = this.idleWaiters.get(key) ?? new Set()
      waiters.add({ maximum, resolve })
      this.idleWaiters.set(key, waiters)
    })
  }

  private notifyIdleWaiters(key: string): void {
    const waiters = this.idleWaiters.get(key)
    if (!waiters) return
    const active = this.active.get(key) ?? 0
    for (const waiter of waiters) {
      if (active > waiter.maximum) continue
      waiters.delete(waiter)
      waiter.resolve()
    }
    if (waiters.size === 0) this.idleWaiters.delete(key)
  }

  private refresh(
    key: string,
    version: number,
    refresh: MutationRecovery['refresh']
  ): Promise<void> {
    if (!refresh) return Promise.resolve()
    const previous = this.refreshChains.get(key) ?? Promise.resolve()
    const run = previous
      .catch(() => undefined)
      .then(async () => {
        if (this.versions.get(key) !== version) return
        // 失败请求自身仍处在 catch/finally 之间；等更新的写入全部结束后再读库，
        // 否则读到的可能是新写入落盘前的旧快照。
        await this.waitForIdle(key, 1)
        if (this.versions.get(key) !== version) return
        await refresh(() => this.versions.get(key) === version)
      })
      .catch(() => undefined)
    const tracked = run.finally(() => {
      if (this.refreshChains.get(key) === tracked) this.refreshChains.delete(key)
      this.cleanupVersion(key)
    })
    this.refreshChains.set(key, tracked)
    return tracked
  }

  private cleanupVersion(key: string): void {
    if ((this.active.get(key) ?? 0) === 0 && !this.refreshChains.has(key)) {
      this.versions.delete(key)
    }
  }

  beginCreate(id: string): void {
    this.pending.add(id)
  }

  finishCreate(id: string): void {
    this.pending.delete(id)
  }

  isPending(id: string): boolean {
    return this.pending.has(id)
  }
}
